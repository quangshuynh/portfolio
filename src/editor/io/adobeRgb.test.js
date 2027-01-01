// @vitest-environment node
import { adobeToSrgb, decodeHeader } from './adobeRgb.mjs';

test('converts Adobe RGB to sRGB: greys stay, colours get their real strength', () => {
  const data = Uint8ClampedArray.from([128, 128, 128, 255, 200, 100, 50, 255, 0, 255, 0, 255]);
  adobeToSrgb(data);

  // From the published primaries of both spaces; pure green lies outside sRGB and clips.
  const expected = [129, 129, 129, 255, 227, 100, 42, 255, 0, 255, 0, 255];
  data.forEach((value, index) => expect(Math.abs(value - expected[index])).toBeLessThanOrEqual(1));
});

test('a file is read as Adobe RGB when it is and its edit says so', () => {
  const camera = { format: 'jpeg', orientation: 1, adobeRgb: true };
  const plain = { format: 'jpeg', orientation: 1 };
  expect(decodeHeader(camera, true)).toBe(camera);
  expect(decodeHeader(camera, undefined)).toEqual({ ...camera, adobeRgb: false });
  expect(decodeHeader(plain, true)).toBe(plain);
});
