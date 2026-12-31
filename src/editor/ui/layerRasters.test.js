// @vitest-environment node
import { createImageLayer } from '../model/layers.mjs';
import { createRasterCache } from './layerRasters.mjs';

test('two layers of one file get rasters of their own when one reads it as Adobe RGB', async () => {
  const canvas = { width: 1200, height: 800 };
  const source = { sha256: 'a'.repeat(64), name: '_DSC0001.JPG', size: 10, format: 'jpeg', width: 400, height: 300 };
  const loaded = [];
  const cache = createRasterCache({ load: async (layer, size) => {
    loaded.push(layer.id);
    return { ...size, id: layer.id, data: new Uint8ClampedArray(4) };
  } });
  const layers = [createImageLayer('older', source, canvas), createImageLayer('newer', { ...source, adobeRgb: true }, canvas)];
  layers.forEach((layer) => cache.get(layer, canvas));

  await vi.waitFor(() => expect(layers.map((layer) => cache.get(layer, canvas)?.id)).toEqual(['older', 'newer']));
  expect(loaded).toEqual(['older', 'newer']);
});
