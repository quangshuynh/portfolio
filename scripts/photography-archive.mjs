// Logic for reviewing the private photo archive (CLI: review-photography.mjs). This module is
// pure: it turns the scanned index and the review log into frames, near-duplicate groups and
// a review state. Nothing here reads or writes the archive or the repository.
//
// Terms:
//   file    one image on the archive drive
//   frame   one press of the shutter: a JPEG, its RAW, and any exact copies of either
//   group   frames that look alike (a burst, or a re-export under another name)
import path from 'node:path';

export const INDEX_VERSION = 1;

const STANDARD = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff']);
const RAW = new Set(['.arw', '.sr2', '.nef', '.nrw', '.cr2', '.cr3', '.crw', '.dng', '.pef', '.orf', '.raf', '.rw2']);
const HEIF = new Set(['.heic', '.heif']);

/** :returns: 'image', 'raw', 'heif' or null (not a photograph, or a macOS AppleDouble stub) */
export function fileKind(relativePath) {
  const parts = relativePath.split('/');
  // Dot folders hold Git and importer state; "._" files are resource-fork stubs.
  if (parts.some((part) => part.startsWith('.') || part === 'node_modules')) return null;
  const extension = path.posix.extname(parts.at(-1)).toLowerCase();
  if (STANDARD.has(extension)) return 'image';
  if (RAW.has(extension)) return 'raw';
  return HEIF.has(extension) ? 'heif' : null;
}

/** File name without its extension or the importer's `--<hash>` conflict suffix, lower case. */
export const frameStem = (relativePath) => path.posix.basename(relativePath, path.posix.extname(relativePath)).replace(/--[0-9a-f]{8}$/i, '').toLowerCase();

/** Differing bits of two equal-length hex hashes. */
export function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let bits = 0;
  for (let i = 0; i < a.length; i += 1) {
    let value = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (value) { bits += value & 1; value >>= 1; }
  }
  return bits;
}

/** 64-bit perceptual hash (hex) of a 32×32 greyscale image: signs of its low DCT frequencies. */
export function perceptualHash(grey) {
  const size = 32;
  const keep = 8;
  const cosines = Array.from({ length: keep }, (_, u) => Array.from({ length: size }, (__, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * size))));
  const rows = Array.from({ length: size }, (_, y) => cosines.map((cosine) => cosine.reduce((sum, c, x) => sum + c * grey[y * size + x], 0)));
  const coefficients = [];
  for (let v = 0; v < keep; v += 1) {
    // Rounded, so frequencies a flat picture does not have stay equal instead of rounding noise.
    for (let u = 0; u < keep; u += 1) coefficients.push(Math.round(cosines[v].reduce((sum, c, y) => sum + c * rows[y][u], 0)));
  }
  // The first coefficient is the overall brightness; it would dominate the median.
  const median = coefficients.slice(1).sort((a, b) => a - b)[31];
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += [0, 1, 2, 3].reduce((nibble, bit) => (nibble << 1) | (coefficients[i + bit] > median ? 1 : 0), 0).toString(16);
  }
  return hex;
}

/** Mean absolute difference (0–255) of two colour signatures (small RGB grids). */
export const colourDistance = (a, b) => (a?.length && a.length === b?.length ? a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length : Infinity);

const seconds = (file) => (file.capturedAt ? Date.parse(`${file.capturedAt.replace(' ', 'T')}Z`) / 1000 : null);

/**
 * One frame per press of the shutter. A JPEG and a RAW belong together when camera, file name
 * and capture second agree; exact copies (same content) join whatever they are called.
 * :param files: { path: { kind, id, camera, capturedAt, width, height, … } } (the index)
 * :returns: frames in capture order: { id, primary, members, camera, capturedAt, … }, `id` the
 *   content id of its primary file (what reviews are recorded against)
 */
export function buildFrames(files) {
  const byContent = new Map();
  for (const [file, entry] of Object.entries(files)) {
    if (entry.error) continue;
    const copies = byContent.get(entry.id) ?? [];
    copies.push({ path: file, ...entry });
    byContent.set(entry.id, copies);
  }
  const frames = new Map();
  for (const copies of byContent.values()) {
    copies.sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
    const [entry] = copies;
    const key = entry.camera && entry.capturedAt ? `${entry.camera}|${entry.capturedAt}|${frameStem(entry.path)}` : entry.id;
    frames.set(key, [...(frames.get(key) ?? []), { ...entry, copies: copies.slice(1).map((copy) => copy.path) }]);
  }
  return [...frames.values()].map((members) => {
    // A developed file is reviewed as the photographer saw it; the RAW is the fallback.
    members.sort((a, b) => (a.kind === 'raw') - (b.kind === 'raw') || (b.width * b.height || 0) - (a.width * a.height || 0));
    const [primary] = members;
    return {
      id: primary.id,
      primary: primary.path,
      kind: primary.kind,
      camera: primary.camera ?? null,
      capturedAt: primary.capturedAt ?? null,
      width: primary.width ?? null,
      height: primary.height ?? null,
      phash: primary.phash ?? null,
      colours: primary.colours ?? null,
      sharpness: primary.sharpness ?? null,
      members: members.map(({ path: file, kind, id }) => ({ path: file, kind, id })),
      raw: members.find(({ kind }) => kind === 'raw')?.path ?? null,
      copies: members.flatMap(({ copies }) => copies),
    };
  }).sort((a, b) => (a.capturedAt ?? '').localeCompare(b.capturedAt ?? '') || a.primary.localeCompare(b.primary));
}

/**
 * Groups frames that show the same picture: bursts (same camera, close in time, similar), and
 * re-exports (nearly identical, whatever the camera or name says).
 * :returns: arrays of frames, sharpest first, in capture order of their first frame
 */
export function groupFrames(frames, { burstSeconds = 20, burstDistance = 14, copyDistance = 4, copyColour = 8 } = {}) {
  const parent = frames.map((_, i) => i);
  const find = (i) => { let at = i; while (parent[at] !== at) { parent[at] = parent[parent[at]]; at = parent[at]; } return at; };
  const join = (a, b) => { parent[Math.max(find(a), find(b))] = Math.min(find(a), find(b)); };
  const times = frames.map(seconds);
  for (let i = 0; i < frames.length; i += 1) {
    for (let j = i + 1; j < frames.length; j += 1) {
      const distance = hamming(frames[i].phash, frames[j].phash);
      const burst = distance <= burstDistance && frames[i].camera === frames[j].camera
        && times[i] !== null && times[j] !== null && Math.abs(times[i] - times[j]) <= burstSeconds;
      if (burst || (distance <= copyDistance && colourDistance(frames[i].colours, frames[j].colours) <= copyColour)) join(i, j);
    }
  }
  const groups = new Map();
  frames.forEach((frame, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), frame]));
  return [...groups.values()].map((group) => [...group].sort((a, b) => (b.sharpness ?? 0) - (a.sharpness ?? 0)));
}

// Private editorial ratings, best first. They never leave the review folder.
export const RATINGS = Object.freeze(['S+', 'S', 'A', 'B', 'C', 'D']);
// How closely a frame was looked at: a contact-sheet cell, a large view, or 100% crops.
export const REVIEW_DEPTHS = Object.freeze(['sheet', 'large', 'full']);

export const ratingRank = (rating) => (RATINGS.includes(rating) ? RATINGS.indexOf(rating) : RATINGS.length);

/** Reads the append-only review log. A line a crash cut off is skipped, and its number returned. */
export function parseReviewLog(text) {
  const entries = [];
  const damaged = [];
  text.split('\n').forEach((line, index) => {
    if (!line.trim()) return;
    try { entries.push(JSON.parse(line)); } catch { damaged.push(index + 1); }
  });
  return { entries, damaged };
}

/**
 * The latest rating per content id from the append-only review log, with the closest look it
 * ever had (a later quick glance never lowers that).
 */
export function latestReviews(log) {
  const reviews = new Map();
  for (const entry of log) {
    const previous = reviews.get(entry.id);
    const depth = Math.max(REVIEW_DEPTHS.indexOf(entry.depth), REVIEW_DEPTHS.indexOf(previous?.depth ?? 'sheet'), 0);
    reviews.set(entry.id, { ...entry, note: entry.note ?? previous?.note, depth: REVIEW_DEPTHS[depth] });
  }
  return reviews;
}

/** The review of a frame: under any of its files' content ids (a RAW may have been rated first). */
export function frameReview(frame, reviews) {
  const found = frame.members.map(({ id }) => reviews.get(id)).filter(Boolean);
  return found.sort((a, b) => (a.at < b.at ? 1 : -1))[0] ?? null;
}

/**
 * Splits groups into what still needs looking at and what is settled, so an unchanged archive
 * yields nothing to review.
 * :returns: { unreviewed: groups with no reviewed frame, partial: groups with new frames beside
 *   reviewed ones, reviewed: groups fully rated }
 */
export function reviewState(groups, reviews) {
  const state = { unreviewed: [], partial: [], reviewed: [] };
  for (const group of groups) {
    const done = group.filter((frame) => frameReview(frame, reviews)).length;
    state[done === 0 ? 'unreviewed' : done < group.length ? 'partial' : 'reviewed'].push(group);
  }
  return state;
}

/**
 * Parses cell ratings such as `3=A 9=B:soft-foreground 12-14=D`.
 * :param rest: rating of every cell the text leaves out, if any
 * :returns: Map of cell number to { rating, note }
 */
export function parseCellRatings(text, cellCount, rest) {
  if (rest !== undefined && !RATINGS.includes(rest)) throw new Error(`--rest is one of ${RATINGS.join(', ')}, not "${rest}".`);
  const ratings = new Map();
  for (const part of text.trim().split(/\s+/).filter(Boolean)) {
    const match = part.match(/^(\d+)(?:-(\d+))?=(S\+|S|A|B|C|D)(?::(.+))?$/);
    if (!match) throw new Error(`Cannot read "${part}"; write cell=RATING or first-last=RATING, optionally :note-with-dashes.`);
    const [, from, to = from, rating, note] = match;
    if (Number(from) < 1 || Number(to) > cellCount || Number(from) > Number(to)) throw new Error(`"${part}" is outside cells 1-${cellCount}.`);
    for (let cell = Number(from); cell <= Number(to); cell += 1) {
      if (ratings.has(cell)) throw new Error(`Cell ${cell} is rated twice.`);
      ratings.set(cell, { rating, ...(note ? { note: note.replaceAll('-', ' ') } : {}) });
    }
  }
  if (rest) for (let cell = 1; cell <= cellCount; cell += 1) if (!ratings.has(cell)) ratings.set(cell, { rating: rest });
  return ratings;
}

/** One cell of a contact sheet, as saved beside it: the frame shown and the look-alikes it stands for. */
export const sheetCell = (frame, others, cell) => ({
  cell, id: frame.id, file: frame.primary, exposure: frame.exposure, published: frame.published,
  others: others.map(({ id, primary, members }) => ({ id, file: primary, ids: members.map((member) => member.id) })),
});

/**
 * The log lines of a rated contact sheet. The rest of a burst was seen through the frame shown,
 * and says so; a frame rated before, under any of its files, keeps that.
 */
export function reviewLines(cells, ratings, reviews, { sheet, depth, at, by }) {
  const common = { sheet, at, ...(by ? { by } : {}) };
  return cells.flatMap(({ cell, id, file, others }) => {
    const review = ratings.get(cell);
    if (!review) return [];
    return [
      { id, file, ...review, depth, ...common },
      ...others.filter((other) => !(other.ids ?? [other.id]).some((known) => reviews.has(known)))
        .map((other) => ({ id: other.id, file: other.file, rating: review.rating, note: `seen through ${path.posix.basename(file)}`, depth: 'sheet', ...common })),
    ];
  });
}
