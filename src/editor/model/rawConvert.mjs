// RAW to JPG conversion (ui/RawConvertDialog.jsx): which photos it takes and the Auto
// Exposure it applies first. The conversion itself is the batch export (EditorApp
// startBatchExport) from the sensor data, at the JPEG quality and size chosen.
import { suggestExposure } from '../raw/rawAutoExposure.mjs';
import { rawProfileParams } from '../raw/rawProfiles.mjs';

/** JPEG output of a conversion, whatever format ordinary exports use. */
export const CONVERT_FORMAT = 'jpeg';

/** A single RAW file (not a merged HDR or a JPEG/PNG/WebP photo). */
export function isConvertible(photo) {
  return Boolean(photo?.raw) && !photo.hdr && photo.format !== 'hdr' && !(photo.raw.hdrWhite > 1);
}

/**
 * Auto Exposure for photos about to be converted: the RAW panel's own suggestion (it matches
 * the camera's rendering when the file has a preview), for photos that have none applied.
 * A correction already applied is never changed.
 * :param photos: ready workspace photos
 * :returns: { changes: [{ id, ev, after }], skipped: [{ id, reason }] }
 */
export function autoExposurePlan(photos) {
  const changes = [];
  const skipped = [];
  for (const photo of photos) {
    const values = photo.history?.present;
    const settings = values?.raw;
    if (!isConvertible(photo) || !settings || settings.autoExposure !== null) continue;
    if (!photo.exposureSamples) {
      skipped.push({ id: photo.id, reason: 'No exposure samples were read at import.' });
      continue;
    }
    const { exposureEv, curve, camera } = rawProfileParams(settings.profile, photo.raw, settings.profileVersion);
    const suggestion = suggestExposure(photo.exposureSamples, { baseEv: exposureEv, curve, camera, raw: photo.raw });
    if (suggestion.ev === null) {
      skipped.push({ id: photo.id, reason: suggestion.reason });
      continue;
    }
    if (suggestion.ev === 0) continue;
    changes.push({ id: photo.id, ev: suggestion.ev, after: { ...values, raw: { ...settings, autoExposure: suggestion.ev } } });
  }
  return { changes, skipped };
}

/** Export settings of a conversion: the shared settings with JPEG output. */
export function convertSettings(settings) {
  return settings.format === CONVERT_FORMAT ? settings : { ...settings, format: CONVERT_FORMAT };
}
