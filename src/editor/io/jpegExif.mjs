// Camera EXIF for JPEGs developed from RAW files. The RAW decoder keeps camera, lens,
// exposure and capture time (raw/rawDecoder.mjs summarizeMetadata) and never GPS, serial
// numbers or maker notes, so neither does this. The pixels are already upright (LibRaw
// applies the camera orientation and edits bake geometry in), so Orientation is always 1.

const TYPES = { ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, UNDEFINED: 7 };
const SIZES = { [TYPES.ASCII]: 1, [TYPES.SHORT]: 2, [TYPES.LONG]: 4, [TYPES.RATIONAL]: 8, [TYPES.UNDEFINED]: 1 };
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"
const MAX_SEGMENT = 0xffff - 2;

const pad = (value) => String(value).padStart(2, '0');

/**
 * EXIF date ("YYYY:MM:DD HH:MM:SS") of the camera clock. LibRaw turns the camera's own date
 * string into seconds with the platform's local time, so local getters give it back unchanged.
 * :param milliseconds: raw.captured
 * :returns: string, or null without a usable time
 */
export function exifDate(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** [numerator, denominator] with whole numbers; exposure times under a second as 1/n when exact enough. */
export function toRational(value, { reciprocal = false } = {}) {
  if (!Number.isFinite(value) || value <= 0) return null;
  if (reciprocal && value < 1) {
    const denominator = Math.round(1 / value);
    if (Math.abs(1 / denominator - value) / value < 0.01) return [1, denominator];
  }
  const scale = value < 1 ? 1_000_000 : 1000;
  let numerator = Math.round(value * scale);
  let denominator = scale;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const divisor = gcd(numerator, denominator);
  numerator /= divisor;
  denominator /= divisor;
  return numerator > 0xffffffff ? null : [numerator, denominator];
}

const ascii = (value, max = 96) => {
  const text = String(value ?? '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, max);
  return text ? text : null;
};

/** The entries of IFD0 and the Exif IFD for one export. */
export function exifEntries(raw, { width, height, software = 'QuangEdit' } = {}) {
  const make = ascii(raw?.make, 64);
  const model = ascii(raw?.model, 64);
  const lens = ascii(raw?.lens);
  const date = exifDate(raw?.captured);
  const exposure = toRational(raw?.shutter, { reciprocal: true });
  const aperture = toRational(raw?.aperture);
  const focal = toRational(raw?.focalLength);
  const iso = Number.isFinite(raw?.iso) && raw.iso > 0 ? Math.min(65535, Math.round(raw.iso)) : null;
  const ifd0 = [
    make && { tag: 0x010f, type: TYPES.ASCII, value: make },
    model && { tag: 0x0110, type: TYPES.ASCII, value: model },
    { tag: 0x0112, type: TYPES.SHORT, value: [1] },
    { tag: 0x0131, type: TYPES.ASCII, value: software },
  ].filter(Boolean);
  const exif = [
    exposure && { tag: 0x829a, type: TYPES.RATIONAL, value: [exposure] },
    aperture && { tag: 0x829d, type: TYPES.RATIONAL, value: [aperture] },
    iso && { tag: 0x8827, type: TYPES.SHORT, value: [iso] },
    { tag: 0x9000, type: TYPES.UNDEFINED, value: [0x30, 0x32, 0x33, 0x32] }, // "0232"
    date && { tag: 0x9003, type: TYPES.ASCII, value: date },
    date && { tag: 0x9004, type: TYPES.ASCII, value: date },
    focal && { tag: 0x920a, type: TYPES.RATIONAL, value: [focal] },
    { tag: 0xa001, type: TYPES.SHORT, value: [1] }, // sRGB
    Number.isInteger(width) && width > 0 && { tag: 0xa002, type: TYPES.LONG, value: [width] },
    Number.isInteger(height) && height > 0 && { tag: 0xa003, type: TYPES.LONG, value: [height] },
    lens && { tag: 0xa434, type: TYPES.ASCII, value: lens },
  ].filter(Boolean);
  return { ifd0, exif };
}

function entryBytes(entry) {
  if (entry.type === TYPES.ASCII) {
    const bytes = Array.from(entry.value, (char) => char.charCodeAt(0));
    bytes.push(0);
    return { count: bytes.length, bytes };
  }
  return { count: entry.value.length, bytes: null };
}

// Writes one IFD at `offset` (TIFF-relative) with its out-of-line values after it.
function writeIfd(view, offset, entries, nextIfd) {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  view.setUint16(offset, sorted.length, true);
  let data = offset + 2 + sorted.length * 12 + 4;
  sorted.forEach((entry, index) => {
    const at = offset + 2 + index * 12;
    const { count, bytes } = entryBytes(entry);
    const size = SIZES[entry.type] * count;
    view.setUint16(at, entry.tag, true);
    view.setUint16(at + 2, entry.type, true);
    view.setUint32(at + 4, count, true);
    const target = size > 4 ? data : at + 8;
    if (size > 4) {
      view.setUint32(at + 8, data, true);
      data += size + (size % 2);
    }
    if (bytes) bytes.forEach((byte, i) => view.setUint8(target + i, byte));
    else if (entry.type === TYPES.SHORT) entry.value.forEach((value, i) => view.setUint16(target + i * 2, value, true));
    else if (entry.type === TYPES.LONG) entry.value.forEach((value, i) => view.setUint32(target + i * 4, value, true));
    else if (entry.type === TYPES.UNDEFINED) entry.value.forEach((value, i) => view.setUint8(target + i, value));
    else if (entry.type === TYPES.RATIONAL) entry.value.forEach(([num, den], i) => { view.setUint32(target + i * 8, num, true); view.setUint32(target + i * 8 + 4, den, true); });
  });
  view.setUint32(offset + 2 + sorted.length * 12, nextIfd, true);
  return data;
}

function ifdLength(entries) {
  return entries.reduce((total, entry) => {
    const size = SIZES[entry.type] * entryBytes(entry).count;
    return total + 12 + (size > 4 ? size + (size % 2) : 0);
  }, 2 + 4);
}

/**
 * A little-endian TIFF structure (IFD0 pointing to an Exif IFD).
 * :returns: Uint8Array
 */
export function buildExifTiff(raw, options) {
  const { ifd0, exif } = exifEntries(raw, options);
  const pointer = { tag: 0x8769, type: TYPES.LONG, value: [0] };
  const first = [...ifd0, pointer];
  const ifd0Offset = 8;
  const exifOffset = ifd0Offset + ifdLength(first);
  pointer.value = [exifOffset];
  const total = exifOffset + ifdLength(exif);
  const buffer = new ArrayBuffer(total);
  const view = new DataView(buffer);
  view.setUint16(0, 0x4949, false); // "II"
  view.setUint16(2, 42, true);
  view.setUint32(4, ifd0Offset, true);
  writeIfd(view, ifd0Offset, first, 0);
  writeIfd(view, exifOffset, exif, 0);
  return new Uint8Array(buffer);
}

/**
 * Inserts an APP1 Exif segment into a baseline JPEG: after SOI and any APP0 (JFIF), replacing
 * an existing Exif APP1. Anything that is not a JPEG is returned unchanged.
 * :param jpeg: Uint8Array of the encoded file
 * :param tiff: Uint8Array from buildExifTiff
 * :returns: Uint8Array
 */
export function insertExif(jpeg, tiff) {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const length = EXIF_HEADER.length + tiff.length + 2;
  if (length > MAX_SEGMENT) return jpeg;
  let at = 2;
  const keep = [];
  // Walk the leading segments: keep APP0 (JFIF), drop an older Exif APP1, stop at anything else.
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff && (jpeg[at + 1] === 0xe0 || jpeg[at + 1] === 0xe1)) {
    const end = at + 2 + ((jpeg[at + 2] << 8) | jpeg[at + 3]);
    if (end > jpeg.length) return jpeg;
    const isExif = jpeg[at + 1] === 0xe1 && EXIF_HEADER.every((byte, i) => jpeg[at + 4 + i] === byte);
    if (jpeg[at + 1] === 0xe0) keep.push([at, end]);
    else if (!isExif) break; // another APP1 (XMP) stays where it is
    at = end;
  }
  const head = keep.reduce((total, [start, end]) => total + end - start, 0);
  const segment = new Uint8Array(4 + EXIF_HEADER.length + tiff.length);
  segment.set([0xff, 0xe1, length >> 8, length & 0xff], 0);
  segment.set(EXIF_HEADER, 4);
  segment.set(tiff, 4 + EXIF_HEADER.length);
  const out = new Uint8Array(2 + head + segment.length + jpeg.length - at);
  out.set([0xff, 0xd8], 0);
  let write = 2;
  for (const [start, end] of keep) { out.set(jpeg.subarray(start, end), write); write += end - start; }
  out.set(segment, write);
  out.set(jpeg.subarray(at), write + segment.length);
  return out;
}

/**
 * The JPEG blob with the RAW file's camera EXIF.
 * :param blob: encoded JPEG
 * :param raw: photo.raw (summarizeMetadata)
 * :param size: { width, height } of the export
 * :returns: Promise<Blob>
 */
export async function withRawExif(blob, raw, size) {
  if (!blob || blob.type !== 'image/jpeg' || !raw) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const out = insertExif(bytes, buildExifTiff(raw, size));
  return out === bytes ? blob : new Blob([out], { type: 'image/jpeg' });
}
