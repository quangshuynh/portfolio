// @vitest-environment node
// RAW rendering profiles: the Camera Natural tone, profile parameters, both renderers' CPU
// path, the settings model (defaults, migration, reset, undo, save and reopen, sync,
// recipes) and that saved edits without a profile render exactly as before.

import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { CAMERA_CALIBRATION, DEFAULT_RAW_PROFILE, LEGACY_RAW_PROFILE, NATURAL_CURVE, NATURAL_VERSION, RAW_PROFILE_CHOICES, RAW_PROFILE_IDS, cameraCalibrationEv, dngBaselineEv, greenMix, naturalTone, nightDepth, profileChoiceOf, rawProfileParams } from './rawProfiles.mjs';
import { invert3 } from '../pipeline/colorMath.mjs';
import { deriveParams, developRaw, processLinear } from '../pipeline/spec.mjs';
import { encodeSrgb8, renderRawRgba8 } from '../pipeline/cpuRenderer.mjs';
import { compactAdjustments, developmentBase, groupIsNeutral, neutralAdjustments, neutralGroup, normalizeAdjustments } from '../model/adjustments.mjs';
import { DOCUMENT_TYPE, DOCUMENT_VERSION, createEditDocument, parseEditDocument, serializeEditDocument } from '../model/editDocument.mjs';
import { editorReducer, importedAdjustments, initialEditorState } from '../model/editorState.mjs';
import { planReset, planSync } from '../model/sync.mjs';
import { RECIPE_GROUPS, recipeFromAdjustments } from '../model/recipes.mjs';
import { compactLayers, createImageLayer, layerDevelopment, normalizeLayers } from '../model/layers.mjs';

const RAW = {
  asShot: [2.33984375, 1, 1.53515625],
  rgbCam: [1.635386, -0.421962, -0.213424, -0.131072, 1.542707, -0.411635, 0.01143, -0.419593, 1.408163],
  camXyz: [0.7374, -0.2389, -0.0551, -0.5435, 1.3162, 0.2519, -0.1006, 0.1795, 0.6552],
};
const NATURAL = { raw: { profile: 'camera-natural' } };
const LINEAR = { raw: { profile: 'linear' } };

/**
 * Decoder values (0–65535) of a neutral grey of linear luminance `y` (1 = sensor white) under
 * as-shot balance: the decoder normalises by the largest multiplier, development restores it.
 */
function greyPixel(y) {
  const value = Math.round(y * (Math.min(...RAW.asShot) / Math.max(...RAW.asShot)) * 65535);
  return [value, value, value];
}
function render(adjustments, pixels, raw = RAW) {
  return renderRawRgba8(Uint16Array.from(pixels.flat()), deriveParams(normalizeAdjustments(adjustments), { raw }));
}
const greys = (count) => Array.from({ length: count }, (_, i) => greyPixel((i + 1) / count));

describe('Camera Natural tone', () => {
  const curve = { contrast: NATURAL_CURVE.contrast, pivot: NATURAL_CURVE.pivot, shoulder: NATURAL_CURVE.shoulder };
  const white = 2 ** NATURAL_CURVE.baselineEv;

  test('maps black to black and the sensor white to display white, monotonic and smooth between', () => {
    expect(naturalTone(0, curve, white)).toBe(0);
    expect(naturalTone(white, curve, white)).toBeCloseTo(1, 12);
    let previous = 0;
    let previousSlope = Infinity;
    for (let i = 1; i <= 2000; i += 1) {
      const y = (white * i) / 2000;
      const value = naturalTone(y, curve, white);
      expect(value).toBeGreaterThan(previous);
      // Past middle grey the slope only falls: a shoulder, no kink or hard clip.
      const slope = (value - previous) * 2000 / white;
      if (y > 0.5) expect(slope).toBeLessThanOrEqual(previousSlope + 1e-9);
      previous = value;
      previousSlope = slope;
    }
  });

  test('raises midtones like a camera rendering but leaves the deepest shadows near linear', () => {
    // 2.5 stops below the sensor white, where the measured cameras rendered 0.25–0.55 luminance.
    const mid = naturalTone(2 ** -2.5 * white, curve, white);
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.45);
    // Toe contrast 1.25: 8 stops below the sensor white is not crushed to black.
    expect(naturalTone(white / 256, curve, white)).toBeGreaterThan(0.002);
  });

  test('profile parameters add the baseline and DNG BaselineExposure, never to the slider', () => {
    expect(rawProfileParams('legacy', { baselineExposure: 0.4 })).toEqual({ id: 'legacy', exposureEv: 0, curve: null });
    expect(rawProfileParams('linear', { baselineExposure: 0.4 })).toEqual({ id: 'linear', exposureEv: 0.4, curve: null });
    expect(rawProfileParams('camera-natural', { baselineExposure: -0.5 }).exposureEv).toBeCloseTo(NATURAL_CURVE.baselineEv - 0.5, 12);
    expect(rawProfileParams('camera-natural', {}).exposureEv).toBe(NATURAL_CURVE.baselineEv);
    // Missing or implausible metadata counts as none.
    expect([null, undefined, NaN, -999, 9].map((value) => dngBaselineEv({ baselineExposure: value }))).toEqual([0, 0, 0, 0, 0]);
    const params = deriveParams(normalizeAdjustments({ ...NATURAL, exposure: 0.5 }), { raw: RAW });
    expect(params.exposureGain).toBeCloseTo(2 ** (0.5 + NATURAL_CURVE.baselineEv), 12);
    expect(normalizeAdjustments({ ...NATURAL, exposure: 0.5 }).exposure).toBe(0.5);
  });
});

describe('rendering with profiles', () => {
  test('saved edits without a profile render byte for byte as before profiles existed', () => {
    // Hashes of the same renders from main at 55178ea (Interval 21), before profiles.
    const data = new Uint16Array(32 * 32 * 3);
    for (let i = 0; i < 32 * 32; i += 1) data.set([(i * 2039) % 65536, (i * 4093) % 65536, (i * 977 + 31) % 65536], i * 3);
    const cases = [{}, { exposure: 1.5 }, { exposure: -1, contrast: 30, highlights: -50, shadows: 40 }, { raw: { whiteBalance: 'daylight' }, saturation: 20 }];
    const hashes = cases.map((a) => createHash('sha256').update(renderRawRgba8(data, deriveParams(normalizeAdjustments(a), { raw: RAW }))).digest('hex').slice(0, 16));
    expect(hashes).toEqual(['48ffc412a531a6ca', 'cfc837622c6b574a', '4c9ff9d7577014a3', '9d46d7d8ad164dda']);
    expect(normalizeAdjustments(cases[1]).raw.profile).toBe(LEGACY_RAW_PROFILE);
  });

  test('Linear without BaselineExposure is the legacy rendering; with it, a pure exposure offset', () => {
    const pixels = greys(16);
    expect(render(LINEAR, pixels)).toEqual(render({}, pixels));
    const dng = { ...RAW, baselineExposure: -1 };
    expect(render(LINEAR, pixels, dng)).toEqual(render({ exposure: -1 }, pixels));
  });

  test('Camera Natural is brighter in the midtones, keeps the sensor white at 255, and greys neutral', () => {
    const pixels = greys(32);
    const legacy = render({}, pixels);
    const natural = render(NATURAL, pixels);
    const mid = 4 * 7; // about 25% of the sensor white
    expect(natural[mid + 1]).toBeGreaterThan(legacy[mid + 1] + 25);
    expect(natural.at(-3)).toBe(255);
    for (let i = 0; i < 32; i += 1) {
      const [r, g, b] = natural.subarray(i * 4, i * 4 + 3);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
      if (i) expect(g).toBeGreaterThanOrEqual(natural[(i - 1) * 4 + 1]);
    }
  });

  test('Exposure still acts: up rolls highlights into white without clipping below it, down darkens white', () => {
    const pixels = greys(64);
    const plus2 = render({ ...NATURAL, exposure: 2 }, pixels);
    const minus1 = render({ ...NATURAL, exposure: -1 }, pixels);
    const natural = render(NATURAL, pixels);
    expect(plus2.at(-3)).toBe(255);
    // Only the brightest few steps reach 255: the shoulder compresses instead of clipping.
    const clipped = Array.from({ length: 64 }, (_, i) => plus2[i * 4 + 1]).filter((g) => g === 255).length;
    expect(clipped).toBeLessThanOrEqual(3);
    expect(minus1.at(-3)).toBeLessThan(240);
    for (let i = 0; i < 64; i += 1) {
      expect(plus2[i * 4 + 1]).toBeGreaterThanOrEqual(natural[i * 4 + 1]);
      expect(minus1[i * 4 + 1]).toBeLessThanOrEqual(natural[i * 4 + 1]);
    }
  });

  test('tone sliders and curves apply after the profile', () => {
    const pixels = greys(16);
    const flat = render(NATURAL, pixels);
    const darker = render({ ...NATURAL, curves: { master: [[0, 0], [128, 90], [255, 255]] } }, pixels);
    const contrast = render({ ...NATURAL, contrast: 50 }, pixels);
    expect(darker[4 * 6 + 1]).toBeLessThan(flat[4 * 6 + 1]);
    expect(contrast).not.toEqual(flat);
    expect(darker.at(-3)).toBe(255);
  });

  test('colour hue survives the tone curve; out-of-range colours are fitted toward luminance', () => {
    const params = deriveParams(normalizeAdjustments(NATURAL), { raw: RAW });
    const out = [0, 0, 0];
    developRaw(0.08, 0.05, 0.03, params.raw, out);
    const ratio = out[0] / out[1];
    processLinear(out, params);
    expect(out[0] / out[1]).toBeCloseTo(ratio, 6);
    developRaw(0.9, 0.2, 0.1, params.raw, out);
    processLinear(out, params);
    expect(Math.max(...out)).toBeLessThanOrEqual(1);
  });

  test('the tabulated CPU tone matches the exact function within one 8-bit code', () => {
    const params = deriveParams(normalizeAdjustments({ ...NATURAL, exposure: 0.7 }), { raw: RAW });
    const pixels = Array.from({ length: 4096 }, (_, i) => [(i * 37) % 65536, (i * 16) % 65536, (i * 23) % 65536]);
    const fast = renderRawRgba8(Uint16Array.from(pixels.flat()), params);
    let worst = 0;
    pixels.forEach(([r, g, b], i) => {
      const rgb = [0, 0, 0];
      developRaw(r / 65535, g / 65535, b / 65535, params.raw, rgb);
      processLinear(rgb, params);
      rgb.forEach((value, c) => { worst = Math.max(worst, Math.abs(encodeSrgb8(value) - fast[i * 4 + c])); });
    });
    expect(worst).toBeLessThanOrEqual(1);
  });

  test('merged HDR photos keep their own tone stage whatever the profile says', () => {
    const hdr = { ...RAW, hdrWhite: 4 };
    const params = deriveParams(normalizeAdjustments(NATURAL), { raw: hdr });
    expect(params.profile).toBe(LEGACY_RAW_PROFILE);
    expect(params.profileCurve).toBeNull();
    expect(params.exposureGain).toBe(1);
  });

  test('JPEG, PNG and WebP sources ignore the profile', () => {
    const params = deriveParams(normalizeAdjustments({ ...NATURAL, exposure: 1 }));
    expect(params.profile).toBeNull();
    expect(params.exposureGain).toBe(2);
  });
});

describe('profiles in the settings model', () => {
  test('profiles normalise; settings without one are legacy', () => {
    expect(RAW_PROFILE_IDS).toEqual(['camera-natural', 'linear', 'legacy']);
    expect(normalizeAdjustments({}).raw).toEqual({ whiteBalance: 'as-shot', profile: 'legacy', profileVersion: 1, autoExposure: null });
    expect(normalizeAdjustments({ raw: { whiteBalance: 'daylight', profile: 'filmic' } }).raw).toEqual({ whiteBalance: 'daylight', profile: 'legacy', profileVersion: 1, autoExposure: null });
    expect(compactAdjustments(normalizeAdjustments({})).raw).toBeUndefined();
    // Legacy is never written: older documents keep their exact saved form (and CMS hashes).
    expect(compactAdjustments(normalizeAdjustments({ raw: { whiteBalance: 'daylight' } })).raw).toEqual({ whiteBalance: 'daylight' });
    expect(compactAdjustments(normalizeAdjustments(NATURAL)).raw).toEqual({ whiteBalance: 'as-shot', profile: 'camera-natural' });
  });

  test('new RAW imports start with Camera Natural; JPEGs and merged HDR do not', () => {
    expect(importedAdjustments({ format: 'arw', raw: RAW }).raw.profile).toBe(DEFAULT_RAW_PROFILE);
    expect(importedAdjustments({ format: 'jpeg' }).raw.profile).toBe(LEGACY_RAW_PROFILE);
    expect(importedAdjustments({ format: 'hdr', raw: { ...RAW, hdrWhite: 4 }, hdr: {} }).raw.profile).toBe(LEGACY_RAW_PROFILE);
  });

  const imported = (pendingEdits = []) => {
    let state = { ...initialEditorState(), pendingEdits };
    state = editorReducer(state, { type: 'photosAdded', photos: [{ id: 'p', name: 'DSC0001.ARW', size: 10, lastModified: 0 }] });
    return editorReducer(state, { type: 'importSucceeded', id: 'p', info: { format: 'arw', width: 6000, height: 4000, orientation: 1, sha256: 'a'.repeat(64), raw: RAW } });
  };
  const present = (state) => state.photos[0].history.present;

  test('switching profiles is one undoable step; reset keeps the profile and the slider values are untouched', () => {
    let state = imported();
    expect(present(state).raw.profile).toBe('camera-natural');
    state = editorReducer(state, { type: 'setAdjustment', key: 'exposure', value: 0.3 });
    state = editorReducer(state, { type: 'applySettings', patch: { raw: { ...present(state).raw, profile: 'linear' } } });
    expect(present(state)).toMatchObject({ exposure: 0.3, raw: { profile: 'linear' } });
    state = editorReducer(state, { type: 'undo' });
    expect(present(state)).toMatchObject({ exposure: 0.3, raw: { profile: 'camera-natural' } });
    state = editorReducer(state, { type: 'redo' });
    expect(present(state).raw.profile).toBe('linear');
    state = editorReducer(state, { type: 'resetAll' });
    expect(present(state)).toMatchObject({ exposure: 0, raw: { whiteBalance: 'as-shot', profile: 'linear' } });
    expect(groupIsNeutral(present(state), 'raw')).toBe(true);
    expect(neutralGroup('raw', present(state)).raw).toEqual({ whiteBalance: 'as-shot', profile: 'linear', profileVersion: 1, autoExposure: null });
    expect(developmentBase(present(state))).toEqual({ ...neutralAdjustments(), raw: { whiteBalance: 'as-shot', profile: 'linear', profileVersion: 1, autoExposure: null } });
  });

  test('profiles save and reopen; a version 13 file reopens with the legacy rendering', () => {
    const state = imported();
    const photo = { ...state.photos[0], adjustments: present(state) };
    const text = serializeEditDocument(createEditDocument([photo], state.exportSettings));
    expect(JSON.parse(text)).toMatchObject({ version: DOCUMENT_VERSION, photos: [{ adjustments: { raw: { profile: 'camera-natural', profileVersion: NATURAL_VERSION } } }] });
    expect(DOCUMENT_VERSION).toBeGreaterThanOrEqual(15);
    const reopened = imported(parseEditDocument(text).photos);
    expect(present(reopened).raw.profile).toBe('camera-natural');
    const v13 = JSON.stringify({ type: DOCUMENT_TYPE, version: 13, photos: [{ source: { name: 'DSC0001.ARW', size: 10, sha256: 'a'.repeat(64), format: 'arw', width: 6000, height: 4000 }, adjustments: { exposure: 0.4, raw: { whiteBalance: 'daylight' } } }] });
    const legacy = imported(parseEditDocument(v13).photos);
    expect(legacy.photos[0].restored).toBe(true);
    expect(present(legacy)).toMatchObject({ exposure: 0.4, raw: { whiteBalance: 'daylight', profile: 'legacy' } });
  });

  test('recipes leave the profile out; RAW sync copies it; batch reset keeps each photo\'s own', () => {
    const settings = normalizeAdjustments({ ...NATURAL, exposure: 0.5, contrast: 10 });
    expect(JSON.stringify(recipeFromAdjustments(settings, { groups: RECIPE_GROUPS.map(({ id }) => id) }))).not.toContain('profile');
    const target = { id: 'b', name: 'b.arw', status: 'ready', raw: RAW, history: { present: normalizeAdjustments({}) } };
    expect(planSync(settings, [target], { groups: ['light'] }).items[0].after.raw.profile).toBe('legacy');
    expect(planSync(settings, [target], { groups: ['raw'], kind: { raw: true } }).items[0].after.raw.profile).toBe('camera-natural');
    const own = { ...target, history: { present: settings } };
    expect(planReset([own]).items[0].after).toMatchObject({ exposure: 0, contrast: 0, raw: { profile: 'camera-natural' } });
  });
});

describe('Camera Natural version 2, Auto Exposure and RAW layers (document version 15)', () => {
  const D3100 = { ...RAW, make: 'Nikon', model: 'D3100' };
  const A7III = { ...RAW, make: 'Sony', model: 'ILCE-7M3' };
  const V2 = { raw: { profile: 'camera-natural', profileVersion: 2 } };

  test('version 2 adds only the measured calibration; version 1 and uncalibrated cameras are unchanged', () => {
    expect(CAMERA_CALIBRATION.map(({ ev }) => ev)).toEqual([-0.3, 0.25]);
    expect([cameraCalibrationEv(D3100), cameraCalibrationEv(A7III), cameraCalibrationEv({ make: 'Sony', model: 'ILCE-6400' }), cameraCalibrationEv({ make: 'Canon', model: 'EOS R' })]).toEqual([-0.3, 0.25, 0, 0]);
    expect(rawProfileParams('camera-natural', D3100, 2).exposureEv).toBeCloseTo(NATURAL_CURVE.baselineEv - 0.3, 12);
    expect(rawProfileParams('camera-natural', D3100, 1).exposureEv).toBe(NATURAL_CURVE.baselineEv);
    expect(rawProfileParams('linear', D3100, 2).exposureEv).toBe(0);
    const pixels = greys(16);
    // A calibration is an exposure offset of the whole profile, white included: v2 on a D3100 is v1 at −0.3 EV.
    const v2 = deriveParams(normalizeAdjustments(V2), { raw: D3100 });
    const v1 = deriveParams(normalizeAdjustments({ raw: { profile: 'camera-natural' } }), { raw: D3100 });
    expect(v2.exposureGain).toBeCloseTo(v1.exposureGain * 2 ** -0.3, 12);
    expect(v2.profileWhite).toBeCloseTo(v2.exposureGain, 12);
    expect(render(V2, pixels, RAW)).toEqual(render({ raw: { profile: 'camera-natural' } }, pixels, RAW));
  });

  test('an accepted Auto Exposure acts like Exposure but leaves the slider alone; it is an edit Reset removes', () => {
    const pixels = greys(16);
    const auto = normalizeAdjustments({ ...V2, raw: { ...V2.raw, autoExposure: 0.6 } });
    expect(auto.exposure).toBe(0);
    expect(render(auto, pixels)).toEqual(render({ ...V2, exposure: 0.6 }, pixels));
    expect(deriveParams(auto, { raw: { ...RAW, hdrWhite: 4 } }).exposureGain).toBe(1);
    expect(normalizeAdjustments({ raw: { autoExposure: 7.33 } }).raw.autoExposure).toBe(3);
    expect(normalizeAdjustments({ raw: { autoExposure: 0.612 } }).raw.autoExposure).toBe(0.6);
    expect(normalizeAdjustments({ raw: { autoExposure: 'x' } }).raw.autoExposure).toBeNull();
    expect(groupIsNeutral(auto, 'raw')).toBe(false);
    expect(developmentBase(auto).raw).toEqual({ whiteBalance: 'as-shot', profile: 'camera-natural', profileVersion: 2, autoExposure: null });
    expect(compactAdjustments(auto).raw).toEqual({ whiteBalance: 'as-shot', profile: 'camera-natural', profileVersion: 2, autoExposure: 0.6 });
  });

  test('version 14 documents keep their exact saved form and rendering; version 15 saves and reopens', () => {
    const v1 = normalizeAdjustments({ raw: { whiteBalance: 'daylight', profile: 'camera-natural' } });
    expect(v1.raw.profileVersion).toBe(1);
    expect(compactAdjustments(v1).raw).toEqual({ whiteBalance: 'daylight', profile: 'camera-natural' });
    expect(compactAdjustments(normalizeAdjustments({ raw: { profile: 'linear' } })).raw).toEqual({ whiteBalance: 'as-shot', profile: 'linear' });
    const photo = { name: 'DSC0001.ARW', size: 10, lastModified: 0, sha256: 'a'.repeat(64), format: 'arw', width: 6000, height: 4000, adjustments: normalizeAdjustments({ ...V2, raw: { ...V2.raw, autoExposure: -0.45 } }) };
    const text = serializeEditDocument(createEditDocument([photo], {}));
    expect(JSON.parse(text).version).toBeGreaterThanOrEqual(15);
    expect(parseEditDocument(text).photos[0].adjustments.raw).toEqual({ whiteBalance: 'as-shot', profile: 'camera-natural', profileVersion: 2, autoExposure: -0.45 });
  });

  test('undo and redo cover accepting and resetting Auto Exposure; batch reset and sync keep it per photo', () => {
    let state = { ...initialEditorState(), pendingEdits: [] };
    state = editorReducer(state, { type: 'photosAdded', photos: [{ id: 'p', name: 'a.ARW', size: 1, lastModified: 0 }] });
    state = editorReducer(state, { type: 'importSucceeded', id: 'p', info: { format: 'arw', width: 10, height: 10, orientation: 1, sha256: null, raw: A7III } });
    const present = () => state.photos[0].history.present;
    expect(present().raw).toMatchObject({ profile: 'camera-natural', profileVersion: NATURAL_VERSION, autoExposure: null });
    state = editorReducer(state, { type: 'previewSettings', patch: { raw: { ...present().raw, autoExposure: 0.8 } } });
    state = editorReducer(state, { type: 'applySettings', patch: { raw: { ...present().raw, autoExposure: 0.8 } } });
    expect(present().raw.autoExposure).toBe(0.8);
    state = editorReducer(state, { type: 'undo' });
    expect(present().raw.autoExposure).toBeNull();
    state = editorReducer(state, { type: 'redo' });
    expect(present().raw.autoExposure).toBe(0.8);
    const source = normalizeAdjustments({ ...V2, raw: { ...V2.raw, whiteBalance: 'daylight', autoExposure: -1 } });
    const target = { id: 'b', name: 'b.arw', status: 'ready', raw: RAW, history: { present: present() } };
    const synced = planSync(source, [target], { groups: ['raw'], kind: { raw: true } }).items[0].after.raw;
    expect(synced).toEqual({ whiteBalance: 'daylight', profile: 'camera-natural', profileVersion: 2, autoExposure: 0.8 });
    expect(planReset([target]).items[0].after.raw.autoExposure).toBeNull();
  });

  test('menu choices: superseded profiles appear only for the edits that use them', () => {
    expect(RAW_PROFILE_CHOICES.filter((choice) => !choice.superseded).map(({ label }) => label)).toEqual(['Camera Natural', 'Linear / Neutral']);
    expect(profileChoiceOf('camera-natural', NATURAL_VERSION).value).toBe('camera-natural');
    expect([2, 1].map((version) => profileChoiceOf('camera-natural', version).value)).toEqual(['camera-natural@2', 'camera-natural@1']);
    expect(profileChoiceOf('legacy', 1).value).toBe('legacy');
    expect(profileChoiceOf('unknown', 7).value).toBe('legacy');
  });

  test('RAW image layers: saved layers stay legacy in their exact form; new ones develop with Camera Natural', () => {
    const source = { sha256: 'c'.repeat(64), name: 'DSC0002.ARW', size: 10, format: 'arw', width: 6000, height: 4000 };
    const saved = { id: 'l1', type: 'image', name: '', source, x: 0.5, y: 0.5, width: 0.5, height: 0.3, settings: { exposure: 0.2 } };
    const [legacy] = normalizeLayers([saved]);
    expect(legacy).not.toHaveProperty('rawProfile');
    expect(layerDevelopment(legacy).raw.profile).toBe('legacy');
    const fresh = createImageLayer('l2', source, { width: 6000, height: 4000 });
    const current = { profile: 'camera-natural', profileVersion: NATURAL_VERSION };
    expect(fresh.rawProfile).toEqual(current);
    expect(layerDevelopment(fresh)).toMatchObject({ exposure: 0, raw: current });
    expect(compactLayers([fresh])[0].rawProfile).toEqual(current);
    // JPEG layers never carry one; a legacy choice is stored as none.
    expect(createImageLayer('l3', { ...source, format: 'jpeg' }, { width: 6000, height: 4000 })).not.toHaveProperty('rawProfile');
    expect(normalizeLayers([{ ...saved, rawProfile: { profile: 'legacy' } }])[0]).not.toHaveProperty('rawProfile');
    // Developed in the layer's profile, through the same renderer as the photo.
    const pixels = greys(8);
    const layerParams = deriveParams(layerDevelopment({ ...fresh, settings: {} }), { raw: RAW });
    expect(renderRawRgba8(Uint16Array.from(pixels.flat()), layerParams)).toEqual(render({ raw: current }, pixels));
  });
});

describe('Camera Natural version 3: night photographs and strong reds and oranges (document version 21)', () => {
  const V2 = { raw: { profile: 'camera-natural', profileVersion: 2 } };
  const V3 = { raw: { profile: 'camera-natural', profileVersion: 3 } };
  /** Exposure details of a scene of brightness EV100. */
  const metered = (ev100) => ({ shutter: 1 / 60, iso: 100, aperture: Math.sqrt((2 ** ev100) / 60) });
  const at = (ev100) => ({ ...RAW, ...metered(ev100) });
  const NIGHT = at(5);
  const DAY = at(13);
  /** Renders linear sRGB colours, given as they are after the profile's exposure, to 8-bit sRGB. */
  const develop = (adjustments, colours, raw) => {
    const params = deriveParams(normalizeAdjustments(adjustments), { raw });
    const toCamera = invert3(params.raw.matrix);
    const gain = 2 ** rawProfileParams('camera-natural', raw, 2).exposureEv;
    const pixels = colours.map((rgb) => [0, 1, 2].map((c) => {
      const value = (toCamera[c * 3] * rgb[0] + toCamera[c * 3 + 1] * rgb[1] + toCamera[c * 3 + 2] * rgb[2]) / gain / params.raw.gain[c];
      return Math.min(65535, Math.max(0, Math.round(value * 65535)));
    }));
    const out = renderRawRgba8(Uint16Array.from(pixels.flat()), params);
    return colours.map((_, i) => Array.from(out.subarray(i * 4, i * 4 + 3)));
  };
  const linear = (code) => (code / 255 <= 0.04045 ? code / 255 / 12.92 : ((code / 255 + 0.055) / 1.055) ** 2.4);
  const lab = (rgb8) => {
    const [r, g, b] = rgb8.map(linear);
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
    const [x, y, z] = [f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883)];
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const deltaE = (a, b) => Math.hypot(...lab(a).map((value, i) => value - lab(b)[i]));
  const grey = (stops) => Array(3).fill(NATURAL_CURVE.pivot * 2 ** stops);

  test('versions 1 and 2 render byte for byte as before version 3', () => {
    // Hashes of the same renders from main at 51820b3, before version 3 existed.
    const night = { shutter: 1 / 60, aperture: 1.8, iso: 6400 };
    const a7 = { ...RAW, make: 'Sony', model: 'ILCE-7M3', ...night };
    const d3100 = { ...RAW, make: 'NIKON CORPORATION', model: 'NIKON D3100', ...night };
    const data = new Uint16Array(32 * 32 * 3);
    for (let i = 0; i < 32 * 32; i += 1) data.set([(i * 2039) % 65536, (i * 4093) % 65536, (i * 977 + 31) % 65536], i * 3);
    const natural = (profileVersion, extra = {}) => ({ raw: { profile: 'camera-natural', profileVersion, ...extra } });
    const cases = [
      [natural(1), a7],
      [{ ...natural(1), exposure: 1.5, contrast: 20, vibrance: 30 }, d3100],
      [natural(2), a7],
      [natural(2), d3100],
      [natural(2, { autoExposure: -0.75, whiteBalance: 'daylight' }), a7],
      [{ ...natural(2), exposure: 1, shadows: 40, saturation: 25 }, a7],
    ];
    const hashes = cases.map(([a, raw]) => createHash('sha256').update(renderRawRgba8(data, deriveParams(normalizeAdjustments(a), { raw }))).digest('hex').slice(0, 16));
    expect(hashes).toEqual(['f8f3b366c24dd0bc', 'b163d0f92d05e813', '4ac287593f61427c', 'e238ae75f2d1fc0a', '531bc49c869b9de9', '0bf52421724d136a']);
  });

  test('new imports and RAW layers use version 3; edits saved with versions 1 or 2 reopen as they were', () => {
    expect(NATURAL_VERSION).toBe(3);
    expect(DOCUMENT_VERSION).toBe(21);
    expect(importedAdjustments({ format: 'arw', raw: RAW }).raw).toEqual({ whiteBalance: 'as-shot', profile: 'camera-natural', profileVersion: 3, autoExposure: null });
    // Unknown versions never render as a newer one.
    expect([1, 2, 3, 4, '3', undefined].map((version) => normalizeAdjustments({ raw: { profile: 'camera-natural', profileVersion: version } }).raw.profileVersion)).toEqual([1, 2, 3, 1, 1, 1]);
    const source = { name: 'DSC0001.ARW', size: 10, sha256: 'a'.repeat(64), format: 'arw', width: 6000, height: 4000 };
    const layer = (rawProfile) => ({ id: 'l1', type: 'image', name: '', source: { ...source, sha256: 'c'.repeat(64) }, x: 0.5, y: 0.5, width: 0.5, height: 0.3, rawProfile });
    for (const profileVersion of [1, 2]) {
      const raw = { whiteBalance: 'as-shot', profile: 'camera-natural', ...(profileVersion === 1 ? {} : { profileVersion }), autoExposure: -0.75 };
      const saved = JSON.stringify({ type: DOCUMENT_TYPE, version: 20, photos: [{ source, adjustments: { exposure: 0.2, raw, layers: [layer({ profile: 'camera-natural', profileVersion })] } }] });
      const { adjustments } = parseEditDocument(saved).photos[0];
      expect(adjustments.raw).toMatchObject({ profile: 'camera-natural', profileVersion, autoExposure: -0.75 });
      expect(adjustments.layers[0].rawProfile).toEqual({ profile: 'camera-natural', profileVersion });
      expect(compactAdjustments(adjustments).raw).toEqual(raw);
    }
    const text = serializeEditDocument(createEditDocument([{ ...source, lastModified: 0, adjustments: normalizeAdjustments(V3) }], {}));
    expect(parseEditDocument(text).photos[0].adjustments.raw).toMatchObject(V3.raw);
    expect(JSON.parse(text).version).toBe(21);
  });

  test('how dark the scene was comes from the recorded exposure; without one a photo counts as daylight', () => {
    expect([2, 8, 9, 10, 14].map((ev) => +nightDepth(metered(ev)).toFixed(6))).toEqual([1, 1, 0.5, 0, 0]);
    expect([{}, { shutter: 1 / 60, aperture: 2 }, null, undefined].map(nightDepth)).toEqual([0, 0, 0, 0]);
    const colours = [grey(-4), [0.6, 0.05, 0.03], [0.2, 0.3, 0.1]];
    expect(develop(V3, colours, RAW)).toEqual(develop(V3, colours, DAY));
  });

  test('daylight photographs look as in version 2: greys, skin, foliage, sky, wood, pastels and yellow flowers', () => {
    const everyday = [
      ...[-7, -5, -3, -1, 0, 1, 2].map(grey),
      [0.565, 0.238, 0.136], [0.111, 0.045, 0.032], [0.35, 0.16, 0.09], // skin, light to dark
      [0.08, 0.14, 0.03], [0.05, 0.1, 0.02], [0.2, 0.35, 0.8], [0.4, 0.55, 0.9], // foliage, sky
      [0.25, 0.12, 0.05], [0.7, 0.45, 0.4], [0.5, 0.4, 0.7], [0.02, 0.05, 0.4], [0.9, 0.75, 0.05], [1.4, 1.2, 0.02],
    ];
    for (const raw of [DAY, at(10), RAW]) expect(develop(V3, everyday, raw)).toEqual(develop(V2, everyday, raw));
  });

  test("at night the tones follow three cameras' own rendering, deep shadows included", () => {
    // Mean of the median CIE L* that the Sony A7 III (314 photographs), Sony A6400 (128) and Nikon
    // D3100 (210) give near-neutral tones at night, by stops from middle grey after the exposure.
    const measured = [[-4.5, 1.2], [-3.5, 3], [-2.5, 8.4], [-1.5, 19.9], [-0.5, 35.8], [0.5, 54.5], [1.5, 73.4], [2.5, 89.1]];
    const tones = measured.map(([stops]) => grey(stops));
    const lightness = (adjustments) => develop(adjustments, tones, NIGHT).map((rgb) => lab(rgb)[0]);
    lightness(V3).forEach((value, i) => expect(Math.abs(value - measured[i][1]), `${measured[i][0]} stops`).toBeLessThan(1.6));
    // Version 2 lifts the same shadows by up to 6 L*: what made Auto Exposure darken the whole frame.
    expect(lightness(V2)[2] - measured[2][1]).toBeGreaterThan(5);
  });

  // Strong reds and oranges: the linear sRGB of the RAW after the profile's exposure and what the
  // camera's own JPEG shows there; medians over 12 to 63 Sony A7 III photographs each.
  const CAMERA_COLOURS = [
    [5, 4430, [0.311, 0.0188, 0.0172], [137, 6, 10]],
    [5, 4430, [0.646, 0.0408, 0.0311], [195, 17, 21]],
    [5, 4090, [0.0874, 0.0308, 0.00336], [55, 18, 0]],
    [5, 4010, [0.265, 0.0942, 0.0101], [126, 47, 1]],
    [5, 4020, [0.694, 0.255, 0.0136], [208, 103, 11]],
    [5, 4110, [0.0968, 0.0511, 0.00359], [59, 29, 0]],
    [5, 4040, [0.304, 0.145, 0.0144], [140, 74, 0]],
    [5, 3760, [0.641, 0.322, 0.0237], [203, 125, 0]],
    [13, 5170, [0.142, 0.0105, 0.00949], [91, 2, 4]],
    [13, 5110, [0.339, 0.0196, 0.0227], [152, 9, 14]],
    [13, 5100, [0.7, 0.0429, 0.0491], [206, 26, 32]],
    [13, 5150, [1.39, 0.0806, 0.0849], [236, 57, 55]],
    [13, 5350, [0.124, 0.0452, 0.00601], [80, 32, 1]],
    [13, 5280, [0.34, 0.126, 0.0161], [147, 67, 12]],
    [13, 5220, [0.678, 0.255, 0.0381], [199, 114, 31]],
    [13, 5340, [3.05, 1.03, 0.134], [252, 202, 107]],
  ];

  test("strong reds and oranges have the camera's colour by night and by day, not a duller, pinker one", () => {
    const a7 = { ...RAW, make: 'Sony', model: 'ILCE-7M3' };
    const errors = (version) => CAMERA_COLOURS.map(([ev100, rawTemperature, rgb, camera]) => {
      const settings = { raw: { profile: 'camera-natural', profileVersion: version, whiteBalance: 'custom' }, rawTemperature };
      return deltaE(develop(settings, [rgb], { ...a7, ...metered(ev100) })[0], camera);
    });
    const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const [before, after] = [errors(2), errors(3)];
    expect(mean(before)).toBeGreaterThan(13);
    expect(mean(after)).toBeLessThan(6);
    after.forEach((value, i) => {
      expect(value, JSON.stringify(CAMERA_COLOURS[i])).toBeLessThan(before[i]);
      expect(value, JSON.stringify(CAMERA_COLOURS[i])).toBeLessThan(11);
    });
    // A bright red signal: version 2 pulls it to pink because it is out of the display's range.
    const [pink] = develop(V2, [[2.78, 0.116, 0.0945]], DAY);
    const [red] = develop(V3, [[2.78, 0.116, 0.0945]], DAY);
    expect(Math.min(...pink)).toBeGreaterThan(140);
    expect(red[0]).toBeGreaterThan(245);
    expect(Math.max(red[1], red[2])).toBeLessThan(95);
  });

  test('warmer light mixes more blue into green, so orange lamps do not turn yellow; the photo\'s white balance decides', () => {
    expect([3000, 3600, 4200, 5500, 9000].map((kelvin) => +greenMix(kelvin).toFixed(3))).toEqual([0.24, 0.24, 0.184, 0.1, 0.1]);
    const orange = (rawTemperature) => deriveParams(normalizeAdjustments({ raw: { ...V3.raw, whiteBalance: 'custom' }, rawTemperature }), { raw: NIGHT }).profileCamera.greenMix;
    expect(orange(3600)).toBeCloseTo(0.24, 3);
    expect(orange(6500)).toBeCloseTo(0.1, 3);
    // Only colours with less blue than green change: neutrals and blues never do.
    const params = deriveParams(normalizeAdjustments(V3), { raw: NIGHT });
    const both = [[0.3, 0.3, 0.3], [0.1, 0.2, 0.6]].map((rgb) => [params, { ...params, profileCamera: { ...params.profileCamera, greenMix: 0 } }].map((p) => processLinear([...rgb].map((v) => v / p.exposureGain), p)));
    for (const [mixed, plain] of both) expect(mixed).toEqual(plain);
  });

  test('greys stay neutral, black stays black and the sensor white stays white at any scene brightness', () => {
    for (const ev100 of [2, 8.7, 9.4, 13]) {
      const out = render(V3, [[0, 0, 0], ...greys(48)], at(ev100));
      expect(Array.from(out.subarray(0, 3))).toEqual([0, 0, 0]);
      expect(out.at(-3)).toBe(255);
      for (let i = 1; i <= 48; i += 1) {
        const rgb = out.subarray(i * 4, i * 4 + 3);
        expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThanOrEqual(1);
        expect(rgb[1]).toBeGreaterThanOrEqual(out[i * 4 - 3]);
      }
    }
  });

  test('at night greys keep their colour balance exactly, while colours gain strength', () => {
    // The curve per channel would turn a 10% difference between channels into 17%: a slight cast,
    // such as a camera whose own colours differ a little from the decoder's, must stay slight.
    const tone = (version, rgb) => {
      const p = deriveParams(normalizeAdjustments({ raw: { profile: 'camera-natural', profileVersion: version } }), { raw: NIGHT });
      return processLinear(rgb.map((value) => value / p.exposureGain), p);
    };
    for (const level of [0.005, 0.04, 0.18, 0.7]) {
      const [r, g, b] = tone(3, [level, level, 0.9 * level]);
      expect(r).toBeCloseTo(g, 9);
      expect(b / g).toBeCloseTo(0.9, 9);
    }
    const strength = ([r, g, b]) => 1 - Math.min(r, g, b) / Math.max(r, g, b);
    for (const colour of [[0.05, 0.1, 0.03], [0.05, 0.08, 0.2], [0.3, 0.2, 0.12]]) {
      expect(strength(tone(3, colour)), JSON.stringify(colour)).toBeGreaterThan(strength(tone(2, colour)) + 0.05);
    }
  });

  test('no seams: close colours stay close, and the look changes gradually from daylight to night', () => {
    const paths = [
      // Through every hue at full and partial saturation, and from grey to full red and orange.
      ...[1, 0.93, 0.8, 0.35].flatMap((s) => [0.05, 0.4, 1.5].map((v) => (t) => {
        const k = (n) => (n + t * 6) % 6;
        const f = (n) => v - v * s * Math.max(0, Math.min(k(n), 4 - k(n), 1));
        return [f(5), f(3), f(1)];
      })),
      (t) => [0.6, 0.6 * (1 - t), 0.6 * (1 - t)],
      (t) => [0.3 * (1 - t), 0.3, 0.3 * (1 - t)],
      (t) => [0.8, 0.8 - 0.55 * t, 0.8 * (1 - t)],
      // Up from black to far beyond the sensor white.
      (t) => [3 * t * t, 0.12 * t * t, 0.05 * t * t],
      // A blue light whose luminance passes through zero.
      (t) => [-0.05 * t, -0.08 * t, 0.6],
    ];
    const params = (version, ev100) => deriveParams(normalizeAdjustments({ raw: { profile: 'camera-natural', profileVersion: version } }), { raw: at(ev100) });
    const encoded = (rgb, p) => processLinear(rgb.map((value) => value / p.exposureGain), p).map((value) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055) * 255);
    // Halves every step of a path that moves by a code or more: a gradient, however steep, soon
    // moves less, while a seam stays as large as it is.
    const jumpLeft = (at, from, to, halvings = 24) => {
      const jump = Math.max(...to.value.map((value, c) => Math.abs(value - from.value[c])));
      if (jump < 1 || halvings === 0) return jump;
      const t = (from.t + to.t) / 2;
      const middle = { t, value: at(t) };
      return Math.max(jumpLeft(at, from, middle, halvings - 1), jumpLeft(at, middle, to, halvings - 1));
    };
    for (const ev100 of [5, 9, 13]) {
      const p = params(3, ev100);
      for (const [index, path] of paths.entries()) {
        const at = (t) => encoded(path(t), p);
        const points = Array.from({ length: 401 }, (_, i) => ({ t: i / 400, value: at(i / 400) }));
        const worst = Math.max(...points.slice(1).map((point, i) => jumpLeft(at, points[i], point)));
        expect(worst, `path ${index}, EV ${ev100}`).toBeLessThan(1);
      }
    }
    // Scene brightness: a deep shadow darkens steadily from EV100 10 to 8 and is constant outside.
    const shadow = [12, 10, 9.5, 9, 8.5, 8, 4].map((ev100) => encoded(grey(-3), params(3, ev100))[1]);
    expect(shadow[0]).toBe(shadow[1]);
    expect(shadow[5]).toBe(shadow[6]);
    for (let i = 2; i <= 5; i += 1) expect(shadow[i]).toBeLessThan(shadow[i - 1]);
  });

  test('the tabulated CPU tone matches the exact function within one 8-bit code, by night, dusk and day', () => {
    const pixels = Array.from({ length: 4096 }, (_, i) => [(i * 37) % 65536, (i * 16) % 65536, (i * 23) % 65536]);
    for (const ev100 of [4, 9, 13]) {
      const params = deriveParams(normalizeAdjustments({ ...V3, exposure: 0.7 }), { raw: at(ev100) });
      const fast = renderRawRgba8(Uint16Array.from(pixels.flat()), params);
      let worst = 0;
      pixels.forEach(([r, g, b], i) => {
        const rgb = [0, 0, 0];
        developRaw(r / 65535, g / 65535, b / 65535, params.raw, rgb);
        processLinear(rgb, params);
        rgb.forEach((value, c) => { worst = Math.max(worst, Math.abs(encodeSrgb8(value) - fast[i * 4 + c])); });
      });
      expect(worst).toBeLessThanOrEqual(1);
    }
  });
});
