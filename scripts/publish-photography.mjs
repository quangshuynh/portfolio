// npm run publish:photography -- --plan <file> [--render [--only a,b]] [--apply]
// Carries out a private refresh plan (photography-plan.mjs): withdraws photographs, develops,
// watermarks and publishes new ones, and sets the order, featured set, covers and hero.
//
//   (no flag)   dry run: checks the plan and says what would change
//   --render    develops and watermarks the plan's photographs beside the plan, for review;
//               unchanged ones are kept, so it can be repeated after every edit
//   --apply     writes the catalog, manifest, library paths and derivatives; undo with git
//
// The plan and its renders stay outside the repository. The archive is only ever read: its folder
// is the one review-photography.mjs scanned, or --library-dir. Docs: docs/photography-catalog.md.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { readJson, resolveWorkspaceDir, writeAtomic } from '../cms/lib/workspace.mjs';
import { assetReport, publishedRecords, serializeCatalog } from './photography-catalog.mjs';
import { DEFAULT_CATALOG_PATH, DERIVATIVES_DIRECTORY, GENERATED_MANIFEST_PATH, listDerivatives, projectRoot, readCatalog, readGeneratedManifest } from './photography-catalog-files.mjs';
import { createDerivatives } from './photography-derivatives.mjs';
import { developAll } from './photography-develop.mjs';
import { extractExif, manifestText, normalizeExif } from './photography-exif.mjs';
import { applyPlan, libraryPathsText, mergeManifest } from './photography-plan.mjs';
import { derivativeFilenames } from './photography-utils.mjs';
import { applyMark, drawMarks, planMark } from './photography-watermark.mjs';

// Renders made by an older version of the pipeline are made again.
const RENDER_VERSION = 1;
const DEVELOP_PROCESSES = 8;
const SOURCES_FILE = path.join(projectRoot, 'scripts', 'photography-sources.mjs');

const { values: options } = parseArgs({
  options: {
    plan: { type: 'string' }, 'library-dir': { type: 'string' }, only: { type: 'string' },
    render: { type: 'boolean' }, apply: { type: 'boolean' },
  },
});

async function setup() {
  if (!options.plan) throw new Error('Name the plan: --plan <file>.');
  const planFile = path.resolve(options.plan);
  const folder = resolveWorkspaceDir(path.dirname(planFile), projectRoot);
  const renders = path.join(folder, `${path.basename(planFile, path.extname(planFile))}-renders`);
  const index = path.join(process.env.PHOTOGRAPHY_REVIEW_DIR ?? path.join(os.homedir(), '.photography-cms', 'archive'), 'index.json');
  const library = options['library-dir'] ?? process.env.PHOTOGRAPHY_LIBRARY_DIR ?? (await readJson(index, {})).library;
  if (!library) throw new Error('Say where the archive is: --library-dir <dir>.');
  const plan = JSON.parse(await readFile(planFile, 'utf8'));
  return { plan, library: path.resolve(library), renders, record: path.join(renders, 'renders.json'), catalog: await readCatalog(DEFAULT_CATALOG_PATH) };
}

/** What a render depends on; it is current while this stays the same. */
async function renderKey({ source, edit, watermark }, library) {
  const { size, mtimeMs } = await stat(path.join(library, source));
  return createHash('sha256').update(JSON.stringify([RENDER_VERSION, source, size, Math.round(mtimeMs), edit ?? {}, watermark ?? {}])).digest('hex').slice(0, 16);
}

/** The plan's photographs with a current render, and the ids still to be rendered. */
async function renderState({ plan, library, record }) {
  const saved = await readJson(record, {});
  const current = {};
  const outdated = [];
  for (const entry of plan.publish ?? []) {
    const key = await renderKey(entry, library);
    if (saved[entry.id]?.key === key) current[entry.id] = saved[entry.id]; else outdated.push({ entry, key });
  }
  return { saved, current, outdated };
}

async function render(context) {
  const { library, renders, record } = context;
  const only = options.only ? new Set(options.only.split(',').map((id) => id.trim())) : null;
  const { saved, outdated } = await renderState(context);
  const jobs = outdated.filter(({ entry }) => !only || only.has(entry.id));
  await mkdir(renders, { recursive: true });
  const developed = (id) => path.join(renders, `${id}.developed.jpg`);
  const results = await developAll(
    jobs.map(({ entry }) => ({ file: path.join(library, entry.source), edit: entry.edit, output: developed(entry.id) })),
    { concurrency: DEVELOP_PROCESSES },
  );
  const ready = jobs.flatMap((job, index) => (results[index].error ? [] : [{ ...job, result: results[index] }]));
  const marks = await Promise.all(ready.map(({ entry }) => planMark(developed(entry.id), entry.watermark)));
  const sprites = await drawMarks(marks);
  await Promise.all(ready.map(async ({ entry, key, result }, index) => {
    await applyMark(developed(entry.id), marks[index], sprites[index], path.join(renders, `${entry.id}.jpg`));
    const { settings: { position }, variant, flags } = marks[index];
    saved[entry.id] = { key, ...result, watermark: { position, variant, flags } };
  }));
  await writeAtomic(record, `${JSON.stringify(saved, null, 2)}\n`);
  for (const [index, { entry }] of jobs.entries()) {
    const done = saved[entry.id];
    console.log(results[index].error ? `  ${entry.id}: FAILED, ${results[index].error}` : `  ${entry.id}: ${done.width}×${done.height}, mark ${done.watermark.position} ${done.watermark.variant}${done.watermark.flags.length ? ` (check: ${done.watermark.flags.join(', ')})` : ''}`);
  }
  console.log(`${ready.length} rendered into ${renders}; ${(context.plan.publish?.length ?? 0) - outdated.length} were up to date.`);
  if (ready.length < jobs.length) process.exitCode = 1;
}

const shapeOf = ({ width, height }) => (width >= height ? 'landscape' : 'portrait');

function describe(before, { catalog, withdrawn, gone, added, rendered }) {
  const count = (photographs) => catalog.categories.map((category) => `${category} ${photographs.filter((record) => record.category === category).length}`).join(', ');
  const [old, now] = [publishedRecords(before), publishedRecords(catalog)];
  console.log(`Published  ${old.length} → ${now.length} (${withdrawn.length} withdrawn, ${added.length} new, ${rendered.length - added.length} rendered again)`);
  console.log(`           before: ${count(old)}\n           after:  ${count(now)}`);
  if (gone.length) console.log(`Not there  ${gone.join(', ')} (withdrawn before, or a wrong id)`);
  console.log(`Hero       ${catalog.hero}`);
  console.log(`Featured   ${now.filter(({ featured }) => featured).sort((a, b) => a.featured - b.featured).map(({ id }) => id).join(', ')}`);
  console.log(`First 12   ${now.slice(0, 12).map(({ id }) => id).join(', ')}`);
}

async function apply(context, result, current) {
  const { plan, library, renders, catalog } = context;
  const entries = await Promise.all(result.rendered.map(async (id) => {
    const { source } = plan.publish.find((entry) => entry.id === id);
    const metadata = normalizeExif(await extractExif(path.join(library, source)), catalog.captureTimeZone);
    const file = path.join(renders, `${id}.jpg`);
    const { width, height } = await sharp(file).metadata();
    if (width !== current[id].width || height !== current[id].height) throw new Error(`${file} is not the render that was reviewed; render it again.`);
    return (await createDerivatives(result.catalog.photographs.find((record) => record.id === id), file, DERIVATIVES_DIRECTORY, metadata)).entry;
  }));
  const manifest = mergeManifest(await readGeneratedManifest(), result.catalog, entries);
  // Library paths name JPEG and PNG originals only; a RAW source stays in the plan.
  const add = Object.fromEntries(plan.publish?.filter(({ source }) => /\.(jpe?g|png)$/i.test(source)).map(({ id, source }) => [id, source]) ?? []);
  await writeFile(GENERATED_MANIFEST_PATH, manifestText(manifest), 'utf8');
  await writeFile(DEFAULT_CATALOG_PATH, serializeCatalog(result.catalog), 'utf8');
  await writeFile(SOURCES_FILE, libraryPathsText(await readFile(SOURCES_FILE, 'utf8'), { remove: result.withdrawn, add }), 'utf8');
  for (const id of result.withdrawn) for (const name of Object.values(derivativeFilenames(id))) await rm(path.join(DERIVATIVES_DIRECTORY, name), { force: true });
  const { errors } = assetReport(result.catalog, manifest, await listDerivatives());
  if (errors.length) throw new Error(`The gallery is inconsistent:\n${errors.map((error) => `  - ${error}`).join('\n')}`);
  console.log('Written. Review the page, then run npm test and npm run build.');
}

async function main() {
  const context = await setup();
  if (options.render) return render(context);
  const { current, outdated } = await renderState(context);
  const shapes = Object.fromEntries(Object.entries(current).map(([id, saved]) => [id, shapeOf(saved)]));
  // A dry run may come before the renders: the plan is still checked, with a stand-in shape.
  const result = applyPlan(context.catalog, context.plan, options.apply ? shapes : { ...Object.fromEntries(outdated.map(({ entry }) => [entry.id, 'landscape'])), ...shapes });
  describe(context.catalog, result);
  if (outdated.length) console.log(`To render  ${outdated.map(({ entry }) => entry.id).join(', ')}`);
  if (options.apply) await apply(context, result, current); else console.log('Nothing was written (dry run).');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
