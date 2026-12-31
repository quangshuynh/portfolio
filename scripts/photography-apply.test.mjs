// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { applyRefresh } from './photography-apply.mjs';
import { applyPlan } from './photography-plan.mjs';

const record = (id) => ({ id, slug: `${id}-slug`, status: 'published', sourceFilename: `${id}.JPG`, caption: id, alt: `Alt ${id}`, shape: 'landscape', category: 'Places' });
const jpeg = (width, height) => sharp({ create: { width, height, channels: 3, background: '#357' } }).jpeg().toBuffer();
const plan = {
  withdraw: { old: 'replaced' },
  publish: ['first', 'second'].map((id) => ({ id, slug: `${id}-slug`, source: `cam/${id}.JPG`, caption: id, alt: `Alt ${id}`, category: 'Places' })),
};
const reviewed = { first: { width: 60, height: 40 }, second: { width: 60, height: 40 } };

let work;
let target;

// A gallery of two photographs, `kept` and `old`, with the plan's originals and renders beside it.
beforeEach(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'photography-apply-'));
  for (const directory of ['gallery', 'archive/cam', 'renders']) mkdirSync(path.join(work, directory), { recursive: true });
  target = { catalog: path.join(work, 'catalog.json'), manifest: path.join(work, 'manifest.json'), sources: path.join(work, 'sources.mjs'), derivatives: path.join(work, 'gallery') };
  const photographs = ['kept', 'old'].map(record);
  const picture = await jpeg(30, 20);
  writeFileSync(target.catalog, JSON.stringify({ schemaVersion: 1, captureTimeZone: 'America/New_York', hero: 'kept', categories: ['Places'], photographs }));
  writeFileSync(target.manifest, JSON.stringify(photographs.map(({ id, sourceFilename }) => ({
    id, sourceFilename, galleryFilename: `${id}-gallery.jpg`, viewerFilename: `${id}-viewer.jpg`, galleryWidth: 30, galleryHeight: 20, viewerWidth: 30, viewerHeight: 20,
  }))));
  writeFileSync(target.sources, "export const photographLibraryPaths = {\n  old: 'cam/old.JPG',\n};\n");
  for (const { id } of photographs) for (const kind of ['gallery', 'viewer']) writeFileSync(path.join(target.derivatives, `${id}-${kind}.jpg`), picture);
  for (const { id } of plan.publish) {
    writeFileSync(path.join(work, 'archive/cam', `${id}.JPG`), picture);
    writeFileSync(path.join(work, 'renders', `${id}.jpg`), await jpeg(60, 40));
  }
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

const refresh = () => applyRefresh({
  plan, library: path.join(work, 'archive'), renders: path.join(work, 'renders'), reviewed, target,
  result: applyPlan(JSON.parse(readFileSync(target.catalog, 'utf8')), plan, { first: 'landscape', second: 'landscape' }),
});
const contents = () => Object.fromEntries([target.catalog, target.manifest, target.sources, ...readdirSync(target.derivatives).map((name) => path.join(target.derivatives, name))]
  .map((file) => [path.basename(file), readFileSync(file, 'base64')]));
const publishedIds = () => JSON.parse(readFileSync(target.catalog, 'utf8')).photographs.map(({ id }) => id);
const files = (...ids) => ids.flatMap((id) => [`${id}-gallery.jpg`, `${id}-viewer.jpg`]);

test('puts new photographs in and takes withdrawn ones out, everywhere', async () => {
  await refresh();

  expect(publishedIds()).toEqual(['kept', 'first', 'second']);
  expect(JSON.parse(readFileSync(target.manifest, 'utf8')).map(({ id, viewerWidth }) => [id, viewerWidth])).toEqual([['kept', 30], ['first', 60], ['second', 60]]);
  expect(readFileSync(target.sources, 'utf8')).toBe("export const photographLibraryPaths = {\n  first: 'cam/first.JPG',\n  second: 'cam/second.JPG',\n};\n");
  expect(readdirSync(target.derivatives).sort()).toEqual(files('first', 'kept', 'second'));
});

test('changes no file when one render is not the one that was reviewed', async () => {
  writeFileSync(path.join(work, 'renders/second.jpg'), await jpeg(50, 40));
  const before = contents();

  await expect(refresh()).rejects.toThrow(/second\.jpg is not the render that was reviewed/);
  // A write already under way would land by now.
  await new Promise((resolve) => { setTimeout(resolve, 150); });
  expect(contents()).toEqual(before);
});

test('run again after a withdrawn file could not be deleted, it finishes the job', async () => {
  // A folder of that name cannot be deleted as a file, like one another program holds open.
  const stuck = path.join(target.derivatives, 'old-viewer.jpg');
  rmSync(stuck);
  mkdirSync(stuck);
  await expect(refresh()).rejects.toThrow(/old-viewer\.jpg/);

  rmSync(stuck, { recursive: true });
  writeFileSync(stuck, await jpeg(30, 20));
  await refresh();
  expect(existsSync(stuck)).toBe(false);
  expect(publishedIds()).toEqual(['kept', 'first', 'second']);
});
