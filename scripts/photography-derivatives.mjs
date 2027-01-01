// The public gallery's image derivatives: sizes, quality and the metadata-stripping check.
// Shared by prepare-photography.mjs and the CMS (rendered QuangEdit treatments), so every
// public image comes from the same code.
import { stat } from 'node:fs/promises';
import path from 'node:path';
import exifr from 'exifr';
import sharp from 'sharp';
import { adobeToSrgb } from '../src/editor/io/adobeRgb.mjs';
import { derivativeFilenames } from './photography-utils.mjs';

export const DERIVATIVE_SIZES = Object.freeze({
  gallery: Object.freeze({ dimensions: { width: 900, height: 1200 }, quality: 82 }),
  viewer: Object.freeze({ dimensions: { width: 2200, height: 1800 }, quality: 88 }),
});

/** Cameras set to Adobe RGB (file names starting with "_") say so in EXIF only: sharp would show washed-out colours. */
export async function isUntaggedAdobeRgb(file) {
  if ((await sharp(file).metadata()).icc) return false;
  const exif = await exifr.parse(file, { pick: ['InteropIndex'], interop: true }).catch(() => null);
  return exif?.InteropIndex === 'R03';
}

/** Auto-oriented, never enlarged, sRGB, mozjpeg; fails if any metadata survived. */
export async function createDerivative(sourcePath, destination, dimensions, quality) {
  let image = sharp(sourcePath).rotate().resize({ ...dimensions, fit: 'inside', withoutEnlargement: true });
  if (await isUntaggedAdobeRgb(sourcePath)) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    adobeToSrgb(data);
    image = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
  }
  await image.jpeg({ quality, mozjpeg: true }).toFile(destination);
  const metadata = await sharp(destination).metadata();
  if (metadata.exif || metadata.xmp || metadata.iptc) throw new Error(`Metadata was not stripped from ${destination.split(/[\/]/).pop()}`);
  return { width: metadata.width, height: metadata.height, bytes: (await stat(destination)).size };
}

/**
 * Both public derivatives of a photograph and its manifest entry.
 * :param metadata: the public EXIF subset (photography-exif.mjs)
 * :returns: { entry, gallery, viewer } with each file's { width, height, bytes }
 */
export async function createDerivatives({ id, sourceFilename }, sourcePath, directory, metadata) {
  const names = derivativeFilenames(id);
  const make = ({ dimensions, quality }, name) => createDerivative(sourcePath, path.join(directory, name), dimensions, quality);
  const gallery = await make(DERIVATIVE_SIZES.gallery, names.galleryFilename);
  const viewer = await make(DERIVATIVE_SIZES.viewer, names.viewerFilename);
  return {
    entry: {
      id, sourceFilename, ...names,
      galleryWidth: gallery.width, galleryHeight: gallery.height, viewerWidth: viewer.width, viewerHeight: viewer.height,
      ...metadata,
    },
    gallery,
    viewer,
  };
}
