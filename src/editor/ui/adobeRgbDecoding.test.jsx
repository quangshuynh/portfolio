// What the editor asks its workers to decode. A camera's Adobe RGB JPEG is read as such
// everywhere (preview, 1:1 view, edge refinement, layers, merges, export), and edits saved
// before the editor recognised these files keep reading them as sRGB everywhere.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import EditorApp from './EditorApp';
import { hdrIdentity } from '../hdr/hdrSource.mjs';
import { DOCUMENT_TYPE } from '../model/editDocument.mjs';
import { createImageLayer } from '../model/layers.mjs';
import { encodeCodes } from '../segment/analysis.mjs';
import { newRefine } from '../segment/refineClient.mjs';
import { forgetRefined } from '../segment/selectionMask.mjs';

const { calls, size, blank, exported } = vi.hoisted(() => {
  const photo = { width: 60, height: 40 };
  return {
    calls: [],
    size: photo,
    blank: ({ width, height }) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    exported: () => ({ blob: new Blob(['x'], { type: 'image/jpeg' }), ...photo, timings: {} }),
  };
});
vi.mock('../io/workerClient.mjs', async (importOriginal) => {
  const { refineSelection } = await import('../segment/refine.mjs');
  const results = {
    inspect: ({ file }) => ({
      header: { format: 'jpeg', orientation: 1, ...size, displayWidth: size.width, displayHeight: size.height, adobeRgb: true },
      sha256: file.name[0].repeat(64), // a.jpg → aaaa…
      thumbnail: blank(size),
    }),
    decode: blank,
    render: ({ source }) => source ?? blank(size),
    refineSelections: ({ items }) => items.map(({ key, options }) => ({ key, map: refineSelection({ ...size, codes: new Uint8Array(2400) }, blank(size), options) })),
    regionSource: () => ({}),
    renderRegion: ({ region }) => ({ before: blank(region).data, after: blank(region).data }),
    export: exported,
  };
  return {
    ...await importOriginal(),
    createImageWorker: () => ({
      terminate() {},
      async call(task, payload) {
        calls.push({ task, headers: [payload.header] });
        return results[task](payload);
      },
    }),
  };
});
vi.mock('../io/detailPool.mjs', async (importOriginal) => ({
  ...await importOriginal(),
  detailWorkerCount: () => 2,
  async exportImageInBands(client, { header, compose }) {
    calls.push({ task: 'export', headers: [header] });
    await compose?.({}, { size });
    return exported();
  },
}));
vi.mock('../io/composeLayers.mjs', () => ({
  async composeLayers(context, layers, { loadRaster }) { for (const layer of layers) await loadRaster(layer, size); },
}));
vi.mock('../hdr/hdrClient.mjs', async (importOriginal) => ({
  ...await importOriginal(),
  async mergePreview(inputs) {
    calls.push({ task: 'merge', headers: inputs.map(({ header }) => header) });
    return { analysis: { crop: { x: 0, y: 0, width: 1, height: 1 }, measuredStops: [], alignment: [], ghost: { fraction: 0 }, warnings: [] }, image: blank(size), thumbnail: blank(size), timings: {} };
  },
  async exportHdr(inputs) {
    calls.push({ task: 'export', headers: inputs.map(({ header }) => header) });
    return exported();
  },
}));

beforeAll(() => {
  // jsdom draws nothing: a 2D context that accepts every call and reads back empty pixels.
  globalThis.ImageData ??= class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
  const pixels = { getImageData: (x, y, width, height) => blank({ width, height }), createImageData: (width, height) => blank({ width, height }) };
  const context = new Proxy(pixels, { get: (target, name) => target[name] ?? (() => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type) => (type === '2d' ? context : null));
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((type) => `data:${type}`); // every format can be encoded
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('not in jsdom')));
});
beforeEach(() => { calls.length = 0; forgetRefined(); });

const source = (name) => ({ name, size: 64, sha256: name[0].repeat(64), format: 'jpeg', ...size });
/** An edit file; without `adobeRgb`, as every one from before version 21. */
const saved = (adjustments, photo = source('a.jpg')) => JSON.stringify({ type: DOCUMENT_TYPE, version: 20, photos: [{ source: photo, adjustments }] });
const selection = { id: 's', type: 'selection', kind: 'subject', version: 't/1', ...size, data: encodeCodes(new Uint8Array(2400)), confidence: 1, refine: newRefine() };
const local = [{ id: 'l', mask: { components: [selection] }, settings: { exposure: 1 } }];

/** The editor with these files and saved edits loaded; returns what an embedding page is given. */
async function open(document = null, names = ['a.jpg']) {
  let props;
  const files = names.map((name) => new File([new Uint8Array(64)], name, { type: 'image/jpeg' }));
  const host = { title: 'Edit', backHref: '/', backLabel: 'Back', privacyNote: '', load: async () => ({ files, document }), Panel: (given) => { props = given; return null; } };
  render(<EditorApp host={host} />);
  await waitFor(() => expect(props.status.state).toBe('ready'));
  await waitFor(() => expect(asked('decode').length).toBeGreaterThan(0));
  return () => props;
}
const loadEdits = (text) => act(async () => {
  fireEvent.change(document.querySelector('input[accept="application/json,.json"]'), { target: { files: [new File([text], 'edits.json')] } });
});
const exportPhoto = (panel) => act(() => panel().render(panel().photo));
/** Whether each call of a task was to read its file (a merge: its three files) as Adobe RGB. */
const asked = (task) => calls.filter((call) => call.task === task).map(({ headers }) => headers.map((header) => Boolean(header.adobeRgb)).join());

test('a new import is read as Adobe RGB, in the preview and the export', async () => {
  const panel = await open();
  await exportPhoto(panel);
  expect([asked('decode'), asked('export')]).toEqual([['true'], ['true']]);
});

test('edits saved before keep reading the file as sRGB', async () => {
  const panel = await open(saved({ saturation: 30 }));
  await exportPhoto(panel);
  expect([asked('decode'), asked('export')]).toEqual([['false'], ['false']]);
});

test('the preview is decoded again when loaded edits, or Undo, change how the file is read', async () => {
  const panel = await open();
  await loadEdits(saved({ saturation: 30 }));
  await waitFor(() => expect(asked('decode')).toEqual(['true', 'false']));
  await exportPhoto(panel);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await exportPhoto(panel);
  expect(asked('export')).toEqual(['false', 'true']);
});

test('image layers of one file are each read as when they were added', async () => {
  const layers = [createImageLayer('older', source('a.jpg'), size), createImageLayer('newer', { ...source('a.jpg'), adobeRgb: true }, size)];
  const panel = await open(saved({ layers }));
  await waitFor(() => expect(asked('decode')).toEqual(['false', 'false', 'true'])); // the photo, then each layer
  calls.length = 0;
  await exportPhoto(panel);
  expect([asked('export'), asked('decode')]).toEqual([['false'], ['false', 'true']]);
});

test('a photo added as an image layer is read as Adobe RGB', async () => {
  const panel = await open(saved({ saturation: 30 }), ['a.jpg', 'b.jpg']);
  fireEvent.change(screen.getByRole('combobox', { name: 'Add a workspace photo as a layer' }), { target: { value: screen.getByRole('option', { name: 'b.jpg' }).value } });
  calls.length = 0;
  await exportPhoto(panel);
  expect([asked('export'), asked('decode')]).toEqual([['false'], ['true']]);
});

test('edge refinement reads a file as the photo or the layer does', async () => {
  const layer = { ...createImageLayer('newer', { ...source('a.jpg'), adobeRgb: true }, size), mask: { space: 'layer', components: [selection] } };
  await open(saved({ local, layers: [layer] }));
  await waitFor(() => expect(asked('refineSelections').sort()).toEqual(['false', 'true']));
});

test('the export uses the edges refined for the preview; reading the file differently refines them again', async () => {
  const panel = await open(saved({ local, adobeRgb: true }));
  await waitFor(() => expect(asked('refineSelections')).toEqual(['true']));
  await exportPhoto(panel);
  expect(asked('refineSelections')).toEqual(['true']);
  await loadEdits(saved({ local }));
  await waitFor(() => expect(asked('refineSelections')).toEqual(['true', 'false']));
});

test('the 1:1 view reads the file as the photo does, also after loading edits', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: '1:1 Detail' }));
  await waitFor(() => expect(asked('regionSource')).toEqual(['true']));
  await loadEdits(saved({ saturation: 30 }));
  await waitFor(() => expect(asked('regionSource')).toEqual(['true', 'false']));
});

describe('a merge of three exposures', () => {
  const names = ['a.jpg', 'b.jpg', 'c.jpg'];
  const inputs = names.map((name, index) => ({ ...source(name), role: ['under', 'normal', 'over'][index] }));
  const restore = async (adjustments) => {
    const merged = { ...source('b-HDR'), format: 'hdr', sha256: await hdrIdentity('fusion', inputs), hdr: { mode: 'fusion', inputs, settings: {} } };
    const panel = await open(saved(adjustments, merged), names);
    await act(() => panel().restoreHdr().promise);
    await waitFor(() => expect(panel().photo?.format).toBe('hdr'));
    await exportPhoto(panel);
  };

  test('a new one reads them as Adobe RGB', async () => {
    await restore({});
    expect([asked('merge').at(-1), asked('export')]).toEqual(['true,true,true', ['true,true,true']]);
  });

  test('a saved one keeps reading them as sRGB', async () => {
    await restore({ saturation: 30 });
    await waitFor(() => expect(asked('merge').at(-1)).toBe('false,false,false'));
    expect(asked('export')).toEqual(['false,false,false']);
  });
});
