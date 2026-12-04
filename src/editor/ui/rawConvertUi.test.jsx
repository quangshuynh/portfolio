import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import RawConvertDialog from './RawConvertDialog';
import { ExportSettingsFields } from './ExportPanel';
import { createHistory } from '../model/history.mjs';
import { normalizeAdjustments } from '../model/adjustments.mjs';
import { DEFAULT_EXPORT_SETTINGS } from '../model/editDocument.mjs';

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type) => (type === '2d' ? { putImageData: () => {} } : null));
  if (typeof ImageData === 'undefined') vi.stubGlobal('ImageData', class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } });
});

const RAW = { format: 'arw', make: 'Sony', model: 'ILCE-7M3', iso: 100, shutter: 1 / 250, aperture: 8, focalLength: 50, width: 6024, height: 4024, asShot: [2, 1, 1.5], rgbCam: [1, 0, 0, 0, 1, 0, 0, 0, 1], camXyz: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
const UNDER = { width: 32, height: 24, y: new Float32Array(32 * 24).fill(0.18 / 2 ** (1.35 + 0.25) / 8), clipped: new Uint8Array(32 * 24) };
const rawPhoto = (id, extra = {}, values = {}) => ({
  id, name: `${id}.ARW`, status: 'ready', format: 'arw', width: 6024, height: 4024, raw: RAW, exposureSamples: UNDER, exportStatus: { state: 'idle' },
  history: createHistory(normalizeAdjustments({ raw: { profile: 'camera-natural', profileVersion: 2 }, ...values })), ...extra,
});
const thumb = { width: 4, height: 3, data: new Uint8ClampedArray(48).fill(128) };

function setup(overrides = {}) {
  const props = {
    photos: [rawPhoto('DSC00341'), rawPhoto('DSC00342')],
    settings: { ...DEFAULT_EXPORT_SETTINGS, format: 'webp' },
    dispatch: vi.fn(),
    unsupportedFormats: [],
    blockerFor: () => null,
    outputOf: (photo) => ({ width: photo.width, height: photo.height }),
    thumbnailOf: () => thumb,
    lutFor: () => null,
    run: null,
    constrained: false,
    accept: '.arw,.nef',
    formats: 'ARW, NEF',
    onAddFiles: vi.fn(),
    onStart: vi.fn(),
    onCancel: vi.fn(),
    onCancelItem: vi.fn(),
    onRetry: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<RawConvertDialog {...props} />);
  return { props, dialog: screen.getByRole('dialog', { name: 'Convert RAW to JPG' }) };
}

test('lists each RAW file with its preview, camera, full output size and planned Auto Exposure', () => {
  const { dialog } = setup();
  const list = within(dialog).getByRole('list', { name: 'RAW files to convert' });
  const items = within(list).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('DSC00341-quangedit.jpg');
  expect(items[0]).toHaveTextContent('DSC00341.ARW · Sony ILCE-7M3 · 6024×4024 (24.2 MP) · Auto Exposure +1.50 EV');
  expect(list.querySelectorAll('.pe-batch-plan__thumbs canvas')).toHaveLength(2);
  expect(within(dialog).getByText(/never the camera’s embedded preview/)).toBeInTheDocument();
});

test('JPEG only: no format choice, quality and size stay, and the shared format is untouched', () => {
  const { dialog, props } = setup();
  expect(within(dialog).queryByRole('radiogroup', { name: 'Output format' })).toBeNull();
  expect(within(dialog).getByText('Quality')).toBeInTheDocument();
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'long-edge' } });
  expect(props.dispatch).toHaveBeenCalledWith({ type: 'setExportSettings', settings: { resize: { ...DEFAULT_EXPORT_SETTINGS.resize, mode: 'long-edge' } } });
  expect(props.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ settings: expect.objectContaining({ format: expect.anything() }) }));
});

test('starts with the photos ticked (or the selection), converts the ticked ones with the chosen output and Auto Exposure', () => {
  const { dialog, props } = setup({ initialSelection: ['DSC00342'] });
  expect(within(dialog).getByRole('checkbox', { name: 'Convert DSC00341.ARW' })).not.toBeChecked();
  fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Convert DSC00341.ARW' }));
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Separate files' }));
  fireEvent.click(within(dialog).getByRole('checkbox', { name: /Match the camera’s brightness/ }));
  expect(within(dialog).queryByText(/Auto Exposure \+1\.50/)).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Convert 2 to JPG' }));
  expect(props.onStart).toHaveBeenCalledWith({ ids: ['DSC00341', 'DSC00342'], mode: 'files', autoExposure: false });
});

test('an applied Auto Exposure is shown as kept', () => {
  const { dialog } = setup({ photos: [rawPhoto('A', {}, { raw: { profile: 'camera-natural', profileVersion: 2, autoExposure: 0.5 } })] });
  expect(within(dialog).getByRole('listitem')).toHaveTextContent('Auto Exposure +0.50 EV (applied)');
});

test('files being read, refused RAW files and non-RAW files each say what happened; conversion waits for reads', () => {
  const { dialog, props } = setup({
    pending: [{ id: 'p', name: 'Canon-EOS-R.CR3', status: 'importing', progress: 'decoding' }, { id: 'q', name: 'F828.SRF', status: 'error', error: 'Sony SRF files are not supported.' }],
    rejected: [{ name: 'notes.txt', reason: 'not a camera RAW file.' }],
  });
  expect(within(dialog).getByText('Decoding RAW sensor data…')).toBeInTheDocument();
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Not added: Sony SRF files are not supported.');
  expect(within(dialog).getByRole('list', { name: 'Files not added' })).toHaveTextContent('notes.txt: not a camera RAW file.');
  expect(within(dialog).getByRole('button', { name: /^Convert 2 to JPG/ })).toBeDisabled();
  const file = new File(['x'], 'b.NEF');
  fireEvent.change(within(dialog).getByTestId('raw-convert-input'), { target: { files: [file] } });
  expect(props.onAddFiles).toHaveBeenCalled();
});

test('while converting: progress per file, cancel per file and all; afterwards retry and the outcome', () => {
  const photos = [
    rawPhoto('A', { exportStatus: { state: 'running', stage: 'decoding', fraction: 0.2 } }),
    rawPhoto('B', { exportStatus: { state: 'queued' } }),
  ];
  const { dialog, props } = setup({ photos, run: { running: true, mode: 'zip' } });
  expect(within(dialog).getByText(/Decoding RAW sensor data/)).toBeInTheDocument();
  expect(within(dialog).getByRole('progressbar', { name: 'Conversion progress' })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the conversion of B.ARW' }));
  expect(props.onCancelItem).toHaveBeenCalledWith('B');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(props.onCancel).toHaveBeenCalled();
});

test('after a run: saved sizes, errors with retry, and the outcome', () => {
  const photos = [
    rawPhoto('A', { exportStatus: { state: 'done', fileName: 'A.jpg', width: 6024, height: 4024, bytes: 12_400_000 } }),
    rawPhoto('B', { exportStatus: { state: 'error', message: 'The RAW decoder ran out of memory.' } }),
  ];
  const { dialog, props } = setup({ photos, run: { running: false, mode: 'zip', outcome: 'Saved 1 of 2 in one ZIP. 1 failed.' } });
  expect(within(dialog).getAllByRole('listitem')[0]).toHaveTextContent('Saved 6024×4024');
  expect(within(dialog).getByRole('alert')).toHaveTextContent('The RAW decoder ran out of memory.');
  expect(within(dialog).getByText(/Saved 1 of 2 in one ZIP/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Retry the conversion of B.ARW' }));
  expect(props.onRetry).toHaveBeenCalledWith(['B'], { mode: 'files' });
});

test('phones are warned before a full-size conversion', () => {
  const { dialog } = setup({ constrained: true });
  expect(within(dialog).getByText(/phone browsers cap canvases/)).toBeInTheDocument();
});

test('export settings without a fixed format still offer the format choice', () => {
  render(<ExportSettingsFields settings={DEFAULT_EXPORT_SETTINGS} dispatch={() => {}} unsupportedFormats={[]} />);
  expect(screen.getByRole('radiogroup', { name: 'Output format' })).toBeInTheDocument();
});
