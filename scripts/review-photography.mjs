// npm run review:photography -- <command>
// Private, resumable review of the camera archive before anything is published. The archive is
// only ever read. Previews, contact sheets, ratings and notes live in a folder outside the
// repository (~/.photography-cms/archive, or PHOTOGRAPHY_REVIEW_DIR) and are never committed.
//
//   scan --library <dir> [--only <text>]   index new and changed files (repeat after a break)
//   status                                 what is indexed, grouped, rated and still unseen
//   sheets [--name n] [--all | --rated A,B | --published] [--only <text>] [--per-sheet 24] [--limit n]
//   rate <sheet> "3=A 7=B:soft-foreground 9-12=D" [--rest D] [--depth sheet|large|full] [--by who]
//   list [--rated S,A] [--only <text>]     rated frames, best first, with their notes
//   view <file…> [--size 1600]             one large copy per file (a RAW from its local preview)
//
// Docs: docs/photography-catalog.md (Reviewing the archive).
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import exifr from 'exifr';
import sharp from 'sharp';
import { readJson, resolveWorkspaceDir, writeAtomic } from '../cms/lib/workspace.mjs';
import {
  INDEX_VERSION, REVIEW_DEPTHS, buildFrames, fileKind, frameReview, frameStem, groupFrames, hamming,
  latestReviews, parseCellRatings, perceptualHash, ratingRank, reviewState,
} from './photography-archive.mjs';
import { DERIVATIVES_DIRECTORY, projectRoot, readCatalog, readGeneratedManifest } from './photography-catalog-files.mjs';
import { photographLibraryPaths } from './photography-sources.mjs';
import { normalizeCamera } from './photography-utils.mjs';

const PREVIEW_SIZE = 1400;
const CHECKPOINT_FILES = 100;
// A watermark and an edit move a perceptual hash a little; another picture moves it far more.
const PUBLISHED_DISTANCE = 16;

const reviewDir = resolveWorkspaceDir(process.env.PHOTOGRAPHY_REVIEW_DIR ?? path.join(os.homedir(), '.photography-cms', 'archive'), projectRoot);
const at = (...parts) => path.join(reviewDir, ...parts);
const files = { index: at('index.json'), log: at('reviews.jsonl') };
const previewFile = (id) => at('previews', id.slice(0, 2), `${id}.jpg`);
const exists = (file) => stat(file).then(() => true, () => false);

/** Runs `task` over `items`, `limit` at a time. */
async function inParallel(items, limit, task) {
  const queue = items[Symbol.iterator]();
  await Promise.all(Array.from({ length: limit }, async () => { for (const item of queue) await task(item); }));
}

async function* walk(root, relative = '') {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { if (!entry.name.startsWith('.')) yield* walk(root, child); }
    else if (entry.isFile() && fileKind(child)) yield child;
  }
}

async function contentHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })) hash.update(chunk);
  return hash.digest('hex').slice(0, 32);
}

// ---------- one file ----------
// RAW files are reviewed through the JPEG the camera embedded; developing comes later, for the
// few that are chosen.
let raw;
async function embeddedPreview(file) {
  raw ??= import('libraw-wasm/dist/libraw.js').then(async ({ default: factory }) => factory({
    wasmBinary: await readFile(path.join(projectRoot, 'node_modules/libraw-wasm/dist/libraw.wasm')), printErr: () => {},
  }));
  const Module = await raw;
  const decoder = new Module.LibRaw();
  try {
    decoder.open(new Uint8Array(await readFile(file)), { halfSize: true });
    const thumbnail = decoder.thumbnailData();
    if (thumbnail?.format !== 'jpeg') throw new Error('no embedded JPEG');
    return Buffer.from(thumbnail.data);
  } finally {
    decoder.delete();
  }
}

const ROTATION = { 3: 180, 6: 90, 8: 270 };

async function describe(file, kind) {
  const exif = await exifr.parse(file, {
    pick: ['Make', 'Model', 'LensModel', 'DateTimeOriginal', 'Orientation', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO'],
    reviveValues: false,
    translateValues: false,
  }).catch(() => null) ?? {};
  let input = file;
  let turn = null;
  if (kind === 'raw') {
    input = await embeddedPreview(file);
    if (!((await sharp(input).metadata()).orientation > 1)) turn = ROTATION[exif.Orientation] ?? null;
  }
  const preview = await (turn ? sharp(input).rotate(turn) : sharp(input).rotate())
    .resize({ width: PREVIEW_SIZE, height: PREVIEW_SIZE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 }).toBuffer();
  const metadata = await sharp(input).metadata();
  const size = metadata.autoOrient ?? metadata;
  const grey = await sharp(preview).greyscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer();
  const colours = await sharp(preview).resize(4, 4, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  // Spread of the Laplacian: only used to put the sharpest frame of a burst first.
  const edges = await sharp(preview).greyscale().resize(720, 720, { fit: 'inside' })
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128, scale: 1 }).stats();
  const taken = typeof exif.DateTimeOriginal === 'string' ? exif.DateTimeOriginal.match(/^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/) : null;
  return {
    preview,
    entry: {
      kind,
      camera: normalizeCamera(exif.Make, exif.Model) ?? null,
      lens: exif.LensModel ? String(exif.LensModel).trim() : null,
      capturedAt: taken ? `${taken[1]}-${taken[2]}-${taken[3]} ${taken[4]}` : null,
      exposure: [exif.FocalLength && `${Math.round(exif.FocalLength)}mm`, exif.FNumber && `f/${exif.FNumber}`, exif.ExposureTime && (exif.ExposureTime < 1 ? `1/${Math.round(1 / exif.ExposureTime)}` : `${exif.ExposureTime}s`), exif.ISO && `ISO ${exif.ISO}`].filter(Boolean).join(' '),
      // For a RAW these are the embedded preview's dimensions.
      width: turn && turn !== 180 ? size.height : size.width,
      height: turn && turn !== 180 ? size.width : size.height,
      phash: perceptualHash(grey),
      colours: [...colours],
      sharpness: Number(edges.channels[0].stdev.toFixed(2)),
    },
  };
}

// ---------- commands ----------
async function readIndex() {
  const index = await readJson(files.index, { version: INDEX_VERSION, library: null, files: {} });
  if (index.version !== INDEX_VERSION) throw new Error(`${files.index} was written by another version (${index.version}); move it away and scan again.`);
  return index;
}

async function readLog() {
  const text = await readFile(files.log, 'utf8').catch((error) => { if (error.code === 'ENOENT') return ''; throw error; });
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

async function scan({ library, only }) {
  const index = await readIndex();
  const root = path.resolve(library ?? index.library ?? '');
  if (!library && !index.library) throw new Error('Say where the archive is: scan --library <dir>');
  if (index.library && path.resolve(index.library) !== root && Object.keys(index.files).length) throw new Error(`This review folder belongs to ${index.library}; use another PHOTOGRAPHY_REVIEW_DIR for ${root}.`);
  index.library = root;
  const found = new Set();
  const pending = [];
  for await (const file of walk(root)) {
    found.add(file);
    if (only && !file.toLowerCase().includes(only.toLowerCase())) continue;
    const { size, mtimeMs } = await stat(path.join(root, file));
    const known = index.files[file];
    if (known?.size === size && known.mtimeMs === Math.round(mtimeMs) && (known.error || await exists(previewFile(known.id)))) continue;
    pending.push({ file, size, mtimeMs: Math.round(mtimeMs) });
  }
  // Files that left the archive drop out of the index; their ratings stay in the log.
  const gone = Object.keys(index.files).filter((file) => !found.has(file));
  for (const file of gone) delete index.files[file];
  console.log(`${found.size} photographs in ${root}; ${pending.length} new or changed, ${gone.length} gone.`);

  const started = performance.now();
  let done = 0;
  let failed = 0;
  let saving = Promise.resolve();
  const save = () => { saving = saving.then(() => writeAtomic(files.index, JSON.stringify(index))); return saving; };
  async function worker() {
    while (pending.length) {
      const { file, size, mtimeMs } = pending.shift();
      const source = path.join(root, file);
      const kind = fileKind(file);
      try {
        const id = await contentHash(source);
        const { entry, preview } = await describe(source, kind);
        const target = previewFile(id);
        await mkdir(path.dirname(target), { recursive: true });
        await sharp(preview).toFile(target);
        index.files[file] = { id, size, mtimeMs, ...entry };
      } catch (error) {
        if (!(await exists(root))) throw new Error(`The archive is no longer readable (${error.message}). Reconnect it and run scan again; ${done} files are saved.`);
        failed += 1;
        index.files[file] = { id: null, size, mtimeMs, kind, error: error.message.split('\n')[0] };
      }
      done += 1;
      if (done % CHECKPOINT_FILES === 0) { await save(); process.stdout.write(`\r${done} done, ${pending.length} to go, ${Math.round((performance.now() - started) / 1000)} s `); }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(12, os.availableParallelism()) }, worker));
  await save();
  const broken = results.find(({ status }) => status === 'rejected');
  if (broken) throw broken.reason;
  console.log(`\n${done} indexed in ${Math.round((performance.now() - started) / 1000)} s${failed ? `; ${failed} could not be read (see status)` : ''}.`);
}

/**
 * Marks the frame each published photograph came from: its recorded library path, else the
 * frame taken by that camera in the same second (exports get renamed), else the frame of that
 * file name that looks like it (file numbers repeat).
 */
async function markPublished(frames, photographs, captureTimeZone) {
  const byPath = new Map(frames.flatMap((frame) => [...frame.members.map(({ path: file }) => file), ...frame.copies].map((file) => [file.toLowerCase(), frame])));
  const manifest = new Map((await readGeneratedManifest()).map((entry) => [entry.id, entry]));
  const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: captureTimeZone, dateStyle: 'short', timeStyle: 'medium' });
  const unmatched = [];
  for (const { id, sourceFilename } of photographs) {
    const { camera, capturedAt } = manifest.get(id) ?? {};
    const taken = capturedAt ? clock.format(new Date(capturedAt)) : null;
    let frame = byPath.get(photographLibraryPaths[id]?.toLowerCase());
    if (!frame) {
      const hash = perceptualHash(await sharp(path.join(DERIVATIVES_DIRECTORY, `${id}-gallery.jpg`)).greyscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer());
      const nearest = (candidates) => candidates.map((candidate) => ({ candidate, distance: hamming(hash, candidate.phash) })).sort((a, b) => a.distance - b.distance)[0];
      const sameSecond = nearest(frames.filter((candidate) => taken && candidate.camera === camera && candidate.capturedAt === taken));
      const sameName = nearest(frames.filter(({ members, copies }) => [...members.map(({ path: file }) => file), ...copies].some((file) => frameStem(file) === frameStem(sourceFilename))));
      frame = sameSecond?.candidate ?? (sameName?.distance <= PUBLISHED_DISTANCE ? sameName.candidate : null);
    }
    if (frame) frame.published = id; else unmatched.push(id);
  }
  return unmatched;
}

/** Frames, groups and reviews, with the published photograph each frame became. */
async function load() {
  const index = await readIndex();
  const frames = buildFrames(index.files);
  for (const frame of frames) Object.assign(frame, { published: null, exposure: index.files[frame.primary].exposure });
  const catalog = await readCatalog();
  const unmatched = await markPublished(frames, catalog.photographs.filter(({ status: state }) => state === 'published'), catalog.captureTimeZone);
  return { index, frames, unmatched, groups: groupFrames(frames), reviews: latestReviews(await readLog()) };
}

async function status() {
  const { index, frames, groups, reviews, unmatched } = await load();
  const entries = Object.entries(index.files);
  const state = reviewState(groups, reviews);
  const count = (kind) => entries.filter(([, entry]) => entry.kind === kind && !entry.error).length;
  console.log(`Archive   ${index.library}`);
  console.log(`Files     ${entries.length}: ${count('image')} developed, ${count('raw')} RAW, ${count('heif')} HEIF`);
  console.log(`Frames    ${frames.length} after joining ${frames.filter(({ raw: file, members }) => file && members.length > 1).length} RAW pairs and ${frames.reduce((sum, { copies }) => sum + copies.length, 0)} exact copies`);
  console.log(`Groups    ${groups.length}; ${groups.filter(({ length }) => length > 1).length} hold near-duplicates (${groups.reduce((sum, group) => sum + (group.length > 1 ? group.length : 0), 0)} frames)`);
  const cameras = {};
  for (const { camera } of frames) cameras[camera ?? 'no camera recorded'] = (cameras[camera ?? 'no camera recorded'] ?? 0) + 1;
  for (const [camera, total] of Object.entries(cameras).sort((a, b) => b[1] - a[1])) console.log(`          ${String(total).padStart(5)}  ${camera}`);
  const looked = (group) => REVIEW_DEPTHS[Math.max(...group.map((frame) => REVIEW_DEPTHS.indexOf(frameReview(frame, reviews)?.depth ?? '')))];
  console.log(`Reviewed  ${state.reviewed.length} groups, ${state.partial.length} with new frames, ${state.unreviewed.length} not looked at`);
  for (const depth of REVIEW_DEPTHS) console.log(`          ${String([...state.reviewed, ...state.partial].filter((group) => looked(group) === depth).length).padStart(5)}  seen at most at "${depth}" size`);
  const ratings = {};
  for (const frame of frames) { const rating = frameReview(frame, reviews)?.rating; if (rating) ratings[rating] = (ratings[rating] ?? 0) + 1; }
  console.log(`Ratings   ${Object.entries(ratings).sort((a, b) => ratingRank(a[0]) - ratingRank(b[0])).map(([rating, total]) => `${rating} ${total}`).join(', ') || 'none yet'}`);
  console.log(`Published ${frames.filter(({ published }) => published).length} frames found in the archive${unmatched.length ? `; not found: ${unmatched.join(', ')}` : ''}`);
  const unreadable = entries.filter(([, entry]) => entry.error);
  if (unreadable.length) console.log(`Unreadable ${unreadable.length}:\n${unreadable.slice(0, 20).map(([file, { error }]) => `          ${file}: ${error}`).join('\n')}`);
}

const escapeXml = (text) => text.replace(/[<>&"]/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[character]));
const shortName = (file) => file.replace(/^Photography-Workspace\/01-RAW\//, 'RAW/').replace(/\/(\d{4})-(\d\d-\d\d)\//, '/$2/');

/** One contact sheet: numbered cells, each the whole frame. */
async function drawSheet(cells, file, perSheet) {
  const label = 26;
  const columns = [[2, 2], [6, 3], [12, 4], [20, 5]].find(([most]) => perSheet <= most)?.[1] ?? 6;
  const cellWidth = Math.floor(2000 / columns);
  const cellHeight = Math.floor(cellWidth * 0.75) + label;
  const rows = Math.ceil(cells.length / columns);
  const composites = await Promise.all(cells.map(async ({ image, title, mark }, i) => {
    const left = (i % columns) * cellWidth;
    const top = Math.floor(i / columns) * cellHeight;
    const { data, info } = await sharp(image).resize({ width: cellWidth - 8, height: cellHeight - label - 6, fit: 'inside' }).toBuffer({ resolveWithObject: true });
    const text = Buffer.from(`<svg width="${cellWidth}" height="${label}" xmlns="http://www.w3.org/2000/svg"><rect width="${cellWidth}" height="${label}" fill="${mark ? '#3a4a12' : '#1c1c1c'}"/><text x="6" y="19" font-family="Arial" font-size="17" font-weight="700" fill="#ffd34d">${i + 1}</text><text x="38" y="18" font-family="Arial" font-size="14" fill="#e8e8e8">${escapeXml(title)}</text></svg>`);
    return [
      { input: text, left, top },
      { input: data, left: left + Math.floor((cellWidth - info.width) / 2), top: top + label + Math.floor((cellHeight - label - info.height) / 2) },
    ];
  }));
  await mkdir(path.dirname(file), { recursive: true });
  await sharp({ create: { width: columns * cellWidth, height: rows * cellHeight, channels: 3, background: '#0b0b0b' } })
    .composite(composites.flat()).jpeg({ quality: 86 }).toFile(file);
}

/**
 * The published gallery in its curated order, from the derivatives visitors see. A rating goes to
 * the archive frame the photograph came from, or to the photograph itself when it is not there.
 */
async function publishedSheets(name, perSheet) {
  const photographs = (await readCatalog()).photographs.filter(({ status: state }) => state === 'published');
  const source = new Map((await load()).frames.filter(({ published }) => published).map((frame) => [frame.published, frame]));
  for (let start = 0; start < photographs.length; start += perSheet) {
    const part = photographs.slice(start, start + perSheet);
    const sheet = `${name}-${String(start / perSheet + 1).padStart(3, '0')}`;
    await drawSheet(part.map(({ id, caption, category, featured, collectionCover }, i) => ({
      image: path.join(DERIVATIVES_DIRECTORY, `${id}-gallery.jpg`),
      mark: Boolean(featured),
      title: `#${start + i + 1} ${id} · ${caption} · ${category}${featured ? ` · F${featured}` : ''}${collectionCover ? ' · cover' : ''}`,
    })), at('sheets', `${sheet}.jpg`), perSheet);
    await writeAtomic(at('sheets', `${sheet}.json`), JSON.stringify(part.map(({ id }, i) => ({
      cell: i + 1, id: source.get(id)?.id ?? `published:${id}`, file: source.get(id)?.primary ?? id, published: id, others: [],
    })), null, 1));
  }
  console.log(`${photographs.length} published photographs on ${Math.ceil(photographs.length / perSheet)} sheets in ${at('sheets')}.`);
}

async function sheets(options) {
  const name = options.name ?? (options.published ? 'published' : 'unseen');
  if (!/^[\w-]+$/.test(name)) throw new Error('--name may hold letters, digits, dashes and underscores.');
  const perSheet = Number(options['per-sheet'] ?? 24);
  if (options.published) return publishedSheets(name, perSheet);
  const { groups, reviews } = await load();
  const wanted = options.rated?.split(',');
  let chosen = groups;
  if (options.only) chosen = chosen.filter((group) => group.some((frame) => frame.members.some(({ path: file }) => file.toLowerCase().includes(options.only.toLowerCase()))));
  if (wanted) chosen = chosen.filter((group) => group.some((frame) => wanted.includes(frameReview(frame, reviews)?.rating)));
  else if (!options.all) { const state = reviewState(chosen, reviews); chosen = [...state.unreviewed, ...state.partial]; }
  // Every frame of a rated group is shown again side by side; a first look shows one per group.
  const cells = chosen.flatMap((group) => {
    if (options.expand) return group.map((frame) => ({ frame, others: [] }));
    const best = wanted ? group.find((frame) => wanted.includes(frameReview(frame, reviews)?.rating)) : group.find((frame) => !frameReview(frame, reviews));
    const lead = best ?? group[0];
    return [{ frame: lead, others: group.filter((frame) => frame !== lead) }];
  }).slice(0, options.limit ? Number(options.limit) : undefined);
  const names = [];
  for (let start = 0; start < cells.length; start += perSheet) names.push(`${name}-${String(start / perSheet + 1).padStart(3, '0')}`);
  await inParallel(names.entries(), 6, async ([i, sheet]) => {
    const part = cells.slice(i * perSheet, (i + 1) * perSheet);
    await drawSheet(part.map(({ frame, others }) => ({
      image: previewFile(frame.id),
      mark: Boolean(frame.published),
      title: `${shortName(frame.primary)}${others.length ? ` (+${others.length} alike)` : ''}${frame.published ? ' • PUBLISHED' : ''}`,
    })), at('sheets', `${sheet}.jpg`), perSheet);
    await writeAtomic(at('sheets', `${sheet}.json`), JSON.stringify(part.map(({ frame, others }, cell) => ({
      cell: cell + 1, id: frame.id, file: frame.primary, exposure: frame.exposure, published: frame.published, others: others.map(({ id, primary }) => ({ id, file: primary })),
    })), null, 1));
  });
  console.log(`${cells.length} frames on ${names.length} sheets in ${at('sheets')}: ${names.length > 2 ? `${names[0]} … ${names.at(-1)}` : names.join(', ')}`);
}

async function rate([sheet, text], { rest, depth = 'sheet', by }) {
  if (!sheet || (text === undefined && !rest)) throw new Error('Usage: rate <sheet> "3=A 7=B:note" [--rest D]');
  if (!REVIEW_DEPTHS.includes(depth)) throw new Error(`--depth is one of ${REVIEW_DEPTHS.join(', ')}.`);
  const cells = await readJson(at('sheets', `${sheet}.json`));
  const ratings = parseCellRatings(text ?? '', cells.length);
  if (rest) for (const { cell } of cells) if (!ratings.has(cell)) ratings.set(cell, { rating: rest });
  const reviews = latestReviews(await readLog());
  const now = new Date().toISOString();
  const lines = [];
  for (const { cell, id, file, others } of cells) {
    const review = ratings.get(cell);
    if (!review) continue;
    lines.push({ id, file, ...review, depth, sheet, at: now, ...(by ? { by } : {}) });
    // The rest of a burst was seen through this frame, and says so; a frame with a rating of its
    // own keeps it.
    for (const other of others) if (!reviews.has(other.id)) lines.push({ id: other.id, file: other.file, rating: review.rating, note: `seen through ${path.posix.basename(file)}`, depth: 'sheet', sheet, at: now, ...(by ? { by } : {}) });
  }
  await mkdir(reviewDir, { recursive: true });
  await appendFile(files.log, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  console.log(`${sheet}: ${ratings.size} of ${cells.length} cells rated${ratings.size < cells.length ? ` (${cells.length - ratings.size} left)` : ''}.`);
}

async function list({ rated, only }) {
  const { frames, reviews } = await load();
  const wanted = rated?.split(',');
  const rows = frames.map((frame) => ({ frame, review: frameReview(frame, reviews) }))
    .filter(({ frame, review }) => review && (!wanted || wanted.includes(review.rating)) && (!only || frame.primary.toLowerCase().includes(only.toLowerCase())) && !review.note?.startsWith('seen through'))
    .sort((a, b) => ratingRank(a.review.rating) - ratingRank(b.review.rating) || a.frame.primary.localeCompare(b.frame.primary));
  for (const { frame, review } of rows) console.log(`${review.rating.padEnd(3)}${review.depth.padEnd(6)}${frame.primary}${frame.published ? ` [${frame.published}]` : ''}${review.note ? `  ${review.note}` : ''}`);
  console.log(`${rows.length} frames`);
}

async function view(names, { size = '1600' }) {
  const index = await readIndex();
  for (const name of names) {
    const matches = Object.keys(index.files).filter((file) => file.toLowerCase().includes(name.toLowerCase()) && !index.files[file].error);
    const file = matches.find((match) => index.files[match].kind !== 'raw') ?? matches[0];
    if (!file) { console.log(`${name}: not in the index`); continue; }
    const target = at('views', `${file.replace(/[/\\]/g, '_').replace(/\.\w+$/, '')}.jpg`);
    await mkdir(path.dirname(target), { recursive: true });
    const { kind, id } = index.files[file];
    const source = kind === 'raw' ? previewFile(id) : path.join(index.library, file);
    await sharp(source).rotate().resize({ width: Number(size), height: Number(size), fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(target);
    console.log(`${file}${matches.length > 1 ? ` (${matches.length} matches)` : ''} -> ${target}`);
  }
}

const { values, positionals: [command, ...rest] } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries([
    ...['library', 'only', 'name', 'rated', 'per-sheet', 'limit', 'rest', 'depth', 'by', 'size'].map((name) => [name, { type: 'string' }]),
    ...['all', 'expand', 'published'].map((name) => [name, { type: 'boolean' }]),
  ]),
});
const commands = { scan, status, sheets, list, rate: (options) => rate(rest, options), view: (options) => view(rest, options) };
try {
  if (!commands[command]) throw new Error(`Commands: ${Object.keys(commands).join(', ')}. See docs/photography-catalog.md (Reviewing the archive).`);
  await commands[command](values);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
