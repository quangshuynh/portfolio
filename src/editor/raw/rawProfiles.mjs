// RAW rendering profiles: how a RAW photo's linear development becomes a display image
// before any edit. Pure math, shared by spec.mjs (both renderers mirror it) and the UI.
//
//   legacy          Interval 5–21 rendering: linear sensor values straight to sRGB. Saved
//                   edits without a profile keep it, so they look exactly as they did.
//   linear          The same neutral rendering, plus the DNG BaselineExposure the file
//                   records (0 for other formats). No tone curve.
//   camera-natural  Default for new imports: BaselineExposure, a fixed rendering baseline,
//                   then a tone curve on luminance with a gentle toe and a highlight
//                   shoulder that maps the sensor white to display white. Version 1 (Interval
//                   22) is just that. Version 2 (Interval 22.1) adds a measured calibration for
//                   the few camera models with enough evidence. Version 3 (new imports) also
//                   renders night photographs and strong reds and oranges the way cameras do
//                   (CAMERA_LOOK). Saved edits keep their version, so they look unchanged.
//
// The Camera Natural constants were fitted (docs/photography-editor.md, RAW rendering
// profiles) to the tone response of 19 camera models: camera JPEGs from a Nikon D3100 and
// embedded previews from the rest. It is one curve for every camera, never per model;
// cameras differ from it by about ±0.8 EV, which the Exposure slider covers. The toe
// contrast is kept below the fitted 1.37 so shadows are not crushed.

export const RAW_PROFILES = Object.freeze([
  Object.freeze({ id: 'camera-natural', label: 'Camera Natural' }),
  Object.freeze({ id: 'linear', label: 'Linear / Neutral' }),
  Object.freeze({ id: 'legacy', label: 'Legacy (before profiles)' }),
]);
export const RAW_PROFILE_IDS = Object.freeze(RAW_PROFILES.map(({ id }) => id));
/** Saved edits without a profile. */
export const LEGACY_RAW_PROFILE = 'legacy';
/** New RAW imports. */
export const DEFAULT_RAW_PROFILE = 'camera-natural';

/** Camera Natural version of new imports; edits saved without a version have version 1. */
export const NATURAL_VERSION = 3;
const NATURAL_VERSIONS = Object.freeze([1, 2, NATURAL_VERSION]);

/**
 * Camera Natural calibration (from version 2): exposure offsets for camera models whose rendering was
 * measured on enough genuine photographs to separate the camera from the scene (the offset that
 * best aligns this curve with the camera's tone response; median and median absolute deviation).
 * Nikon D3100: 62 NEF+JPEG pairs, −0.30 EV (MAD 0.10). Sony ILCE-7M3: 27 ARW embedded previews,
 * +0.25 EV (MAD 0.30). Models with one sample (Interval 21) are not calibrated: Auto Exposure
 * covers them per photo.
 */
export const CAMERA_CALIBRATION = Object.freeze([
  Object.freeze({ make: /^nikon/i, model: /^(nikon )?d3100$/i, ev: -0.3 }),
  Object.freeze({ make: /^sony/i, model: /^ilce-7m3$/i, ev: 0.25 }),
]);

/** Calibration offset in stops for a photo's camera (0 when the model is not calibrated). */
export function cameraCalibrationEv(raw) {
  const make = String(raw?.make ?? '').trim();
  const model = String(raw?.model ?? '').trim();
  return CAMERA_CALIBRATION.find((entry) => entry.make.test(make) && entry.model.test(model))?.ev ?? 0;
}

export const NATURAL_CURVE = Object.freeze({
  baselineEv: 1.35,
  // Toe: luminance is raised to this power about the pivot (18% grey) before the shoulder.
  contrast: 1.25,
  pivot: 0.18,
  // Shoulder: an extended Reinhard curve on luminance / shoulder, pinned at the white.
  shoulder: 1.1,
});

/**
 * Camera Natural version 3, measured on 2,434 RAW+JPEG pairs (Sony A7 III and A6400, Nikon
 * D3100; docs/photography-editor.md). Cameras put a steeper curve on each colour channel, where
 * versions 1 and 2 put a soft one on luminance: the camera's shadows are deeper, strong colours
 * keep their strength, and bright ones clip to a strong colour instead of fading to pink.
 * Night scenes are rendered that way, with greys on luminance so that a slight cast stays slight;
 * daylight keeps version 2 except for reds and oranges far more saturated than skin, wood or
 * foliage. Each pair is a smooth ramp, [none, full] or [full, none].
 */
export const CAMERA_LOOK = Object.freeze({
  curve: Object.freeze({ contrast: 1.6, pivot: NATURAL_CURVE.pivot, shoulder: NATURAL_CURVE.shoulder }),
  // EV100 of the recorded exposure: a night scene up to the first, daylight from the second.
  night: Object.freeze([8, 10]),
  // Saturation from which a night scene's colours get the curve on each channel.
  colour: Object.freeze([0.2, 0.5]),
  // Strong reds and oranges: saturation, hue (-1 magenta, 0 red, 1 yellow) and red level.
  saturation: Object.freeze([0.85, 0.97]),
  hueFrom: Object.freeze([-0.55, -0.25]),
  hueTo: Object.freeze([0.35, 0.55]),
  level: Object.freeze([0.02, 0.08]),
  // Blue mixed into green where blue is lower: the one daylight colour matrix per camera leaves
  // orange lamps too yellow, the more so the warmer the light (per mired from daylight).
  greenMix: Object.freeze({ day: 0.1, warmest: 0.24, dayKelvin: 5500, perMired: 0.0015 }),
});

/** 0 up to `from`, 1 from `to`, smooth between, as GLSL smoothstep. */
function smoothstep([from, to], value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** EV100 of the recorded exposure, or null when shutter, aperture or ISO is missing. */
export function exposureValue100(raw) {
  const { shutter, aperture, iso } = raw ?? {};
  if (!(shutter > 0 && aperture > 0 && iso > 0)) return null;
  return Math.log2((aperture * aperture) / shutter) - Math.log2(iso / 100);
}

/** How far a photo counts as a night scene, 0 to 1; 0 when its exposure is unknown. */
export function nightDepth(raw) {
  const ev100 = exposureValue100(raw);
  return ev100 === null ? 0 : 1 - smoothstep(CAMERA_LOOK.night, ev100);
}

/** Share of blue mixed into green under light of a colour temperature. */
export function greenMix(kelvin) {
  const { day, warmest, dayKelvin, perMired } = CAMERA_LOOK.greenMix;
  return Math.min(warmest, Math.max(day, day + (1e6 / kelvin - 1e6 / dayKelvin) * perMired));
}

/**
 * Share of a linear colour that gets the camera's curve on each channel, given the photo's
 * nightDepth(): every colour at night, only strong reds and oranges by day, never greys.
 */
export function cameraShare(r, g, b, night) {
  const high = Math.max(r, g, b);
  if (high <= 0) return 0;
  const low = Math.min(r, g, b);
  const saturation = 1 - Math.max(0, low) / high;
  const share = night > 0 ? night * smoothstep(CAMERA_LOOK.colour, saturation) : 0;
  if (night >= 1 || r < high || r <= CAMERA_LOOK.level[0] || saturation <= CAMERA_LOOK.saturation[0]) return share;
  const hue = (g - b) / (r - low);
  return share + (1 - night) * smoothstep(CAMERA_LOOK.saturation, saturation) * smoothstep(CAMERA_LOOK.hueFrom, hue)
    * (1 - smoothstep(CAMERA_LOOK.hueTo, hue)) * smoothstep(CAMERA_LOOK.level, r);
}

/**
 * Menu choices: a profile and, for Camera Natural, its version. Superseded choices (Legacy and
 * the earlier Camera Natural versions) are listed only for edits that already use them.
 */
export const RAW_PROFILE_CHOICES = Object.freeze([
  Object.freeze({ value: 'camera-natural', profile: 'camera-natural', version: NATURAL_VERSION, label: 'Camera Natural' }),
  Object.freeze({ value: 'linear', profile: 'linear', version: 1, label: 'Linear / Neutral' }),
  Object.freeze({ value: 'camera-natural@2', profile: 'camera-natural', version: 2, label: 'Camera Natural (Interval 22.1)', superseded: true }),
  Object.freeze({ value: 'camera-natural@1', profile: 'camera-natural', version: 1, label: 'Camera Natural (Interval 22)', superseded: true }),
  Object.freeze({ value: 'legacy', profile: 'legacy', version: 1, label: 'Legacy (before profiles)', superseded: true }),
]);

/** Version of a profile: the saved one for Camera Natural when it exists; everything else 1. */
export const profileVersionOf = (profile, version) => (profile === 'camera-natural' && NATURAL_VERSIONS.includes(version) ? version : 1);

/** The menu choice of a profile and version. */
export const profileChoiceOf = (profile, version) => RAW_PROFILE_CHOICES.find((choice) => choice.profile === profile && choice.version === profileVersionOf(profile, version)) ?? RAW_PROFILE_CHOICES.at(-1);

/** DNG BaselineExposure in stops, when the file records a plausible one. */
export const dngBaselineEv = (raw) => (Number.isFinite(raw?.baselineExposure) && Math.abs(raw.baselineExposure) <= 4 ? raw.baselineExposure : 0);

/**
 * Renderer parameters for a profile.
 * :param profile: one of RAW_PROFILE_IDS
 * :param raw: the photo's decoder info (BaselineExposure, make and model, recorded exposure)
 * :param version: Camera Natural version (1 to NATURAL_VERSION)
 * :returns: { id, exposureEv: added to the exposure gain (never the slider), curve: null or
 *   { contrast, pivot, shoulder } }, from version 3 with camera: { curve, night }
 */
export function rawProfileParams(profile, raw, version = 1) {
  if (profile === 'camera-natural') {
    const { baselineEv, contrast, pivot, shoulder } = NATURAL_CURVE;
    const calibration = version >= 2 ? cameraCalibrationEv(raw) : 0;
    const params = { id: profile, exposureEv: baselineEv + dngBaselineEv(raw) + calibration, curve: { contrast, pivot, shoulder } };
    return version >= 3 ? { ...params, camera: { curve: CAMERA_LOOK.curve, night: nightDepth(raw) } } : params;
  }
  if (profile === 'linear') return { id: profile, exposureEv: dngBaselineEv(raw), curve: null };
  return { id: LEGACY_RAW_PROFILE, exposureEv: 0, curve: null };
}

/**
 * Camera Natural tone of linear luminance `y` (after exposure), where `white` is the sensor
 * white's luminance at this exposure, never below the profile's own (positive Exposure
 * moves the white up and the shoulder with it, so highlights still reach white smoothly).
 * Monotonic, maps 0 to 0 and `white` to 1.
 */
export function naturalTone(y, curve, white) {
  const { contrast, pivot, shoulder } = curve;
  const q = (pivot * (y / pivot) ** contrast) / shoulder;
  const w = (pivot * (white / pivot) ** contrast) / shoulder;
  return (q * (1 + q / (w * w))) / (1 + q);
}

/**
 * Camera Natural's tone for greys: from version 3 (`camera` of rawProfileParams()) the camera's
 * steeper curve takes over with the night depth. Auto Exposure judges a photo by it.
 */
export function neutralTone(y, curve, camera, white) {
  const soft = naturalTone(y, curve, white);
  return camera?.night > 0 ? soft + camera.night * (naturalTone(y, camera.curve, white) - soft) : soft;
}
