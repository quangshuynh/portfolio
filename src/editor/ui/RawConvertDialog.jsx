import React, { useMemo, useRef, useState } from 'react';
import { batchFileNames } from '../batch/batchNames.mjs';
import { CONVERT_FORMAT, autoExposurePlan, convertSettings } from '../model/rawConvert.mjs';
import { RAW_STAGES } from '../raw/rawTrace.mjs';
import { PHONE_CANVAS_PIXELS, itemStatus } from './BatchExportDialog';
import { ExportSettingsFields } from './ExportPanel';
import Dialog from './Dialog';
import PhotoThumb from './PhotoThumb';

const ev = (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)} EV`;
const megapixels = ({ width, height }) => `${((width * height) / 1e6).toFixed(1)} MP`;

/**
 * RAW to JPG: develops RAW files from their sensor data (never the embedded camera JPEG) with
 * their RAW profile and edits, optionally with Auto Exposure, and saves full-size (or resized)
 * JPEGs with the camera EXIF, one at a time, as separate files or a ZIP. Files are added
 * through the workspace import, so they stay open for editing afterwards.
 * :param props: photos (ready RAW photos), pending ([{ id, name, status, progress, error }] files
 *   this dialog added that are still importing or failed), rejected ([{ name, reason }]),
 *   initialSelection (ids), settings, dispatch, unsupportedFormats, blockerFor(photo),
 *   outputOf(photo, settings), thumbnailOf(id), lutFor(adjustments), run, constrained,
 *   accept, formats (readable list), onAddFiles(files), onStart({ ids, mode, autoExposure }),
 *   onCancel, onCancelItem(id), onRetry(ids, { mode }), onClose
 */
export default function RawConvertDialog({
  photos, pending = [], rejected = [], initialSelection = [], settings, dispatch, unsupportedFormats, blockerFor, outputOf,
  thumbnailOf, lutFor, run, constrained, accept, formats, onAddFiles, onStart, onCancel, onCancelItem, onRetry, onClose,
}) {
  const fileRef = useRef(null);
  const [mode, setMode] = useState(run?.mode ?? 'zip');
  const [autoExposure, setAutoExposure] = useState(true);
  // Unticked photos; everything else (including photos added later) converts.
  const [excluded, setExcluded] = useState(() => new Set(initialSelection.length ? photos.filter(({ id }) => !initialSelection.includes(id)).map(({ id }) => id) : []));
  const running = Boolean(run?.running);
  const jpeg = useMemo(() => convertSettings(settings), [settings]);
  const unsupported = unsupportedFormats.includes(CONVERT_FORMAT);
  const names = useMemo(() => batchFileNames(photos.map(({ id, name }) => ({ id, name })), jpeg), [photos, jpeg]);
  // Planned before a run only: starting applies it, and progress updates re-render often.
  const planned = useMemo(
    () => (autoExposure && !running ? autoExposurePlan(photos.filter(({ id }) => !excluded.has(id))) : { changes: [], skipped: [] }),
    [autoExposure, running, photos, excluded],
  );
  const plannedEv = new Map(planned.changes.map(({ id, ev: value }) => [id, value]));
  const rows = photos.map((photo) => ({ photo, blocker: blockerFor(photo), output: outputOf(photo, jpeg), status: photo.exportStatus ?? { state: 'idle' } }));
  const convertible = rows.filter(({ photo, blocker }) => !blocker && !excluded.has(photo.id));
  const failed = rows.filter(({ status }) => status.state === 'error' || status.state === 'cancelled').map(({ photo }) => photo.id);
  const done = rows.filter(({ status }) => status.state === 'done').length;
  const heavyOnPhone = constrained && convertible.some(({ output }) => output.width * output.height > PHONE_CANVAS_PIXELS);
  const importing = pending.some(({ status }) => status === 'importing');
  const toggle = (id) => setExcluded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <Dialog
      title="Convert RAW to JPG"
      onClose={onClose}
      busy={running}
      className="pe-dialog--batch pe-dialog--convert"
      footer={running ? (
        <>
          <progress max={convertible.length || 1} value={done} aria-label="Conversion progress" />
          <span className="pe-note" role="status">{done} of {convertible.length} converted</span>
          <button type="button" className="pe-button" onClick={onCancel}>Cancel</button>
        </>
      ) : (
        <>
          {failed.length > 0 && run?.outcome && <button type="button" className="pe-button" onClick={() => onRetry(failed, { mode: 'files' })}>Retry {failed.length} failed</button>}
          <button type="button" className="pe-button" onClick={onClose}>Close</button>
          <button
            type="button"
            className="pe-button pe-button--primary"
            disabled={!convertible.length || unsupported || importing}
            onClick={() => onStart({ ids: convertible.map(({ photo }) => photo.id), mode, autoExposure })}
          >
            Convert {convertible.length || ''} to JPG{mode === 'zip' && convertible.length > 1 ? ' (ZIP)' : ''}
          </button>
        </>
      )}
    >
      <p className="pe-note">
        Each file is developed from its sensor data (never the camera’s embedded preview) with its RAW profile and any edits, on this device: nothing is uploaded.
        JPEGs keep the camera, lens, exposure and capture time. Supported: {formats}.
      </p>
      <div className="pe-convert__add">
        <button type="button" className="pe-button" disabled={running} onClick={() => fileRef.current?.click()}>Add RAW files…</button>
        <input ref={fileRef} type="file" accept={accept} multiple hidden data-testid="raw-convert-input" onChange={(event) => { onAddFiles(event.target.files); event.target.value = ''; }} />
        {importing && <span className="pe-note" role="status">Reading files…</span>}
      </div>
      {rejected.length > 0 && (
        <ul className="pe-convert__rejected" aria-label="Files not added">
          {rejected.map(({ name, reason }) => <li key={name} className="pe-note pe-note--error">{name}: {reason}</li>)}
        </ul>
      )}

      {(rows.length > 0 || pending.length > 0) && (
        <ul className="pe-batch-plan" aria-label="RAW files to convert">
          {rows.map(({ photo, blocker, output, status }) => {
            const applied = photo.history.present.raw?.autoExposure;
            const exposure = applied !== null && applied !== undefined ? `Auto Exposure ${ev(applied)} (applied)` : plannedEv.has(photo.id) ? `Auto Exposure ${ev(plannedEv.get(photo.id))}` : null;
            return (
              <li key={photo.id} className="pe-batch-plan__item" data-export={status.state} data-blocked={blocker ? true : undefined} data-excluded={excluded.has(photo.id) || undefined}>
                <label className="pe-convert__pick">
                  <input type="checkbox" checked={!excluded.has(photo.id)} disabled={running} onChange={() => toggle(photo.id)} aria-label={`Convert ${photo.name}`} />
                </label>
                <span className="pe-batch-plan__thumbs">
                  <PhotoThumb thumbnail={thumbnailOf(photo.id)} adjustments={photo.history.present} lut={lutFor(photo.history.present)} raw={photo.raw} photoWidth={photo.width} />
                </span>
                <span className="pe-batch-plan__meta">
                  <span className="pe-photo__name mono">{names.get(photo.id)}</span>
                  <span className="pe-photo__detail">
                    {photo.name} · {[photo.raw.make, photo.raw.model].filter(Boolean).join(' ')} · {output.width}×{output.height} ({megapixels(output)})
                    {exposure && !excluded.has(photo.id) ? ` · ${exposure}` : ''}
                    {blocker ? <span className="pe-note--error"> · Not converted: {blocker}</span> : status.state !== 'idle' && <span role={status.state === 'error' ? 'alert' : undefined} className={status.state === 'error' ? 'pe-note--error' : undefined}> · {itemStatus(status, photo)}</span>}
                  </span>
                  {status.state === 'running' && <progress max="1" value={status.fraction ?? 0} aria-label={`Conversion progress of ${photo.name}`} />}
                </span>
                <span className="pe-batch-plan__actions">
                  {running && (status.state === 'queued' || status.state === 'running') && <button type="button" className="pe-text-button" onClick={() => onCancelItem(photo.id)} aria-label={`Cancel the conversion of ${photo.name}`}>Cancel</button>}
                  {!running && run?.outcome && !blocker && (status.state === 'error' || status.state === 'cancelled') && <button type="button" className="pe-text-button" onClick={() => onRetry([photo.id], { mode: 'files' })} aria-label={`Retry the conversion of ${photo.name}`}>Retry</button>}
                </span>
              </li>
            );
          })}
          {pending.map((item) => (
            <li key={item.id} className="pe-batch-plan__item" data-export={item.status === 'error' ? 'error' : 'queued'}>
              <span className="pe-batch-plan__meta">
                <span className="pe-photo__name mono">{item.name}</span>
                <span className={`pe-photo__detail${item.status === 'error' ? ' pe-note--error' : ''}`} role={item.status === 'error' ? 'alert' : undefined}>
                  {item.status === 'error' ? `Not added: ${item.error}` : `${RAW_STAGES[item.progress]?.label ?? 'Reading the RAW file'}…`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!rows.length && !pending.length && <p className="pe-note">Add RAW files, or select RAW photos in the workspace before opening this.</p>}

      <fieldset className="pe-group pe-segmented-field" disabled={running}>
        <legend>Save as</legend>
        <div className="pe-segmented pe-segmented--two" role="radiogroup" aria-label="Save as">
          {[['zip', 'One ZIP'], ['files', 'Separate files']].map(([value, label]) => (
            <label key={value} className="pe-segmented__option">
              <input type="radio" name="pe-convert-output" value={value} checked={mode === value} onChange={() => setMode(value)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="pe-batch-settings" disabled={running}>
        <label className="pe-check">
          <input type="checkbox" checked={autoExposure} onChange={(event) => setAutoExposure(event.target.checked)} />
          <span>Match the camera’s brightness <span className="pe-note">(applies each photo’s Auto Exposure suggestion where none is applied; undoable, and the Exposure slider is left alone)</span></span>
        </label>
        <ExportSettingsFields settings={settings} dispatch={dispatch} unsupportedFormats={unsupportedFormats} name="pe-convert-format" fixedFormat={CONVERT_FORMAT} />
      </fieldset>
      {unsupported && <p className="pe-note pe-note--error" role="alert">This browser cannot encode JPEG.</p>}
      {heavyOnPhone && <p className="pe-note pe-note--error" role="alert">This device may not have enough memory for full-size RAW conversions (phone browsers cap canvases at about 16.7 MP). Choose Long edge 4096 px or smaller, or convert on a computer.</p>}
      <p className="pe-note">Photos are converted one at a time in background workers, so the editor stays responsive; full-size files need several hundred MB each while they develop. The workspace holds up to 50 photos per batch.</p>
      {run?.outcome && (
        <p className="pe-note" role="status" data-convert-outcome>
          {run.outcome}
          {failed.length > 0 && run.mode === 'zip' ? ' Retried photos download as separate files with the same names.' : ''}
        </p>
      )}
    </Dialog>
  );
}
