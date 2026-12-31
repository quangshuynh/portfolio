// The public EXIF subset, read from an original (JPEG, PNG or RAW) by exifr. Shared by
// prepare-photography.mjs and publish-photography.mjs, so every manifest entry is made alike.
import path from 'node:path';
import exifr from 'exifr';
import { normalizeCamera, parseExifTimestamp } from './photography-utils.mjs';

function finiteNumber(value, precision = 6) {
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(precision)) : null;
}

// EXIF LightSource names, used when white balance was set manually rather than Auto.
const LIGHT_SOURCES = {
  1: 'Daylight', 2: 'Fluorescent', 3: 'Tungsten', 4: 'Flash', 9: 'Fine Weather', 10: 'Cloudy', 11: 'Shade',
  12: 'Daylight Fluorescent', 13: 'Day White Fluorescent', 14: 'Cool White Fluorescent', 15: 'White Fluorescent',
};

function whiteBalanceName(whiteBalance, lightSource) {
  if (whiteBalance === 0) return 'Auto';
  if (whiteBalance === 1) return LIGHT_SOURCES[lightSource] ?? 'Manual';
  return null;
}

/** The text of photographs.generated.json; refuses anything that looks like a place. */
export function manifestText(entries) {
  const text = `${JSON.stringify(entries, null, 2)}\n`;
  if (/latitude|longitude|coordinates/i.test(text)) throw new Error('Coordinate-like fields cannot be written to public metadata.');
  return text;
}

/** The public EXIF subset of a photograph: camera and exposure, never serial numbers or places. */
export function normalizeExif(exif, captureTimeZone) {
  const capturedAt = parseExifTimestamp(
    exif?.DateTimeOriginal ?? exif?.CreateDate,
    exif?.OffsetTimeOriginal ?? exif?.OffsetTime,
    captureTimeZone,
  );
  const values = {
    capturedAt,
    camera: normalizeCamera(exif?.Make, exif?.Model),
    lens: exif?.LensModel ? String(exif.LensModel).trim() : null,
    focalLength: finiteNumber(exif?.FocalLength, 3),
    focalLength35mm: finiteNumber(exif?.FocalLengthIn35mmFormat, 1),
    aperture: finiteNumber(exif?.FNumber, 2),
    shutterSpeed: finiteNumber(exif?.ExposureTime, 8),
    iso: finiteNumber(exif?.ISO, 0),
    exposureCompensation: finiteNumber(exif?.ExposureCompensation, 8),
    flash: Number.isInteger(exif?.Flash) ? (exif.Flash & 1 ? 'On' : 'Off') : null,
    whiteBalance: whiteBalanceName(exif?.WhiteBalance, exif?.LightSource),
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null && value !== ''));
}

export async function extractExif(sourcePath) {
  try {
    return await exifr.parse(sourcePath, {
      pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'OffsetTime', 'Make', 'Model', 'LensModel', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO', 'Orientation',
        'FocalLengthIn35mmFormat', 'ExposureCompensation', 'Flash', 'WhiteBalance', 'LightSource'],
      reviveValues: false,
      translateValues: false,
    }) ?? {};
  } catch (error) {
    throw new Error(`EXIF parsing failed for ${path.basename(sourcePath)}: ${error.message}`);
  }
}

export async function hasGps(sourcePath) {
  try {
    const gps = await exifr.gps(sourcePath);
    return Number.isFinite(gps?.latitude) && Number.isFinite(gps?.longitude);
  } catch (error) {
    throw new Error(`GPS parsing failed for ${path.basename(sourcePath)}: ${error.message}`);
  }
}
