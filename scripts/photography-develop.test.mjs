// @vitest-environment node
// Develops small synthetic JPEGs with the editor's own stages.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { withInterop } from '../src/editor/dev/interopFixture.mjs';
import { blurAreas, developPhotograph, editAdjustments } from './photography-develop.mjs';

let dir;
const at = (name) => path.join(dir, name);
const pixels = async (file, box) => sharp(file).extract(box).removeAlpha().raw().toBuffer();
const mean = (data) => data.reduce((sum, value) => sum + value, 0) / data.length;
const spread = (data) => Math.max(...data) - Math.min(...data);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'photography-develop-'));
  // A flat blue frame, brighter on the right, with a dark speck and black-and-white "lettering".
  const letters = Array.from({ length: 8 }, (_, i) => `<rect x="${300 + i * 10}" y="250" width="5" height="30" fill="#000"/>`).join('');
  const scene = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="rgb(60,110,170)"/>
    <rect x="450" width="150" height="400" fill="rgb(150,180,210)"/><circle cx="120" cy="80" r="5" fill="rgb(20,40,60)"/>
    <rect x="295" y="245" width="90" height="40" fill="#fff"/>${letters}</svg>`;
  const image = sharp(Buffer.from(scene)).removeAlpha();
  await image.clone().withExif({ IFD0: { Make: 'SONY', Model: 'ILCE-7M3' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '43/1 9/1 0/1' } }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toFile(at('scene.jpg'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('an untouched photograph keeps its size and colours and loses its metadata', async () => {
  const result = await developPhotograph({ file: at('scene.jpg'), output: at('same.jpg') });

  expect(result).toEqual({ width: 600, height: 400, autoExposure: null });
  const box = { left: 20, top: 200, width: 60, height: 60 };
  expect(Math.abs(mean(await pixels(at('same.jpg'), box)) - mean(await pixels(at('scene.jpg'), box)))).toBeLessThan(1);
  const metadata = await sharp(at('same.jpg')).metadata();
  expect([metadata.exif, metadata.xmp, metadata.icc]).toEqual([undefined, undefined, undefined]);
});

test('an Adobe RGB camera JPEG without a profile is developed in its real colours', async () => {
  writeFileSync(at('_scene.jpg'), withInterop(new Uint8Array(readFileSync(at('scene.jpg'))), 'R03'));
  await developPhotograph({ file: at('_scene.jpg'), output: at('real.jpg') });

  // The flat blue frame: Adobe RGB (60, 110, 170) is a stronger blue in sRGB, with no red left.
  const [r, g, b] = await pixels(at('real.jpg'), { left: 30, top: 220, width: 1, height: 1 });
  expect(r).toBeLessThan(5);
  expect(Math.abs(g - 110)).toBeLessThan(3);
  expect(Math.abs(b - 174)).toBeLessThan(3);
});

test('crops to the part of the frame that was asked for, and brightens', async () => {
  const right = { crop: { x: 0.75, y: 0, width: 0.25, height: 0.5 } };
  expect(await developPhotograph({ file: at('scene.jpg'), edit: right, output: at('crop.jpg') })).toMatchObject({ width: 150, height: 200 });
  await developPhotograph({ file: at('scene.jpg'), edit: { ...right, exposure: 0.5 }, output: at('bright.jpg') });

  const box = { left: 20, top: 20, width: 100, height: 100 };
  const plain = mean(await pixels(at('crop.jpg'), box));
  expect(Math.abs(plain - 180)).toBeLessThan(1);
  expect(mean(await pixels(at('bright.jpg'), box))).toBeGreaterThan(plain + 10);
});

test('removes a speck of dust with clean texture from beside it', async () => {
  const speck = { left: 114, top: 74, width: 12, height: 12 };
  expect(spread(await pixels(at('scene.jpg'), speck))).toBeGreaterThan(100);

  await developPhotograph({ file: at('scene.jpg'), edit: { heal: [{ x: 0.2, y: 0.2, radius: 0.03 }] }, output: at('healed.jpg') });
  const healed = await pixels(at('healed.jpg'), speck);
  const clean = await pixels(at('scene.jpg'), { ...speck, top: 150 });
  expect(Math.abs(mean(healed) - mean(clean))).toBeLessThan(4);
  expect(spread(healed)).toBeLessThan(spread(clean) + 20);
});

test('blurs a number plate beyond reading and nothing around it', async () => {
  const plate = [[0.49, 0.61], [0.645, 0.61], [0.645, 0.715], [0.49, 0.715]];
  await developPhotograph({ file: at('scene.jpg'), edit: { blur: [{ points: plate }] }, output: at('blurred.jpg') });

  const letters = { left: 320, top: 258, width: 40, height: 14 };
  expect(spread(await pixels(at('scene.jpg'), letters))).toBeGreaterThan(200);
  const blurred = await pixels(at('blurred.jpg'), letters);
  expect(spread(blurred)).toBeLessThan(25);
  // The plate keeps its own mean tone: white with half black letters is neither.
  expect(mean(blurred)).toBeGreaterThan(90);
  expect(mean(blurred)).toBeLessThan(200);
  // The bodywork right beside the plate, on every side, is as it was.
  for (const beside of [[270, 250, 15, 30], [395, 250, 15, 30], [310, 222, 60, 12], [310, 296, 60, 12]]) {
    const [left, top, width, height] = beside;
    const [before, after] = await Promise.all(['scene.jpg', 'blurred.jpg'].map((name) => pixels(at(name), { left, top, width, height })));
    expect(Math.abs(mean(after) - mean(before)), beside.join()).toBeLessThan(2);
  }
});

test('blurring no areas returns the picture as it was', async () => {
  const image = { width: 2, height: 1, data: Buffer.from([1, 2, 3, 255, 4, 5, 6, 255]) };
  expect(await blurAreas(image)).toEqual(image);
});

test('an edit with an unknown setting is refused', () => {
  expect(() => editAdjustments({ crops: {} })).toThrow('Unknown edit setting: crops');
  expect(() => editAdjustments({ adjust: { brightnes: 10 } })).toThrow('Unknown adjustment: brightnes');
});
