// @vitest-environment node
import exifr from 'exifr';
import sharp from 'sharp';
import { buildExifTiff, exifDate, insertExif, toRational, withRawExif } from './jpegExif.mjs';

const RAW = {
  make: 'Sony',
  model: 'ILCE-7M3',
  lens: 'E 28-75mm F2.8 A063',
  iso: 640,
  shutter: 1 / 500,
  aperture: 2.8,
  focalLength: 75,
  captured: new Date(2026, 11, 1, 15, 29, 15).getTime(),
};

const jpeg = async (options = {}) => new Uint8Array(await sharp({ create: { width: 8, height: 6, channels: 3, background: '#808080' } }).jpeg(options).toBuffer());
const parse = (bytes) => exifr.parse(Buffer.from(bytes), { reviveValues: false, translateValues: false, mergeOutput: true });

test('camera dates come back exactly as the camera clock wrote them', () => {
  expect(exifDate(RAW.captured)).toBe('2026:12:01 15:29:15');
  expect(exifDate(null)).toBeNull();
  expect(exifDate(0)).toBeNull();
});

test('rationals keep exposure times as 1/n and other values exact', () => {
  expect(toRational(1 / 500, { reciprocal: true })).toEqual([1, 500]);
  expect(toRational(1 / 3, { reciprocal: true })).toEqual([1, 3]);
  expect(toRational(2.5, { reciprocal: true })).toEqual([5, 2]);
  expect(toRational(2.8)).toEqual([14, 5]);
  expect(toRational(0)).toBeNull();
  expect(toRational(Number.NaN)).toBeNull();
});

test('a converted JPEG carries the camera, lens, exposure and capture time, upright and sRGB', async () => {
  const out = insertExif(await jpeg(), buildExifTiff(RAW, { width: 6000, height: 4000 }));
  const tags = await parse(out);
  expect(tags).toMatchObject({
    Make: 'Sony', Model: 'ILCE-7M3', LensModel: 'E 28-75mm F2.8 A063', Orientation: 1, Software: 'QuangEdit',
    ISO: 640, FNumber: 2.8, FocalLength: 75, ColorSpace: 1, ExifImageWidth: 6000, ExifImageHeight: 4000,
    DateTimeOriginal: '2026:12:01 15:29:15', CreateDate: '2026:12:01 15:29:15',
  });
  expect(tags.ExposureTime).toBeCloseTo(1 / 500, 8);
  // Still a decodable JPEG of the same pixels.
  expect(await sharp(Buffer.from(out)).metadata()).toMatchObject({ width: 8, height: 6, format: 'jpeg' });
});

test('missing values are left out rather than written as zero; no GPS or serial numbers', async () => {
  const tags = await parse(insertExif(await jpeg(), buildExifTiff({ make: 'Canon', model: 'EOS R', iso: null, shutter: null, aperture: null, focalLength: null, captured: null, lens: '' }, { width: 10, height: 10 })));
  expect(tags.Make).toBe('Canon');
  for (const tag of ['ISO', 'FNumber', 'ExposureTime', 'FocalLength', 'DateTimeOriginal', 'LensModel', 'latitude', 'GPSLatitude', 'SerialNumber', 'BodySerialNumber']) {
    expect(tags[tag]).toBeUndefined();
  }
});

test('JFIF stays first and an older Exif segment is replaced, not duplicated', async () => {
  // Browsers' canvas encoders write a JFIF APP0 right after SOI; sharp does not, so add one.
  const plain = await jpeg();
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const withJfif = new Uint8Array([0xff, 0xd8, ...app0, ...plain.subarray(2)]);
  const once = insertExif(withJfif, buildExifTiff({ ...RAW, model: 'First' }, {}));
  const twice = insertExif(once, buildExifTiff(RAW, {}));
  expect([twice[2], twice[3]]).toEqual([0xff, 0xe0]);
  const exifSegments = Buffer.from(twice).toString('latin1').split('Exif\0\0').length - 1;
  expect(exifSegments).toBe(1);
  expect((await parse(twice)).Model).toBe('ILCE-7M3');
});

test('non-JPEG data and non-RAW photos pass through untouched', async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  expect(insertExif(png, buildExifTiff(RAW, {}))).toBe(png);
  const blob = new Blob([await jpeg()], { type: 'image/jpeg' });
  expect(await withRawExif(blob, null, {})).toBe(blob);
  const webp = new Blob([png], { type: 'image/webp' });
  expect(await withRawExif(webp, RAW, {})).toBe(webp);
  const marked = await withRawExif(blob, RAW, { width: 8, height: 6 });
  expect(marked.type).toBe('image/jpeg');
  expect((await parse(new Uint8Array(await marked.arrayBuffer()))).Model).toBe('ILCE-7M3');
});
