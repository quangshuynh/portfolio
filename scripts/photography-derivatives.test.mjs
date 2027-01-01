// @vitest-environment node
// Makes gallery images from small synthetic camera files.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { withInterop } from '../src/editor/dev/interopFixture.mjs';
import { createDerivative } from './photography-derivatives.mjs';

let dir;
beforeAll(() => { dir = mkdtempSync(path.join(tmpdir(), 'photography-derivatives-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The colour of the 30 px gallery image made from a flat orange JPEG that `change` was applied to. */
async function galleryColour(name, change, encode = (image) => image) {
  const flat = sharp({ create: { width: 60, height: 40, channels: 3, background: { r: 200, g: 100, b: 50 } } });
  const file = path.join(dir, name);
  const output = path.join(dir, `gallery-${name}`);
  writeFileSync(file, change(new Uint8Array(await encode(flat).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer())));
  expect(await createDerivative(file, output, { width: 30, height: 30 }, 100)).toMatchObject({ width: 30, height: 20 });
  return [...await sharp(output).extract({ left: 15, top: 10, width: 1, height: 1 }).raw().toBuffer()];
}

const expectNear = (colour, expected) => colour.forEach((value, index) => expect(Math.abs(value - expected[index]), `${colour}`).toBeLessThanOrEqual(2));

test('a camera JPEG in Adobe RGB without a profile keeps its real colours', async () => {
  expectNear(await galleryColour('_camera.jpg', (jpeg) => withInterop(jpeg, 'R03')), [227, 100, 42]);
});

test('other JPEGs keep the colours their profile, or sRGB, gives them', async () => {
  expectNear(await galleryColour('srgb.jpg', (jpeg) => withInterop(jpeg, 'R98')), [200, 100, 50]);
  expectNear(await galleryColour('tagged.jpg', (jpeg) => withInterop(jpeg, 'R03'), (image) => image.withIccProfile('srgb')), [200, 100, 50]);
});
