// Develops photographs with QuangEdit's own pipeline, in Node: a RAW file through the RAW to JPG
// path (Camera Natural v2, Auto Exposure), or a camera JPEG through the same retouch, geometry and
// adjustment stages. One edit describes a photograph, so a render can always be repeated:
//   { exposure: 'auto' | EV, adjust: { shadows: 20 … }, angle, crop: { x, y, width, height },
//     heal: [{ x, y, radius, dx, dy }], blur: [{ points: [[x, y] …], strength }] }
// `heal` is in the photo's own space before the crop (radius: share of the short edge, dx and dy:
// where the clean texture is taken from; without them the editor finds it). `blur` covers
// number plates and is in the finished frame. Originals are only read.
// Run as a child process, it develops the jobs sent to it (developAll below).
import { fork } from 'node:child_process';
import { mkdir, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { neutralAdjustments, normalizeAdjustments } from '../src/editor/model/adjustments.mjs';
import { autoExposurePlan } from '../src/editor/model/rawConvert.mjs';
import { exportGeometry } from '../src/editor/io/files.mjs';
import { prepareRender, renderRgba8 } from '../src/editor/pipeline/cpuRenderer.mjs';
import { renderAnyImage } from '../src/editor/pipeline/detailRenderer.mjs';
import { applyRetouch, findHealSource } from '../src/editor/pipeline/retouch.mjs';
import { deriveParams } from '../src/editor/pipeline/spec.mjs';
import { warpImage, warpSpec } from '../src/editor/pipeline/warp.mjs';
import { NATURAL_VERSION } from '../src/editor/raw/rawProfiles.mjs';
import { createRawHandlers } from '../src/editor/raw/rawTasks.mjs';
import { AUTO_EXPOSURE } from '../src/editor/raw/rawAutoExposure.mjs';

const RAW_FILE = /\.(arw|nef|cr2|cr3|pef|dng|raf|orf|rw2|srw)$/i;
const EDIT_KEYS = ['exposure', 'adjust', 'angle', 'crop', 'heal', 'blur'];

/** QuangEdit settings of an edit (Auto Exposure is resolved separately, from the RAW file). */
export function editAdjustments(edit = {}, { raw = false, autoExposure = null } = {}) {
  const unknown = Object.keys(edit).filter((key) => !EDIT_KEYS.includes(key));
  if (unknown.length) throw new Error(`Unknown edit setting: ${unknown.join(', ')}.`);
  const wrong = Object.keys(edit.adjust ?? {}).filter((key) => !(key in neutralAdjustments()));
  if (wrong.length) throw new Error(`Unknown adjustment: ${wrong.join(', ')}.`);
  return normalizeAdjustments({
    ...edit.adjust,
    exposure: Number.isFinite(edit.exposure) ? edit.exposure : 0,
    raw: raw ? { profile: 'camera-natural', profileVersion: NATURAL_VERSION, autoExposure } : undefined,
    geometry: { angle: edit.angle ?? 0, crop: edit.crop ?? null },
    retouch: (edit.heal ?? []).map(({ x, y, radius, dx = 0, dy = 0 }, index) => ({
      id: `heal-${index + 1}`, type: 'heal', points: [[x, y]], radius, hardness: 0.6, offset: { x: dx, y: dy },
    })),
  });
}

/** Clean texture for heals that name no source, as a click in the editor would choose it. */
function chooseHealSources(image, retouch) {
  return retouch.map((op) => {
    if (op.offset.x || op.offset.y) return op;
    const found = findHealSource(image, op);
    return found ? { ...op, offset: found } : op;
  });
}

let libraw = null;
async function loadModule() {
  const { default: factory } = await import('libraw-wasm/dist/libraw.js');
  libraw ??= await readFile(new URL('../node_modules/libraw-wasm/dist/libraw.wasm', import.meta.url));
  return factory({ wasmBinary: libraw, printErr: () => {} });
}

/** The camera's embedded JPEG, small, for Auto Exposure to match. */
async function decodePreview({ bytes }) {
  const { data, info } = await sharp(Buffer.from(bytes)).resize(AUTO_EXPOSURE.sampleEdge, AUTO_EXPOSURE.sampleEdge, { fit: 'inside' })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

async function developRaw(file, edit) {
  const handlers = createRawHandlers(loadModule, { decodePreview });
  const blob = new File([await readFile(file)], path.basename(file));
  const { result: { raw, exposureSamples } } = await handlers.inspect({ file: blob, thumbnailEdge: 512 }, () => {});
  let adjustments = editAdjustments(edit, { raw: true });
  let autoExposure = null;
  if (edit.exposure === undefined || edit.exposure === 'auto') {
    const { changes } = autoExposurePlan([{ id: 'photo', raw, exposureSamples, history: { present: adjustments } }]);
    if (changes.length) { autoExposure = changes[0].ev; adjustments = changes[0].after; }
  }
  if (adjustments.retouch.some(({ offset }) => !offset.x && !offset.y)) {
    const { result: proxy } = await handlers.decode({ file: blob, maxEdge: 4096 });
    adjustments = { ...adjustments, retouch: chooseHealSources(proxy, adjustments.retouch) };
  }
  let pixels = null;
  const { result } = await handlers.export({ file: blob, raw, adjustments, settings: { format: 'jpeg', quality: 1, resize: { mode: 'original' } } }, ({ band, fraction, stage }) => {
    if (stage !== 'rendering' || !band) return;
    pixels ??= Buffer.alloc(Math.round(band.data.length / band.rows) * Math.round((band.row + band.rows) / fraction));
    pixels.set(band.data, band.row * (band.data.length / band.rows));
  });
  return { width: result.width, height: result.height, data: pixels, autoExposure };
}

// Adobe RGB (1998) samples to linear light, and linear sRGB to 8-bit sRGB.
const ADOBE_LINEAR = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** (563 / 256));
const SRGB_STEPS = 16384;
const SRGB_ENCODED = Uint8Array.from({ length: SRGB_STEPS + 1 }, (_, step) => {
  const value = step / SRGB_STEPS;
  return Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055));
});
const encoded = (value) => SRGB_ENCODED[Math.min(SRGB_STEPS, Math.max(0, Math.round(value * SRGB_STEPS)))];

/** Converts straight RGBA8 pixels from Adobe RGB to sRGB in place (both have the same white). */
export function adobeToSrgb(data) {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [ADOBE_LINEAR[data[i]], ADOBE_LINEAR[data[i + 1]], ADOBE_LINEAR[data[i + 2]]];
    data[i] = encoded(1.39835574 * r - 0.39835574 * g);
    data[i + 1] = encoded(g);
    data[i + 2] = encoded(1.04292899 * b - 0.04292899 * g);
  }
}

/** Cameras set to Adobe RGB (file names starting with "_") say so in EXIF only: browsers and sharp would show washed-out colours. */
async function isUntaggedAdobeRgb(file) {
  if ((await sharp(file).metadata()).icc) return false;
  const exif = await exifr.parse(file, { pick: ['InteropIndex'], interop: true }).catch(() => null);
  return exif?.InteropIndex === 'R03';
}

async function developJpeg(file, edit) {
  const { data, info } = await sharp(file).rotate().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (await isUntaggedAdobeRgb(file)) adobeToSrgb(data);
  let image = { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
  const adjustments = editAdjustments(edit);
  applyRetouch(image, chooseHealSources(image, adjustments.retouch));
  const native = { width: image.width, height: image.height };
  const geometry = exportGeometry(adjustments.geometry, native, { mode: 'original' });
  if (!geometry.identity) {
    const spec = warpSpec(geometry.plan, geometry.output, native);
    image = warpImage(image, spec.matrix, spec);
  }
  const params = deriveParams(adjustments);
  const rendered = params.spatialActive
    ? renderAnyImage(image, params, { nativeWidth: image.width, nativeHeight: image.height })
    : renderRgba8(image.data, prepareRender(params));
  return { width: image.width, height: image.height, data: Buffer.from(rendered.buffer, rendered.byteOffset, rendered.length), autoExposure: null };
}

/** Blurs number plates beyond reading, with a soft edge that follows the plate's outline. */
export async function blurAreas({ width, height, data }, areas = []) {
  const pixels = areas.length ? Buffer.from(data) : data;
  for (const { points, strength = 1 } of areas) {
    const [xs, ys] = [points.map(([x]) => x * width), points.map(([, y]) => y * height)];
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const sigma = Math.max(2, (span / 9) * strength);
    const feather = Math.max(1, sigma / 5);
    const pad = Math.ceil(feather * 4);
    const left = Math.max(0, Math.floor(Math.min(...xs) - pad)); const top = Math.max(0, Math.floor(Math.min(...ys) - pad));
    const box = { left, top, width: Math.min(width, Math.ceil(Math.max(...xs) + pad)) - left, height: Math.min(height, Math.ceil(Math.max(...ys) + pad)) - top };
    const outline = xs.map((x, index) => `${(x - left).toFixed(1)},${(ys[index] - top).toFixed(1)}`).join(' ');
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><polygon points="${outline}" fill="#fff"/></svg>`);
    const [inside, soft, plate] = await Promise.all([
      sharp(svg).extractChannel(3).raw().toBuffer(),
      sharp(svg).blur(feather).extractChannel(3).raw().toBuffer(),
      sharp(pixels, { raw: { width, height, channels: 4 } }).extract(box).raw().toBuffer(),
    ]);
    // With the outline as its alpha, the blur weighs the plate's own colours only: no bodywork smears in.
    for (let i = 0; i < inside.length; i += 1) plate[i * 4 + 3] = inside[i];
    const blurred = await sharp(plate, { raw: { width: box.width, height: box.height, channels: 4 } }).blur(sigma).raw().toBuffer();
    for (let i = 0; i < soft.length; i += 1) {
      const target = ((top + Math.floor(i / box.width)) * width + left + (i % box.width)) * 4;
      const share = soft[i] / 255;
      for (let channel = 0; channel < 3; channel += 1) {
        pixels[target + channel] = Math.round(pixels[target + channel] * (1 - share) + blurred[i * 4 + channel] * share);
      }
    }
  }
  return { width, height, data: pixels };
}

/** Develops one photograph to a full-size JPEG without metadata. */
export async function developPhotograph({ file, edit = {}, output }) {
  const developed = await (RAW_FILE.test(file) ? developRaw : developJpeg)(file, edit);
  const { width, height, data } = await blurAreas(developed, edit.blur);
  await mkdir(path.dirname(output), { recursive: true });
  const partial = output.replace(/\.jpg$/, `.${process.pid}.partial`);
  await sharp(data, { raw: { width, height, channels: 4 } }).removeAlpha().jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toFile(partial);
  await rename(partial, output);
  return { width, height, autoExposure: developed.autoExposure };
}

/**
 * Develops many photographs in child processes: a full-size decode holds several hundred MB that
 * only the end of its process gives back.
 * :param jobs: [{ file, edit, output }]
 * :returns: one { width, height, autoExposure } or { error } per job, in order
 */
export async function developAll(jobs, { concurrency = 6, onDone = () => {} } = {}) {
  const results = new Array(jobs.length);
  const queue = jobs.map((job, index) => ({ job, index }));
  const run = () => new Promise((resolve) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker'], { serialization: 'advanced' });
    let current = null;
    const next = () => {
      current = queue.shift() ?? null;
      if (current) child.send(current.job); else child.disconnect();
    };
    child.on('message', (result) => { results[current.index] = result; onDone(current.job, result); next(); });
    child.on('exit', () => {
      if (current && !results[current.index]) results[current.index] = { error: 'The development process ended.' };
      resolve(queue.length && current ? run() : undefined);
    });
    next();
  });
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, run));
  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--worker') {
  process.on('message', async (job) => {
    try {
      process.send(await developPhotograph(job));
    } catch (error) {
      process.send({ error: error.message });
    }
  });
}
