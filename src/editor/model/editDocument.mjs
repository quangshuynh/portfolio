// Portable edit document: adjustment values and export settings, plus enough about
// each source to match it again on reimport. It never contains pixels or LUT data:
// a LUT is referenced by name and SHA-256 and must be imported again (the editor
// shows it as missing until then). Parsing is strict JSON with schema checks;
// nothing in a document is ever executed.

import { compactAdjustments, normalizeAdjustments } from './adjustments.mjs';
import { FORMATS } from '../io/imageHeader.mjs';
import { DEFAULT_EXPORT_SUFFIX, safeSuffix } from '../io/files.mjs';
import { RAW_FORMATS } from '../raw/rawFormat.mjs';
import { describeHdrSource, parseHdrSource } from '../hdr/hdrSource.mjs';

export const DOCUMENT_TYPE = 'quanghuynh.photo-editor.edits';
// Version 2 added curves, HSL and LUT references; version 3 RAW sources and their white
// balance (`raw`); version 4 merged HDR sources (`format: 'hdr'` with `hdr`: mode,
// the three inputs by role, merge settings) and the HDR tone controls; version 5 the
// Detail controls; version 6 geometry (`geometry`, see pipeline/geometry.mjs); version 7 the
// creative controls and text overlays (`overlays`, see model/overlays.mjs); version 8 the digital
// creative controls (pipeline/digital.mjs) and the Filter Library record (`filter`); version 9
// the layer stack (`layers`, see model/layers.mjs), which replaces `overlays`: older files' text
// objects become text layers in the same order with the same ids. Older versions read
// unchanged (Detail, geometry, creative neutral, no layers, no filter); older editors reject
// newer files instead of silently dropping settings. Image layers name their source file
// (SHA-256, name, size, format, dimensions), never its pixels. Version 10 added masks
// (model/masks.mjs): `local` adjustments and a layer's optional `mask`, as geometry and stroke
// paths, never bitmaps; version 9 files read with no masks. Version 11 added the watermark
// (`watermark`, watermark/watermark.mjs: settings of the fixed HUYNH Photography mark, never text
// or images); older files read without one. Version 12 added retouch (`retouch`,
// model/retouch.mjs: clone and heal strokes as normalised paths, radii and source offsets, never
// pixels); older files read without any. Version 13 added the Remove type (content-aware fill
// of a brushed area, with an optional source area); version 12 files read unchanged. Version 14
// added the RAW rendering profile (`raw.profile`, raw/rawProfiles.mjs); RAW photos in older files
// read without one and keep the legacy rendering. Version 15 added the Camera Natural version
// (`raw.profileVersion`: 2 for new imports, absent = 1), an accepted Auto Exposure correction
// (`raw.autoExposure`, EV) and a RAW image layer's profile (`rawProfile`, model/layers.mjs);
// version 14 files read with Camera Natural version 1, no Auto Exposure and legacy RAW layers.
// Version 16 added selection mask components (Select Sky, Subject, Background, Object;
// model/masks.mjs): the approved coverage grid of one photo, compressed, never the photo's pixels;
// version 15 files read unchanged. Version 17 added layer groups (`type: 'group'`, a layer's
// `parent`), clipping (`clip`) and selection components in canvas-space layer masks
// (model/layers.mjs, model/layerTree.mjs); version 16 files read unchanged (no groups, no clips)
// and render exactly as before. Version 16 editors refuse version 17 files rather than flatten them.
// Version 18 added selection components in image layer masks (a selection of the layer's own
// source) and Detail settings on adjustment layers; version 17 files read unchanged and render
// as before, and version 17 editors refuse version 18 files rather than drop those parts.
// Version 19 added edge refinement of selections (`refine` on a selection component: algorithm
// version and edge radius; the grid is unchanged, the refined edge is recomputed from the image);
// version 18 files read unchanged and render exactly as before (no selection is refined), and
// version 18 editors refuse version 19 files rather than show unrefined edges.
// Version 20 added Recover Detail strokes on selections (`recover`: algorithm version and the
// strokes, in the mask's space, like brush strokes); version 19 files read and render unchanged,
// and version 19 editors refuse version 20 files rather than drop recovered parts.
// Version 21 added Camera Natural version 3 (`raw.profileVersion` and a RAW layer's `rawProfile`:
// 3 for new imports) and reading a camera's Adobe RGB JPEG as such (`adobeRgb`, also on an image
// layer's source; io/adobeRgb.mjs); version 20 files keep the version they hold, read such JPEGs as
// sRGB and render unchanged, and version 20 editors refuse version 21 files rather than show
// version 3 as version 1.
export const DOCUMENT_VERSION = 21;
// The default suffix before Interval 5; saved settings that still have it get the new one.
const LEGACY_DEFAULT_SUFFIX = '-edited';
// Room for 500 photos with every control and curve point set (about 1.2 MB).
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export const DEFAULT_EXPORT_SETTINGS = Object.freeze({
  format: 'jpeg',
  quality: 0.92,
  resize: Object.freeze({ mode: 'original', longEdge: 3840, maxWidth: 3840, maxHeight: 3840 }),
  suffix: DEFAULT_EXPORT_SUFFIX,
  // Off leaves every photo's watermark out of this export without changing its settings.
  includeWatermark: true,
});

/** Source formats a document may describe: the export formats, RAW, and merged HDR. */
const isSourceFormat = (format) => Object.hasOwn(FORMATS, format) || Object.hasOwn(RAW_FORMATS, format) || format === 'hdr';

export class EditDocumentError extends Error {}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveInteger = (value) => (Number.isInteger(value) && value > 0 && value <= 1_000_000 ? value : null);

export function normalizeExportSettings(input = {}) {
  const source = isObject(input) ? input : {};
  const resize = isObject(source.resize) ? source.resize : {};
  const quality = Number(source.quality);
  return {
    format: Object.hasOwn(FORMATS, source.format) ? source.format : DEFAULT_EXPORT_SETTINGS.format,
    quality: Number.isFinite(quality) ? Math.min(1, Math.max(0.5, Math.round(quality * 100) / 100)) : DEFAULT_EXPORT_SETTINGS.quality,
    resize: {
      mode: ['original', 'long-edge', 'fit'].includes(resize.mode) ? resize.mode : 'original',
      longEdge: positiveInteger(resize.longEdge) ?? DEFAULT_EXPORT_SETTINGS.resize.longEdge,
      maxWidth: positiveInteger(resize.maxWidth) ?? DEFAULT_EXPORT_SETTINGS.resize.maxWidth,
      maxHeight: positiveInteger(resize.maxHeight) ?? DEFAULT_EXPORT_SETTINGS.resize.maxHeight,
    },
    suffix: typeof source.suffix === 'string' && source.suffix !== LEGACY_DEFAULT_SUFFIX ? safeSuffix(source.suffix) : DEFAULT_EXPORT_SETTINGS.suffix,
    includeWatermark: source.includeWatermark !== false,
  };
}

/** Identity used to match a saved entry to a reimported file. */
export const sourceKey = ({ sha256, name, size }) => (sha256 ? `sha256:${sha256}` : `file:${name}:${size}`);

/**
 * :param photos: editor photos ({ name, size, lastModified, sha256, format, width, height, orientation, adjustments })
 * :returns: the document as a plain object
 */
export function createEditDocument(photos, exportSettings, now = new Date()) {
  return {
    type: DOCUMENT_TYPE,
    version: DOCUMENT_VERSION,
    savedAt: now.toISOString(),
    exportSettings: normalizeExportSettings(exportSettings),
    photos: photos.map((photo) => ({
      source: {
        name: photo.name,
        size: photo.size,
        lastModified: photo.lastModified,
        sha256: photo.sha256 ?? null,
        format: photo.format,
        width: photo.width,
        height: photo.height,
        orientation: photo.orientation ?? 1,
        ...(photo.hdr ? { hdr: describeHdrSource(photo.hdr) } : {}),
      },
      adjustments: compactAdjustments(photo.adjustments),
    })),
  };
}

// Indented JSON, with each curve point [x, y] kept on one line.
export const serializeEditDocument = (document) => `${JSON.stringify(document, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]')}\n`;

function parseSource(source, index) {
  if (!isObject(source)) throw new EditDocumentError(`Photo ${index + 1} has no source description.`);
  const name = typeof source.name === 'string' ? source.name.slice(0, 255) : '';
  const size = Number.isSafeInteger(source.size) && source.size >= 0 ? source.size : null;
  const sha256 = typeof source.sha256 === 'string' && /^[0-9a-f]{64}$/.test(source.sha256) ? source.sha256 : null;
  if (!sha256 && (!name || size === null)) throw new EditDocumentError(`Photo ${index + 1} cannot be matched to a file (no hash, name or size).`);
  const hdr = source.format === 'hdr' ? parseHdrSource(source.hdr) : null;
  if (source.format === 'hdr' && !hdr) throw new EditDocumentError(`Photo ${index + 1} is a merged HDR without a valid description of its three source files.`);
  return {
    ...(hdr ? { hdr } : {}),
    name,
    size,
    sha256,
    lastModified: Number.isSafeInteger(source.lastModified) ? source.lastModified : null,
    format: isSourceFormat(source.format) ? source.format : null,
    width: positiveInteger(source.width),
    height: positiveInteger(source.height),
  };
}

/** Settings from untrusted JSON: finite numbers, curves, a LUT reference, geometry, layers (or pre-v9 text overlays), local adjustments, watermark and retouch, all validated. */
export function parseAdjustments(input) {
  const values = isObject(input) ? input : {};
  const numeric = Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === 'number' && Number.isFinite(value)));
  return normalizeAdjustments({ ...numeric, curves: values.curves, lut: values.lut, raw: values.raw, geometry: values.geometry, layers: values.layers, overlays: values.overlays, local: values.local, filter: values.filter, watermark: values.watermark, retouch: values.retouch, adobeRgb: values.adobeRgb });
}

/** Reads an edit file, refusing an oversized one before any of it is read into memory. */
export async function readEditDocumentFile(file) {
  if (file.size > MAX_DOCUMENT_BYTES) throw new EditDocumentError('The edit file is larger than 4 MB.');
  return parseEditDocument(await file.text());
}

/**
 * Parses and validates a saved document. Unknown fields are ignored; out-of-range
 * adjustment values are clamped. Throws EditDocumentError with a readable message.
 */
export function parseEditDocument(text) {
  if (typeof text !== 'string') throw new EditDocumentError('The edit file could not be read.');
  if (text.length > MAX_DOCUMENT_BYTES) throw new EditDocumentError('The edit file is larger than 4 MB.');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new EditDocumentError('The edit file is not valid JSON.');
  }
  if (!isObject(data) || data.type !== DOCUMENT_TYPE) throw new EditDocumentError('This is not a photo editor edit file.');
  if (!Number.isInteger(data.version) || data.version < 1) throw new EditDocumentError('The edit file has no valid version.');
  if (data.version > DOCUMENT_VERSION) throw new EditDocumentError(`The edit file is version ${data.version}; this editor reads versions 1 to ${DOCUMENT_VERSION}.`);
  if (!Array.isArray(data.photos)) throw new EditDocumentError('The edit file lists no photos.');
  if (data.photos.length > 500) throw new EditDocumentError('The edit file lists more than 500 photos.');
  return {
    version: data.version,
    exportSettings: normalizeExportSettings(data.exportSettings),
    photos: data.photos.map((entry, index) => {
      if (!isObject(entry)) throw new EditDocumentError(`Photo ${index + 1} is not an object.`);
      return { source: parseSource(entry.source, index), adjustments: parseAdjustments(entry.adjustments) };
    }),
  };
}
