// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { hasLocation, removeLocation } from './photo-location.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'photo-location-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

// Made-up coordinates in the middle of the Atlantic.
const located = () => sharp({ create: { width: 24, height: 16, channels: 3, background: '#467' } })
  .withExif({
    IFD0: { Make: 'Example', Model: 'Phone' },
    IFD2: { ExposureTime: '1/60', DateTimeOriginal: '2026:01:02 03:04:05' },
    IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '30/1 15/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '40/1 30/1 0/1' },
  });

const imagesIn = (directory) => readdirSync(path.join(root, directory), { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && /\.(jpe?g|png|webp|avif|tiff?|heic)$/i.test(entry.name))
  .map((entry) => path.join(entry.parentPath, entry.name));

describe('photo location', () => {
  it('is found in JPEG and WebP files', async () => {
    const jpeg = path.join(work, 'located.jpg');
    const webp = path.join(work, 'located.webp');
    const plain = path.join(work, 'plain.jpg');
    writeFileSync(jpeg, await located().jpeg().toBuffer());
    writeFileSync(webp, await located().webp().toBuffer());
    writeFileSync(plain, await sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } }).withExif({ IFD0: { Model: 'Phone' } }).jpeg().toBuffer());
    expect(await hasLocation(jpeg)).toBe(true);
    expect(await hasLocation(webp)).toBe(true);
    expect(await hasLocation(plain)).toBe(false);
  });

  it('is removed from a JPEG without touching its pixels or its other metadata', async () => {
    const before = await located().jpeg().toBuffer();
    expect(await exifr.gps(before)).toEqual({ latitude: 30.25, longitude: -40.5 });
    const after = removeLocation(before);
    expect(after).toHaveLength(before.length);
    expect(await exifr.gps(after)).toBeUndefined();
    const exif = await exifr.parse(after, { gps: true });
    expect(exif).toMatchObject({ Make: 'Example', Model: 'Phone', ExposureTime: 1 / 60 });
    expect(Object.keys(exif).filter((key) => /gps|latitude|longitude/i.test(key))).toEqual([]);
    const pixels = (buffer) => sharp(buffer).raw().toBuffer();
    expect((await pixels(after)).equals(await pixels(before))).toBe(true);
    // The numbers themselves are gone, not only the pointer to them.
    expect(after.equals(removeLocation(after))).toBe(true);
    const numbers = Buffer.alloc(24);
    [30, 1, 15, 1, 0, 1].forEach((value, index) => numbers.writeUInt32LE(value, index * 4));
    const swapped = Buffer.from(numbers).swap32();
    expect(before.includes(numbers) || before.includes(swapped)).toBe(true);
    expect(after.includes(numbers) || after.includes(swapped)).toBe(false);
  });

  it('is never removed from a file outside the repository, such as an original', async () => {
    const original = path.join(work, 'original.jpg');
    const bytes = await located().jpeg().toBuffer();
    writeFileSync(original, bytes);
    const { status, stderr } = spawnSync(process.execPath, [path.join(root, 'scripts/photo-location.mjs'), '--remove', original], { encoding: 'utf8' });
    expect(readFileSync(original).equals(bytes)).toBe(true);
    expect(stderr).toMatch(/outside the repository/);
    expect(status).toBe(1);
  });

  it('is in no image of this repository', async () => {
    const files = ['src/assets', 'public', 'docs'].flatMap(imagesIn);
    expect(files.length).toBeGreaterThan(100);
    const found = [];
    for (const file of files) if (await hasLocation(file)) found.push(path.relative(root, file));
    // To fix one: node scripts/photo-location.mjs --remove <file>
    expect(found).toEqual([]);
  }, 60_000);
});
