// Keeps places out of the public repository: a phone writes exact coordinates into every photo.
// `npm test` fails while an image under src/assets, public or docs carries them.
// Usage: node scripts/photo-location.mjs [--remove] <file…>
//   lists the files that carry a location; --remove clears it from this repository's JPEGs in
//   place (same pixels, same size, all other metadata kept). Files elsewhere are never changed.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { isInside, projectRoot } from './photography-catalog-files.mjs';

const GPS_POINTER = 0x8825;
// Bytes per value for the TIFF types 1–12.
const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');

/** True when an image's EXIF or XMP holds a location. */
export async function hasLocation(file) {
  // Through memory: on Windows, sharp keeps a file it opened by name locked against writing.
  const { exif, xmp } = await sharp(readFileSync(file)).metadata();
  if (xmp && /GPSL(at|ong)itude/i.test(xmp.toString('utf8'))) return true;
  if (!exif) return false;
  const tiff = exif.subarray(0, 6).equals(EXIF_HEADER) ? exif.subarray(6) : exif;
  // An unreadable block must not pass as "no location", so errors are not caught.
  return await exifr.gps(tiff) !== undefined;
}

/** Clears the GPS directory of one EXIF block (`tiff` is a view, changed in place). */
function clearGps(tiff) {
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const main = u32(4);
  const count = u16(main);
  const entryAt = (directory, index) => directory + 2 + index * 12;
  const index = Array.from({ length: count }, (_, i) => i).find((i) => u16(entryAt(main, i)) === GPS_POINTER);
  if (index === undefined) return;
  const gps = u32(entryAt(main, index) + 8);
  const gpsCount = u16(gps);
  for (let i = 0; i < gpsCount; i += 1) {
    const entry = entryAt(gps, i);
    const bytes = (TYPE_BYTES[u16(entry + 2)] ?? 0) * u32(entry + 4);
    if (bytes > 4) tiff.fill(0, u32(entry + 8), u32(entry + 8) + bytes);
  }
  tiff.fill(0, gps, entryAt(gps, gpsCount) + 4);
  // Close the gap in the main directory; everything else is addressed by offset and stays put.
  const after = entryAt(main, index + 1);
  const end = entryAt(main, count) + 4;
  tiff.copyWithin(after - 12, after, end);
  tiff.fill(0, end - 12, end);
  if (little) tiff.writeUInt16LE(count - 1, main); else tiff.writeUInt16BE(count - 1, main);
}

/** A copy of a JPEG without its GPS directory. */
export function removeLocation(jpeg) {
  const out = Buffer.from(jpeg);
  if (out.readUInt16BE(0) !== 0xffd8) throw new Error('Not a JPEG file.');
  for (let at = 2; at + 4 <= out.length && out[at] === 0xff && out[at + 1] !== 0xda;) {
    const length = out.readUInt16BE(at + 2);
    if (out[at + 1] === 0xe1 && out.subarray(at + 4, at + 10).equals(EXIF_HEADER)) clearGps(out.subarray(at + 10, at + 2 + length));
    at += 2 + length;
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const remove = process.argv.includes('--remove');
  const files = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
  if (!files.length) {
    console.error('Usage: node scripts/photo-location.mjs [--remove] <file…>');
    process.exit(1);
  }
  const elsewhere = remove && files.find((file) => !isInside(projectRoot, file));
  if (elsewhere) {
    console.error(`${elsewhere} is outside the repository; originals are never changed. Work on a copy in the repository.`);
    process.exit(1);
  }
  for (const file of files) {
    if (!await hasLocation(file)) continue;
    if (remove) writeFileSync(file, removeLocation(readFileSync(file)));
    const left = remove && await hasLocation(file);
    console.log(`${file}: ${!remove ? 'carries a location' : left ? 'could not be cleared' : 'location removed'}`);
    if (!remove || left) process.exitCode = 1;
  }
}
