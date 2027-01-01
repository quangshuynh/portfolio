// Test fixture: a JPEG that names its colour space only through the EXIF interoperability index,
// as cameras do: "R98" for sRGB, "R03" for Adobe RGB. No colour profile is added.

import { insertExif } from '../io/jpegExif.mjs';

/** A minimal TIFF block: IFD0 → Exif IFD → Interoperability IFD → index. */
export function interopTiff(index = 'R03', little = true) {
  const view = new DataView(new ArrayBuffer(62));
  view.setUint16(0, little ? 0x4949 : 0x4d4d);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  // One entry per IFD; returns where its value goes.
  const ifd = (at, tag, type, count) => {
    view.setUint16(at, 1, little);
    view.setUint16(at + 2, tag, little);
    view.setUint16(at + 4, type, little);
    view.setUint32(at + 6, count, little);
    return at + 10;
  };
  view.setUint32(ifd(8, 0x8769, 4, 1), 26, little);
  view.setUint32(ifd(26, 0xa005, 4, 1), 44, little);
  const text = ifd(44, 0x0001, 2, 4);
  [...index].forEach((letter, i) => view.setUint8(text + i, letter.charCodeAt(0)));
  return new Uint8Array(view.buffer);
}

/** `jpeg` (Uint8Array) with that EXIF block instead of its own. */
export const withInterop = (jpeg, index, little) => insertExif(jpeg, interopTiff(index, little));
