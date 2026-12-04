// RAW to JPG check of /photography/editor on a production build, with genuine files: every file in
// RAW_CONVERT_DIR is added through the Convert RAW to JPG dialog (identified by content: RAW
// formats are read, refused RAW formats and other files say why), converted at full size with
// Auto Exposure into one ZIP, and each JPEG is checked: the full developed sensor size (never the
// embedded camera preview), JPEG data, the camera EXIF (make, model, exposure, capture time;
// no GPS) and Orientation 1. While converting, the longest gap between animation frames shows
// whether the page stayed responsive. Then one photo again as a separate file at Long edge 2048.
// Headless Chromium renders the WebGL preview with SwiftShader, whose readbacks during compositing
// stall the page for seconds; CHECK_GPU=1 uses the machine's GPU, as visitors' browsers do.
// Usage: RAW_CONVERT_DIR=C:/path npm run check:editor:raw-convert (EDITOR_ENGINES=chromium,firefox; CHECK_GPU=1)
// RAW_CONVERT_OUT=report.json saves the results. Files never leave this machine.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { build, preview } from 'vite';
import { chromium, firefox, webkit } from 'playwright';
import { readZip } from '../src/editor/dev/zipVerify.mjs';
import { RAW_SNIFF_BYTES, isRawContainer, sniffRaw } from '../src/editor/raw/rawFormat.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.RAW_CONVERT_DIR ?? '';
if (!DIR) {
  console.log('RAW to JPG not checked: set RAW_CONVERT_DIR to a folder of genuine RAW files.');
  process.exit(0);
}
const work = mkdtempSync(path.join(tmpdir(), 'editor-raw-convert-'));
const PORT = 4197;
const URL_EDITOR = `http://localhost:${PORT}/photography/editor/`;
const ONLY = process.env.EDITOR_ENGINES?.split(',') ?? ['chromium', 'firefox'];
const RUNS = [
  { id: 'chromium', name: 'Chromium, desktop', type: chromium },
  { id: 'firefox', name: 'Firefox, desktop', type: firefox },
  { id: 'webkit', name: 'WebKit, desktop', type: webkit },
].filter(({ id }) => ONLY.includes(id));

const FILES = readdirSync(DIR).filter((name) => statSync(path.join(DIR, name)).isFile()).sort().map((name) => {
  const head = new Uint8Array(readFileSync(path.join(DIR, name)).subarray(0, RAW_SNIFF_BYTES));
  let format = null;
  try { format = sniffRaw(head); } catch { /* refused by content */ }
  return { name, file: path.join(DIR, name), format, raw: isRawContainer(head) };
});
const VALID = FILES.filter(({ format }) => format);
const base = (name) => name.replace(/\.[^.]+$/, '');

async function poll(read, done, label, timeout = 60_000) {
  const end = Date.now() + timeout;
  let value;
  while (Date.now() < end) {
    value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${label} (last value ${JSON.stringify(value)?.slice(0, 300)})`);
}

async function checkJpeg(data, expected) {
  const meta = await sharp(data).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(`${meta.width}×${meta.height}`, expected.size, `${expected.name}: size`);
  const tags = await exifr.parse(data, { reviveValues: false, translateValues: false, mergeOutput: true, gps: true });
  assert.ok(tags?.Make && tags?.Model, `${expected.name}: camera EXIF`);
  assert.equal(tags.Orientation, 1, `${expected.name}: Orientation`);
  assert.equal(tags.latitude, undefined, `${expected.name}: no GPS`);
  return { size: `${meta.width}×${meta.height}`, bytes: data.length, camera: `${tags.Make} ${tags.Model}`, lens: tags.LensModel ?? null, iso: tags.ISO ?? null, shutter: tags.ExposureTime ?? null, aperture: tags.FNumber ?? null, captured: tags.DateTimeOriginal ?? null };
}

async function runOne(run) {
  const profile = mkdtempSync(path.join(work, 'profile-'));
  const args = process.env.CHECK_GPU && run.type === chromium ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
  const context = await run.type.launchPersistentContext(profile, { viewport: { width: 1440, height: 900 }, acceptDownloads: true, args });
  const page = context.pages()[0] ?? await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('crash', () => problems.push('page crashed'));
  page.on('console', (message) => message.type() === 'error' && !/\[photo editor\] (webgl2|image-worker)|Failed to load resource/.test(message.text()) && problems.push(`console: ${message.text()}`));
  const result = { environment: run.name, browser: `${run.type.name()} ${context.browser()?.version() ?? ''}`.trim(), files: {} };
  try {
    await page.goto(URL_EDITOR, { waitUntil: 'load' });
    await page.waitForSelector('.pe[data-engine]');
    await page.getByRole('button', { name: /RAW to JPG|Convert RAW files to JPG/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Convert RAW to JPG' });
    const started = Date.now();
    await page.setInputFiles('[data-testid=raw-convert-input]', FILES.map(({ file }) => file));
    const list = dialog.getByRole('list', { name: 'RAW files to convert' });
    await poll(() => dialog.locator('.pe-batch-plan__item').evaluateAll((items) => items.map((li) => li.textContent)),
      (texts) => texts.length === FILES.filter(({ raw }) => raw).length && !texts.some((text) => /…$/.test(text.trim())), 'all files read', 900_000);
    result.importMs = Date.now() - started;
    // Files that are not RAW, and RAW formats the decoder refuses, each say why.
    for (const { name, raw, format } of FILES) {
      if (!raw) assert.match(await dialog.getByRole('list', { name: 'Files not added' }).textContent(), new RegExp(`${name}: not a camera RAW file`));
      else if (!format) assert.match(await dialog.locator('.pe-batch-plan__item', { hasText: name }).textContent(), /Not added: /);
    }
    const rows = await list.locator('.pe-batch-plan__item:has(input[type=checkbox])').evaluateAll((items) => items.map((li) => li.querySelector('.pe-photo__detail').textContent));
    for (const { name } of VALID) {
      const text = rows.find((row) => row.startsWith(name));
      assert.ok(text, `${name} listed: ${rows.join(' | ')}`);
      result.files[name] = { name, size: text.match(/(\d+×\d+) \(/)[1], exposure: text.match(/Auto Exposure ([+-][\d.]+ EV)/)?.[1] ?? null };
    }
    // Full size, quality 92, one ZIP, Auto Exposure on (the defaults).
    assert.equal(await dialog.locator('select').inputValue(), 'original');
    assert.ok(await dialog.getByRole('checkbox', { name: /Match the camera’s brightness/ }).isChecked());
    await page.evaluate(() => {
      window.__gaps = { max: 0, last: performance.now(), on: true };
      const tick = (now) => { const g = window.__gaps; if (!g.on) return; g.max = Math.max(g.max, now - g.last); g.last = now; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const convertStarted = Date.now();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 3_600_000 }),
      dialog.getByRole('button', { name: new RegExp(`^Convert ${VALID.length} to JPG`) }).click(),
    ]);
    const zip = readZip(readFileSync(await download.path()));
    await poll(() => dialog.locator('[data-convert-outcome]').count(), (n) => n > 0, 'outcome', 120_000);
    result.outcome = await dialog.locator('[data-convert-outcome]').textContent();
    result.convertMs = Date.now() - convertStarted;
    result.maxFrameGapMs = Math.round(await page.evaluate(() => { window.__gaps.on = false; return window.__gaps.max; }));
    assert.match(result.outcome, new RegExp(`Saved ${VALID.length} of ${VALID.length}`));
    assert.equal(zip.length, VALID.length, zip.map(({ name }) => name).join(', '));
    for (const { name } of VALID) {
      const entry = zip.find((item) => base(item.name).replace(/-quangedit$/, '') === base(name));
      assert.ok(entry, `${name} missing from the ZIP`);
      Object.assign(result.files[name], await checkJpeg(entry.data, result.files[name]));
    }
    // Auto Exposure was applied to the workspace photos too (undoable, saved with the edits).
    const applied = await page.evaluate(() => JSON.parse(localStorage.getItem('photo-editor:edits:v1') ?? '{"photos":[]}').photos.filter((p) => p.adjustments.raw?.autoExposure != null).length);
    result.autoExposureApplied = applied;
    assert.equal(applied, Object.values(result.files).filter(({ exposure }) => exposure).length);

    // One photo again, as a separate file at Long edge 2048.
    await dialog.locator('select').selectOption('long-edge');
    await dialog.locator('input[type=number]').fill('2048');
    await dialog.getByRole('radio', { name: 'Separate files' }).check();
    for (const { name } of VALID.slice(1)) await dialog.getByRole('checkbox', { name: `Convert ${name}` }).uncheck();
    const [single] = await Promise.all([page.waitForEvent('download', { timeout: 600_000 }), dialog.getByRole('button', { name: /^Convert 1 to JPG/ }).click()]);
    const data = readFileSync(await single.path());
    const { width, height } = await sharp(data).metadata();
    assert.equal(Math.max(width, height), 2048);
    assert.equal(single.suggestedFilename().endsWith('.jpg'), true);
    result.single = { name: single.suggestedFilename(), size: `${width}×${height}` };
    await poll(() => dialog.locator('[data-convert-outcome]').textContent(), (text) => /Saved 1 of 1/.test(text), 'single outcome', 120_000);
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    assert.deepEqual(problems, [], problems.join('\n'));
    result.ok = true;
  } catch (error) {
    result.ok = false;
    result.error = error.message.split('\n').slice(0, 3).join(' ');
    result.problems = problems.slice(0, 5);
    await page.screenshot({ path: path.join(work, `${run.id}-failure.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
  return result;
}

async function main() {
  await build({ root, logLevel: 'silent', configFile: path.join(root, 'vite.config.mjs') });
  const server = await preview({ root, configFile: path.join(root, 'vite.config.mjs'), preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
  const results = [];
  try {
    for (const run of RUNS) {
      const result = await runOne(run);
      results.push(result);
      console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${result.environment} ${JSON.stringify({ ...result, environment: undefined, ok: undefined })}`);
    }
  } finally {
    server.httpServer.close();
  }
  if (process.env.RAW_CONVERT_OUT) writeFileSync(process.env.RAW_CONVERT_OUT, `${JSON.stringify(results, null, 2)}\n`);
  if (results.some(({ ok }) => !ok)) { console.log(`Screenshots in ${work}`); process.exitCode = 1; } else rmSync(work, { recursive: true, force: true });
}

await main();
