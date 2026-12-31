// @vitest-environment node
import { editorReducer, initialEditorState } from './editorState.mjs';
import { autoExposurePlan, convertSettings, isConvertible } from './rawConvert.mjs';
import { DEFAULT_EXPORT_SETTINGS } from './editDocument.mjs';
import { neutralTone, rawProfileParams } from '../raw/rawProfiles.mjs';

const RAW = {
  format: 'arw', make: 'Sony', model: 'ILCE-7M3', lens: 'FE 28-70mm F3.5-5.6 OSS', iso: 100, shutter: 1 / 250, aperture: 8, focalLength: 50,
  blackLevel: 512, whiteLevel: 16383, flip: 0, width: 6024, height: 4024, asShotAvailable: true, asShot: [2.33984375, 1, 1.53515625],
  rgbCam: [1.635386, -0.421962, -0.213424, -0.131072, 1.542707, -0.411635, 0.01143, -0.419593, 1.408163],
  camXyz: [0.7374, -0.2389, -0.0551, -0.5435, 1.3162, 0.2519, -0.1006, 0.1795, 0.6552],
};
const samples = (value) => ({ width: 32, height: 24, y: new Float32Array(32 * 24).fill(value), clipped: new Uint8Array(32 * 24) });
// A daylight frame three stops under the target key (as in rawUi.test.jsx): +1.50 EV.
const UNDER = samples(0.18 / 2 ** (1.35 + 0.25) / 8);

function workspace(entries) {
  let state = editorReducer(initialEditorState(), { type: 'photosAdded', photos: entries.map(({ id }) => ({ id, name: `${id}.ARW`, size: 1, lastModified: 0 })) });
  for (const { id, format = 'arw', raw = RAW, exposureSamples = UNDER } of entries) {
    state = editorReducer(state, { type: 'importSucceeded', id, info: { format, width: 6024, height: 4024, orientation: 1, sha256: id, raw, exposureSamples } });
  }
  return state;
}

test('only single RAW files convert: not JPEGs or merged HDR photos', () => {
  const state = workspace([{ id: 'raw' }, { id: 'jpeg', format: 'jpeg', raw: null }, { id: 'merged', format: 'hdr', raw: { ...RAW, hdrWhite: 4 } }]);
  expect(state.photos.filter(isConvertible).map(({ id }) => id)).toEqual(['raw']);
});

test('Auto Exposure is planned from the photo’s own suggestion and leaves the Exposure slider alone', () => {
  const state = workspace([{ id: 'a' }]);
  const { changes, skipped } = autoExposurePlan(state.photos);
  expect(skipped).toEqual([]);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ id: 'a', ev: 1.5 });
  expect(changes[0].after.raw.autoExposure).toBe(1.5);
  expect(changes[0].after.exposure).toBe(state.photos[0].history.present.exposure);
  // Applied as one undoable batch.
  const next = editorReducer(state, { type: 'applyBatch', label: 'Auto Exposure', changes });
  expect(next.photos[0].history.present.raw.autoExposure).toBe(1.5);
  expect(editorReducer(next, { type: 'undoBatch' }).photos[0].history.present.raw.autoExposure).toBeNull();
});

test('a night photo is planned with the night rendering of its own profile version', () => {
  // ISO 6400, 1/30 s, f/2.8; the camera shows its dim scene exactly as version 3 does.
  const raw = { ...RAW, iso: 6400, shutter: 1 / 30, aperture: 2.8 };
  const { exposureEv, curve, camera } = rawProfileParams('camera-natural', raw, 3);
  const shown = neutralTone(0.08, curve, camera, 2 ** exposureEv);
  const exposureSamples = { ...samples(0.08 / 2 ** exposureEv), previewLightness: Math.round(2 * (116 * Math.cbrt(shown) - 16)) / 2 };
  const [photo] = workspace([{ id: 'night', raw, exposureSamples }]).photos;
  expect(autoExposurePlan([photo])).toMatchObject({ changes: [], skipped: [{ id: 'night' }] });
  // An edit saved with version 2, whose softer curve shows the same scene brighter.
  const saved = { ...photo.history.present, raw: { ...photo.history.present.raw, profileVersion: 2 } };
  expect(autoExposurePlan([{ ...photo, history: { present: saved } }]).changes[0].ev).toBeLessThanOrEqual(-0.3);
});

test('a correction already applied is kept; photos without a suggestion are reported', () => {
  let state = workspace([{ id: 'applied' }, { id: 'none', exposureSamples: null }, { id: 'clipped', exposureSamples: { ...samples(0.9), clipped: new Uint8Array(32 * 24).fill(1) } }]);
  state = editorReducer(state, { type: 'applyBatch', label: 'set', changes: [
    { id: 'applied', after: { ...state.photos[0].history.present, raw: { ...state.photos[0].history.present.raw, autoExposure: 0.75 } } },
  ] });
  const { changes, skipped } = autoExposurePlan(state.photos);
  expect(changes).toEqual([]);
  expect(skipped.map(({ id }) => id)).toEqual(['none', 'clipped']);
  expect(skipped[1].reason).toMatch(/clipped/);
});

test('conversions always write JPEG without changing the shared export settings', () => {
  const webp = { ...DEFAULT_EXPORT_SETTINGS, format: 'webp', quality: 0.8 };
  expect(convertSettings(webp)).toEqual({ ...webp, format: 'jpeg' });
  expect(webp.format).toBe('webp');
  expect(convertSettings(DEFAULT_EXPORT_SETTINGS)).toBe(DEFAULT_EXPORT_SETTINGS);
});
