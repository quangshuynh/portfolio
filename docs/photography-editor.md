# Photo editor (`/photography/editor`)

A public, local-first editor for JPEG, PNG, WebP and camera RAW (12 formats, see
[RAW compatibility](raw-compatibility.md)). No
account, no upload, no server: files are decoded, edited and exported in the
visitor's browser. Built in Interval 3 (light and colour), extended in Interval 4
(tone curves, HSL, `.cube` LUTs, presets), Interval 5 (RAW, see [RAW](#raw)) and
Interval 6 (three-exposure HDR, see [Merge HDR](#merge-hdr)), Interval 7 (Texture,
Clarity, Dehaze, sharpening and noise reduction, see [Detail](#detail)) and Interval 8
(multi-photo selection, sync, batch export and ZIP, 1:1 Detail inspection, see
[Batch editing](#batch-editing)) and Interval 10 (crop, rotation, flips, perspective, stretch
and resize, see [Geometry](#geometry-crop--transform)), Interval 11 (creative effects, looks and
text, see [Creative and text](#creative-and-text)) and Interval 12 (image, text and adjustment
layers with blend modes, see [Layers](#layers));
the original proposal is in
[photography-platform/editor-hdr-architecture.md](photography-platform/editor-hdr-architecture.md).
`/photography` links to it with a small "Edit a photo" text link (in-app
navigation).

## Mobile workspace

At 860 px and below, the canvas, contextual tool tray and Photos / Adjust / Export
navigation occupy separate grid rows. Choose a tool in Adjust; Close tools returns
to the picker and stops active brush/source-selection modes. Photos contains the
library and batch actions; the top-bar overflow contains comparison, fullscreen
and edit-document actions. The empty workspace shows import and a separate saved
settings notice. Chrome remains neutral dark in either site theme for colour judgement.
The viewport follows `visualViewport` height/offset (with `dvh` fallback), safe-area
insets, fullscreen changes and page restoration. Browser page zoom remains available.
Keyboard entry scrolls only the focused field's tray and temporarily hides zoom controls;
closing it restores the workspace without changing edits. Short landscape screens put
the tray beside the canvas. Mask and retouch strokes cancel on interruption; an extra
finger during a pinch cannot start a mask stroke.
`npm run check:editor:mobile` checks three engines at 320–1280 px, landscape, and a
mocked visual-viewport keyboard contract. Captures and timings stay in a temporary
directory (`EDITOR_MOBILE_OUTPUT` overrides it). These are not physical Safari tests.
The keyboard contract covers adjustment values, layer names, text, presets, watermark
values and export suffixes. Three export/tool-switch cycles report Chromium post-GC
JavaScript heap; GPU buffers and native decoder allocations are not included.

**iPhone 16e acceptance** (emulation is not Safari; only results from the phone count).

*Where:* the branch's Vercel preview (HTTPS, behind Vercel sign-in; the PR's deployment link) or,
once merged, `https://quanghuynh.com/photography/editor`. Both serve only the public build: no CMS,
no originals. Open Diagnostics → Copy and check `build` matches the commit under test. A LAN
`npm run preview -- --host 0.0.0.0` is plain HTTP, so Safari gives it no secure context
(no `crypto.subtle` or clipboard): use it only for layout.

| Area | Steps (portrait, then landscape where it matters) | Pass when |
| --- | --- | --- |
| Import | JPEG, then ARW/NEF/CR3 from Files; cancel one RAW mid-import, Retry it | stage and seconds show; cancel frees the row; retry imports |
| RAW | Camera Natural on; Auto Exposure on the Canon EOS R CR3; switch photos | a suggestion appears (≈ +0.7 EV on that sample is a reference, not a requirement) |
| Adjust | Exposure, white balance, HSL; undo/redo | preview follows the finger |
| Brush | New brush local adjustment → Exposure → paint at once; again after 2 s; 10 s of repeated strokes | the first point shows as fast as later ones; no hitch at stroke start |
| Touch | pinch, pan, rotate with a mask or retouch tool on; second finger mid-stroke | nothing extra is painted |
| Retouch | Spot Heal, Clone Stamp (Set source), Remove (Cancel, then fill) | repairs land where touched |
| Layers | select, Rename, Move up/down, hide, lock, delete; add Text (keyboard opens) | controls stay above the keyboard and toolbar |
| Export | watermark on; full-size export; save to Files and to Photos; three exports in a row | file opens; watermark as previewed |
| Recovery | background Safari 30 s and return; reload; rotate | edits and session survive; no reload loop |

Record: iOS and Safari version, URL and `build`, format and dimensions, pass/fail, steps for each
failure, Diagnostics text (no file names or pixels), whether Safari reloaded the page. Attach a
screen recording or saved edit JSON if shareable; never private originals.

## Layout of the code

| Path | Role |
| --- | --- |
| `src/editor/pipeline/spec.mjs` | **The rendering specification**: `deriveParams()` and the per-pixel reference (`processLinear`, `toneCurve`, `processDisplay`, `applyHsl`). |
| `src/editor/pipeline/curves.mjs`, `lut.mjs` | Curve validation and monotone interpolation; `.cube` parsing and tetrahedral sampling. |
| `src/editor/model/presets.mjs` | Preset schema, validation, built-in presets, apply rules. |
| `src/editor/model/recipes.mjs`, `recipeReference.mjs` | QuangEdit Recipes (Interval 14): schema, validation, copy, apply (replace/merge), saved library; the generated authoring reference. UI `ui/RecipeDialog.jsx`, `ui/RecipePanel.jsx`; batch plan `planRecipe` in `sync.mjs`. |
| `scripts/check-editor-recipes.mjs` | `npm run check:editor:recipes`: validation errors, review and Cancel, merge/replace keeping crop, text layer and mask, undo, copy/save/export/import, missing and wrong LUT, batch on PNG/JPEG/WebP with batch undo, PNG export against the Node reference, phones, CPU preview; genuine JPEG, ARW and merged HDR with `RECIPE_FIXTURE_DIR`. |
| `src/editor/pipeline/colorMath.mjs` | sRGB transfer, matrices, daylight locus, Bradford white balance. |
| `src/editor/pipeline/cpuRenderer.mjs` | Deterministic CPU renderer: tests, export, no-WebGL2 preview. |
| `src/editor/pipeline/geometry.mjs`, `warp.mjs` | Geometry: model, validation, transform order, crop constraints (`geometry.mjs`); inverse-mapped Catmull-Rom resampling and edge coverage (`warp.mjs`). UI: `ui/GeometryPanel.jsx`, `ui/CropOverlay.jsx`. |
| `src/editor/pipeline/creative.mjs`, `model/looks.mjs` | Creative stage (parameters, per-pixel reference, glow map, grain hash) and built-in looks. UI: `ui/CreativePanel.jsx`. |
| `src/editor/pipeline/digital.mjs`, `model/filters.mjs` | Digital effects (sensor colour, response, clipping, quantisation, noise, capture and JPEG, channel shift, soft focus) and the Filter Library catalogue, search and filter record. UI: `ui/FilterLibrary.jsx`, thumbnails `ui/filterThumbs.mjs`. |
| `scripts/check-editor-filters.mjs` | `npm run check:editor:filters`: library, thumbnails, search, switching latency, strength, compare, undo, PNG exports of digital filters against the Node reference, batch filter and ZIP, phones, CPU preview, 24 MP; genuine JPEG, ARW and merged HDR with `FILTER_FIXTURE_DIR`. |
| `src/editor/model/overlays.mjs`, `src/editor/text/` | Text fields (schema, validation) and their fonts, layout and drawing (`rasterizeTextLayer`). UI: `ui/TextPanel.jsx`. |
| `src/editor/model/layers.mjs`, `pipeline/blend.mjs`, `composite.mjs`, `layerTransform.mjs`, `compositeShader.mjs` | Layers (Interval 12): stack schema, limits, migration, operations; W3C blend modes; CPU compositor and its GLSL mirror; layer placement. Export orchestration `io/composeLayers.mjs`; UI `ui/LayersPanel.jsx`, `ui/LayerHandles.jsx`, preview rasters `ui/layerRasters.mjs`; parity page `dev/layerParity.html`. |
| `src/editor/model/masks.mjs`, `pipeline/mask.mjs` | Masks and local adjustments (Interval 13): schema, limits, editing helpers; per-pixel coverage and mask maps. UI `ui/MaskPanel.jsx`, `ui/MaskTool.jsx`; passes in `composite.mjs` (`localPasses`, `passMask`, Detail passes). |
| `src/editor/segment/` | Intelligent selections (Interval 23): models, worker, analysis and refinement, selection grids; UI `ui/useSelections.js`. See [Intelligent selections](#intelligent-selections). |
| `scripts/check-editor-masks.mjs` | `npm run check:editor:masks`: masked-pass parity, the Masks panel and on-photo tools, PNG exports against the Node reference (with geometry and masked layers), save and reopen, phones, CPU preview, 24 MP; genuine ARW and merged HDR with `MASK_FIXTURE_DIR`. |
| `scripts/check-editor-layer-masks.mjs` | `npm run check:editor:layer-masks`: the subject-extraction workflow on an image layer (selection of its own image, refinement, transforms, Object tap, clipped Detail adjustment), PNG export against the Node reference, preview vs export, save and reopen; genuine RAW layers with `LAYER_MASK_RAW_DIR`. |
| `scripts/check-editor-layers.mjs` | `npm run check:editor:layers`: GPU/CPU and canvas parity of every blend mode, the Layers panel flow, PNG exports against the Node reference, text placement, reload and reconnect, batch ZIP, phones, CPU preview, 24 MP; genuine JPEG/RAW layers over RAW and over merged HDR with `LAYER_FIXTURE_DIR`. |
| `scripts/check-editor-creative.mjs` | `npm run check:editor:creative`: looks and effects, PNG exports against the Node reference, text placement in preview and exports, paste and ZIP, phones, CPU preview, 24 MP; genuine ARW and merged HDR with `CREATIVE_FIXTURE_DIR`. |
| `scripts/check-editor-geometry.mjs` | `npm run check:editor:geometry`: crop tool (pointer, touch, keyboard), PNG exports against the Node reference, batch resize, 24 MP timing; genuine ARW and merged HDR with `GEOMETRY_FIXTURE_DIR`. |
| `src/editor/pipeline/detail.mjs`, `detailRenderer.mjs` | Detail stage (spatial filters, guide) and the tiled renderer used by the Detail preview and every export with Detail. |
| `src/editor/pipeline/detailRegion.mjs`, `ui/InspectView.jsx` | 1:1 Detail inspection: crop and region maths, region render equal to the export. |
| `src/editor/io/detailPool.mjs` | Detail exports rendered in bands on several render workers. |
| `src/editor/model/sync.mjs` | Batch plans: sync groups and compatibility, paste, presets, LUTs and reset on several photos. Selection and batch undo are in `editorState.mjs`. |
| `src/editor/batch/` | Batch export: queue (`exportBatch`), names (`batchNames`), ZIP parts (`zipArchive`, client-zip). |
| `scripts/check-editor-batch.mjs`, `check-editor-raw-stability.mjs` | `npm run check:editor:batch` (batch flow, ZIP integrity, genuine ARW with `BATCH_FIXTURE_DIR`); `npm run check:editor:raw-stability` (WebKit LibRaw crash regression check; fails on any crash). |
| `scripts/check-editor-memory.mjs` | `npm run check:editor:memory`: identical cycles (`MEMORY_CYCLES`, default two) of the heavy workflows (import, switching, RAW exports, HDR merge and cancel, ZIP cancel and retry, remove all) with genuine files from `MEMORY_FIXTURE_DIR`; working set, page heap and live workers after each step (Chromium, Windows). |
| `src/editor/pipeline/shader.mjs`, `glRenderer.mjs` | WebGL2 preview: GLSL mirror of `spec.mjs`, constants injected from it. |
| `src/editor/model/` | Adjustment registry, bounded undo history, reducer, edit document. |
| `src/editor/io/` | Header parsing, limits and filenames, decoding (Adobe RGB camera JPEGs: `adobeRgb.mjs`), the image worker. |
| `src/editor/ui/` | React workspace (`EditorApp`, `Viewer`, panels) and `editor.css`. |
| `src/editor/dev/parity.html` | Dev-server-only GPU/CPU parity harness (not a build input). |
| `scripts/check-editor-browser.mjs` | `npm run check:editor`: end-to-end check in Chromium. |
| `scripts/check-editor-engines.mjs` | `npm run check:editor:engines`: the same flow in WebKit, mobile Chromium and Firefox, with forced fallbacks. |
| `scripts/photo-fixtures.mjs` | Photographs for benchmarks and browser checks, read from a fixed commit, so that gallery changes never move their measurements. |
| `src/editor/io/diagnostics.mjs` | Local capability report and startup failures (Diagnostics panel, `window.__photoEditorDiagnostics`). |
| `src/editor/raw/` | RAW: format sniffing, LibRaw wrapper (`rawDecoder`), colour math (`rawColor`), worker tasks, job queue and export (`rawClient`). |
| `src/editor/hdr/` | Merge HDR: bracket metadata and validation, registration (`hdrAlign`), radiance merge, ghost masks and exposure fusion (`hdrMerge`), worker tasks, page orchestration and export (`hdrClient`), document form (`hdrSource`). |
| `scripts/check-editor-hdr.mjs` | `npm run check:editor:hdr`: HDR parity, Merge HDR flow and exports in Chromium, Firefox and WebKit; genuine A7 III files with `HDR_FIXTURE_DIR`. |
| `scripts/check-editor-detail.mjs` | `npm run check:editor:detail`: Detail controls, preview, PNG export and 1:1 inspection against the Node reference, 24 MP export timing, iPhone emulation; a genuine ARW with `DETAIL_FIXTURE_DIR`. |
| `scripts/check-editor-raw.mjs` | `npm run check:editor:raw`: RAW parity, import, white balance, exports in Chromium, Firefox and WebKit, and a night photo in its saved and the current Camera Natural version; genuine ARW with `RAW_FIXTURE_DIR`. |
| `scripts/check-editor-raw-convert.mjs` | `npm run check:editor:raw-convert`: RAW to JPG with genuine files in `RAW_CONVERT_DIR` (see [RAW to JPG](#raw-to-jpg)). |
| `public/photography/third-party-notices.txt` | Licence notices for the RAW decoder, linked from the inspector. |

The route is `EDITOR_ROUTE` in `src/seo/site.mjs`: its own static HTML,
`noindex`, kept out of `ROUTES` and the sitemap until the owner decides to
index it, with a CSP meta tag (`connect-src 'self'`, inline scripts by hash).
The page is a lazy chunk; the gallery and homepage never load editor code
(tested in `src/seo/build.test.js`). On Vercel, `/assets/*` (every file content-hashed,
tested) is served `public, max-age=31536000, immutable`, so repeat visits do not
revalidate the editor chunks, workers or the 1.4 MB LibRaw wasm; the HTML pages keep
`max-age=0, must-revalidate`. Workers and wasm are served as `application/javascript` and
`application/wasm` (checked on production).

Touch screens (`pointer: coarse`) get 44 px buttons and a larger slider thumb; export
progress announces stage changes only (the percentage is on the progress bar).

## Commands

Checks and benchmarks for the editor, RAW files and QuangEdit in the CMS. `npm test` and CI run
none of them: run the ones for the part you change. `check:editor:selection` and
`bench:selection` are described in [Intelligent selections](#intelligent-selections).

| Command | Network | What it does |
| --- | --- | --- |
| `npm run check:editor:mobile` | no | Real editor layouts at 320–1280 px, phone landscape, mocked keyboard viewports for editing/export fields, repeated exports and viewport restoration in Chromium, Firefox and WebKit with phone emulation. Prints timings (including automation overhead) and Chromium post-GC JS heap. Screenshots: temporary directory or `EDITOR_MOBILE_OUTPUT`. Limit reruns with comma-separated `EDITOR_MOBILE_WIDTHS` / `EDITOR_MOBILE_ENGINES`. Requires Playwright browsers; does not test native keyboards or total device memory. |
| `npm run check:editor` | no | Builds the site and checks the photo editor end to end in a local Playwright Chromium: GPU/CPU parity, import, export, memory |
| `npm run check:editor:raw` | no | Builds the site and checks RAW in Playwright Chromium, Firefox and WebKit (plus iPhone emulation and no WebGL2): RAW GPU/CPU parity, synthetic DNG import, unsupported and damaged files, white balance, exports against the Node reference, `-quangedit` names, a night photo in its saved and the current Camera Natural version. With `RAW_FIXTURE_DIR` (folder with `DSC09420.ARW`) also a genuine ARW import and full-size export with timings and memory; `NEF_FIXTURE_DIR` (folder with `_DSC0051.NEF`) a genuine Nikon NEF with exposure, crop and watermark exported at full size. RAW camera files are never committed; both variables also enable `src/editor/raw/rawFixtures.test.js` in `npm test` |
| `npm run check:editor:hdr` | no | Builds the site and checks Merge HDR in Playwright Chromium, Firefox and WebKit (plus iPhone emulation and no WebGL2): HDR GPU/CPU parity, bracket validation, roles from EXIF, merge, tone controls, export against the Node reference, cancellation, exposure fusion, saved edits. With `HDR_FIXTURE_DIR` (folder with the A7 III `_DSC9015–9017.ARW` DRO set) also the refusal of that set and full-size timings and memory; the same variable enables `src/editor/hdr/hdrFixtures.test.js` in `npm test`. `HDR_BRACKET_DIR` (a genuine three-file bracket, e.g. DSC09640–09642) adds a full-size merge and export; `HDR_BRACKET_DIR` and `HDR_AUTO_ISO_DIR` also enable their cases in `hdrFixtures.test.js` |
| `npm run check:editor:detail` | no | Builds the site and checks the Detail section in Playwright Chromium, Firefox and WebKit (plus iPhone emulation and no WebGL2): controls, draft/final preview, compare, PNG export against the Node reference, 24 MP export timing and memory. With `DETAIL_FIXTURE_DIR` (folder with one `.ARW`) also a genuine RAW |
| `npm run check:editor:creative` | no | Builds the site and checks the Creative and Text sections in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation (touch) and without WebGL2: a look and every effect, PNG exports against the Node reference (also with geometry), text added, bold and italic faces drawn at their weight with the same advances in every engine, dragged and rotated with its placement compared between the preview and two export sizes, paste without text and a ZIP equal to the single export, 24 MP timing and memory. With `CREATIVE_FIXTURE_DIR` (three Sony `.ARW` of one scene) also a genuine RAW, a merged HDR with bloom and halation, and cancelled exports. `CHECK_GPU=1` runs Chromium on the machine's GPU |
| `npm run check:editor:filters` | no | Builds the site and checks the Filter Library in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: thumbnails, search, categories, favourites, switching latency, strength, Compare, undo, PNG exports of the digital filters (also with geometry and transparency) against the Node reference, a batch filter and a ZIP, 24 MP timing and memory. With `FILTER_FIXTURE_DIR` (genuine Sony `.ARW` and `.JPG`; three ARWs for HDR) also genuine JPEG, RAW and merged HDR exports. `CHECK_GPU=1` runs Chromium on the machine's GPU |
| `npm run check:editor:layer-masks` | no | Interval 24.1 workflow on a production build (Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation, no WebGL2): a car photo as an image layer masked by Select Subject on its own image, edge-refined (Refine edge on, off, on), a Recover detail stroke over a thin antenna, transformed, Select Object tap, clipped Detail adjustment; PNG export equal to the Node reference (refined there too), preview vs export, save and reopen, timings. `LAYER_MASK_RUNS=chromium,…` limits runs; `LAYER_MASK_RAW_DIR` adds genuine RAW layers (Chromium) |
| `npm run check:editor:recover` | no | Recover Detail on a genuine RAW image layer (Chromium): Subject, strokes over a missed mast, changes only under the stroke, overlapping edits, undo/redo, tool and layer switching, a cancelled export, version 20 save and a fresh reopen with an identical export, a version 19 document. `RECOVER_RAW` (default the harbour ORF sample among the RAW fixtures), `RECOVER_MAIN_ROOT` (a built checkout of main: the version 19 document must render identically there) |
| `npm run bench:refine -- <dir> <originalsDir> name …` | no | Edge refinement quality and speed (Interval 24.2): the stored grid vs the refined map at full resolution, against exact alpha (synthetic scenes) or reviewed references; fixtures from `scripts/refine-bench/` (`synth.mjs`, `coarse.mjs`, `gtcoarse.mjs`, `refs.mjs`), kept outside the repository. `CROPS=1` writes before/after crops; `scripts/refine-bench/recover.mjs <dir> scene …` compares Recover detail with the Add brush and automatic recovery |
| `npm run check:editor:layers` | no | Layer compositing parity (WebGL2 vs CPU and vs the browser's canvas blend modes, on the dev server), then a production build in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: image, text and adjustment layers from the Layers panel, blend, opacity, transform, reorder, drag, undo, PNG exports against the Node reference, reload and reconnect, batch ZIP, 24 MP timing and memory. With `LAYER_FIXTURE_DIR` (genuine Sony `.ARW` and `.JPG`; three ARWs for HDR) also layers over RAW and merged HDR. `CHECK_GPU=1` runs Chromium on the machine's GPU; `LAYER_RUNS=chromium,…` limits runs |
| `npm run check:editor:masks` | no | Masked-pass parity (WebGL2 vs CPU, dev server), then a production build in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: local adjustments from the Masks panel (gradient dragged while zoomed, brush, radial with Clarity), undo, PNG exports against the Node reference, save/reload/reopen, geometry with masked adjustment and image layers, overlay and keys, touch painting and phone layout, 24 MP timing and memory (Chromium: exact PNG, so no band seams). With `MASK_FIXTURE_DIR` (genuine Sony `.ARW`; three for HDR) also RAW exports with unchanged pixels outside the masks, a masked text layer and a merged HDR with a local gradient. `MASK_RUNS=chromium,…` limits runs |
| `npm run check:editor:brush` | no | Builds the site and paints a brush stroke on a 24 MP photo from inside the page (one move per frame) in Playwright Chromium, without WebGL2, iPhone 13 (WebKit) and Pixel 7 emulation: hovering with real mouse input first (input → frame showing the brush outline, p50/p95; fails if hovering draws the preview), then input → draw latency and frame intervals (p50/p95), long animation frames, overlay drawn incrementally equal to a full redraw, one undo step per stroke. `CHECK_GPU=1` uses the real GPU in Chromium (otherwise SwiftShader); `BRUSH_FIXTURE_DIR` adds a genuine JPEG; `BRUSH_PROFILE=1` prints the CPU profile; `BRUSH_STRICT=1` fails when the median exceeds `BRUSH_MAX_MAIN_MS` (40). `BRUSH_RUNS=chromium,…` limits runs. Also reports the first point (pointerdown → first composited frame) and, on touch runs, pinches with the brush on (zooms, paints nothing). `BRUSH_LOCAL=clarity` paints a local Clarity instead of exposure, twice, and reports how many moves showed it and release → final; `BRUSH_PAUSE_MS` (500) is the pause before painting. `BRUSH_GL_TRACE=1` times each draw by pass (`=all`: every WebGL call) with a 1×1 `readPixels` sync (headless SwiftShader returns from `gl.finish()` early); `BRUSH_CHROME_TRACE=file.json` writes a Chromium performance trace of the stroke |
| `npm run check:editor:watermark` | no | Builds the site and checks the HUYNH watermark in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: preview box against the export layout, PNG unchanged outside the mark and border at the exact blend, auto colour (charcoal on bright, white on dark), undo/redo, square crop, JPEG and WebP, Sync and ZIP with and without watermarks, text positions across engines, 24 MP export time and the watermark step itself. `WATERMARK_FIXTURE_DIR` (Sony `.ARW`) adds a RAW export; `WATERMARK_OUT` keeps the files; `EDITOR_ENGINES=chromium,…` limits runs |
| `npm run check:editor:retouch` | no | Builds the site and checks Remove, Spot Heal and Clone Stamp in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: heal by click or tap, clone with Alt-click or Set source, a removal filled in the background and a source area, undo/redo, PNG export equal to the Node reference, a 90° turn, save/reload/reopen, 24 MP timing; on the phone emulations a touch step (a pinch drops the stroke, a finger landing again mid-pinch paints nothing, a tool change drops a stroke, Pan moves the photo, Set source taken where the finger lifts, 44 px controls, no page scroll). `RETOUCH_RAW_DIR` (a Sony .ARW and a Nikon .NEF) adds genuine full-size exports changed only inside the repairs and a batch ZIP of both; `RETOUCH_HDR_DIR` (one three-frame RAW bracket) merges it in Chromium and Firefox, then heals, clones, removes (overlapping, one cancelled), applies grading, sharpening, a local mask, the watermark, crop, straighten and perspective through a v13 document and checks full-size exports and preview against export; `CHECK_GPU=1` times Chromium on the real GPU |
| `npm run bench:remove` | no | Remove quality and speed against a baseline revision (`--baseline <ref>`, default `4357bd3`, Interval 19 merged): synthetic and portfolio-photo scenes in three groups (regression, hard, structure: lane markings, railings, building edges, wires, crossings, curves, tiles, irregular masks), 3 seeds each (colour error, low-frequency colour, continuity and false edges inside the object, structure, sharpness, seam, repetition, object leak), 24 MP fill time and peak memory per radius. Writes report.json and side-by-side PNGs to `--out` (default: a temp folder); never commit them |
| `npm run check:editor:recipes` | no | Builds the site and checks QuangEdit Recipes in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: invalid JSON errors, review and Cancel, merge and replace keeping crop, text layer and mask, undo/redo, Copy settings (clipboard or fallback), save/export/import, missing and wrong LUT, batch on PNG, JPEG and WebP with batch undo, PNG export against the Node reference, phone layout, no network requests. With `RECIPE_FIXTURE_DIR` (genuine Sony `.ARW` and `.JPG`; three ARW for HDR) also genuine JPEG/RAW and a merged HDR. `RECIPE_RUNS=chromium,…` limits runs |
| `npm run recipe:reference` | no | Prints the QuangEdit Recipe authoring reference (same text as the editor's Recipe instructions) |
| `npm run check:editor:geometry` | no | Builds the site and checks Crop & Transform in Playwright Chromium, Firefox and WebKit (plus iPhone emulation with touch and no WebGL2): crop by pointer and keyboard, Cancel/Apply, straighten, ratio, flip, perspective, zoom on the output grid, PNG exports (with and without Detail) against the Node reference, a batch ZIP with resize, 24 MP timing and memory. With `GEOMETRY_FIXTURE_DIR` (three Sony `.ARW` of one scene) also a genuine RAW (1:1 and export) and, in Chromium, a merged HDR export |
| `npm run check:editor:batch` | no | Builds the site and checks batch editing in Playwright Chromium, Firefox, WebKit and iPhone/Pixel emulation: selection (click, Ctrl/Cmd, Shift, select all, touch mode), copy/paste and batch undo, Sync, presets, Export selected as a ZIP (entries, CRC, sizes) and as files, custom names, cancel and retry, repeated batches with memory. With `BATCH_FIXTURE_DIR` (three Sony `.ARW`, e.g. a bracket) also the genuine RAW and merged HDR flow in Chromium; `BATCH_OUT` keeps results and downloads |
| `npm run check:raw:compat` | no | RAW compatibility matrix in Node with the editor's own decoder and worker handlers: identification, LibRaw metadata, half and full decode timings and wasm heap, white balance re-application, colour against the embedded JPEG, full-size export with a representative edit. Needs `RAW_COMPAT_DIR` (genuine RAW files, never committed); `RAW_COMPAT_ONLY` (regex), `RAW_COMPAT_OUT` (JSON). Results: `docs/raw-compatibility.md` |
| `npm run check:editor:raw-formats` | no | Every file in `RAW_COMPAT_DIR` in the production editor: import and refusals, a v13 document (tone, HSL, curve, grading, Detail, white balance, crop, mask, heal, watermark), full-size and watermark exports, mixed-format ZIP, cancel and retry, save and reopen. Chromium and Firefox; `RAW_WEBKIT_GENUINE=1` adds WebKit and iPhone emulation; `EDITOR_ENGINES`, `RAW_FORMATS_OUT` |
| `npm run check:editor:raw-convert` | no | RAW to JPG with every file in `RAW_CONVERT_DIR` (genuine RAW files; a non-RAW file and refused formats are checked for their messages): add through the dialog, convert all at full size with Auto Exposure into one ZIP, check each JPEG's size, camera EXIF, Orientation 1 and no GPS, the longest frame gap, then one file at Long edge 2048 as a separate file. Chromium and Firefox (`EDITOR_ENGINES`); `CHECK_GPU=1` uses the GPU in Chromium; `RAW_CONVERT_OUT` saves the report |
| `npm run check:editor:raw-stability` | no | Regression check for the Playwright WebKit LibRaw crash (one-decoder pattern fixed in Interval 9; HDR exports from RAW still crash in WebKit) with the production RAW worker: fresh or reused workers, one or two at once, half or full decodes, desktop or iPhone emulation, each failure classified; exits non-zero on any failure (two decoders at once still crash, the editor runs one). Needs `RAW_STABILITY_DIR` (Sony `.ARW` files); `TRIALS`, `JOBS`, `SCENARIOS`, `ENGINES`, `OUT` |
| `npm run check:editor:raw-reliability` | no | Builds the site and checks the RAW watchdog with simulated stalled workers: a decoder that never starts while hidden then visible (stopped with Retry), Cancel then Retry, a preview whose decoder goes silent (Try again), five import/remove cycles with every RAW worker ended, sustained memory per cycle. `RAW_RELIABILITY_DIR` adds genuine RAW files (per-stage timings, wasm heap). Runs Chromium desktop, iPhone 13 and Pixel 7 emulation, Playwright WebKit (iPhone 13) and Firefox; uninstalled engines are reported as not run. `RAW_RELIABILITY_RUNS`, `RAW_RELIABILITY_STEPS` (`never,cancel,preview,five,sustained,genuine`), `RAW_RELIABILITY_SKIP_BUILD=1`, `RAW_RELIABILITY_OUT`, `RAW_RELIABILITY_CYCLES` (sustained cycles, default 3). Not Safari on iOS. |
| `npm run check:editor:sustained` | no | Builds the site and runs one long session per engine (Chromium, iPhone 13 WebKit and Pixel 7 emulation): per photo import, Camera Natural and Auto Exposure (RAW), Exposure with undo/redo, crop, brush mask, heal, remove, text layer and watermark through Save/load edits, full-size JPEG export (preview must agree), reload restoring the same edits and exporting identical pixels, removal; stuck indicators and memory between photos. `SUSTAINED_DIR` adds one genuine RAW per format (up to four); `SUSTAINED_RUNS`, `SUSTAINED_SKIP_BUILD=1`. Not Safari on iOS. |
| `npm run check:editor:memory` | no | Identical cycles of the heavy editor workflows in Chromium with genuine files; records the test browser's working set and private memory per process type (browser, renderer, GPU), page heap, live ArrayBuffers, canvases, ImageBitmaps and workers after each step, a 250 ms timeline per step, and fails on growth between the last two cycles or leftover workers. Needs `MEMORY_FIXTURE_DIR` (three `.ARW` of a bracket and a `.JPG`); `MEMORY_CYCLES` (2), `MEMORY_REPEATS`, `MEMORY_OUT`, `MEMORY_GROWTH_LIMIT_MB`, `CHECK_GPU=1`, `MEMORY_SKIP_BUILD=1` |
| `npm run check:editor:engines` | no | Builds the site and runs the editor flow (load, import, adjust, compare, export, an Adobe RGB camera JPEG) in Playwright WebKit (iPhone emulation and desktop), mobile Chromium and Firefox, plus no-WebGL2 and no-worker fallbacks. First run `npx playwright install webkit firefox chromium` |
| `npm run check:cms:editor` | no | Starts the CMS (offline, temporary workspace, no GitHub call; branches only in a temporary clone) and checks QuangEdit in the CMS in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: open from the details panel, saved treatment restored, recipe merged keeping mask and rotation, save, full-resolution render, review and approve, a published photograph's limitation and queued image, the Watermark view (preference, bulk staging of one photo through the queue, resume of a stopped run reporting it unchanged, explicit approval, the mark only inside its box, preference kept after remove-approved), phone layout, no request leaving 127.0.0.1. With `CMS_EDITOR_FIXTURE_DIR` (three Sony `.ARW`) Chromium also attaches and renders a RAW and a merged HDR, then runs the HDR watermark workflow on a published photograph: retouching and adjustments, an automatic draft cancelled mid-merge and resumed, a redraft after a retouch change, approval, and a publication dry run in a temporary clone (no camera file in its commit). `CMS_RAW_FORMATS_DIR` (other cameras, e.g. the RAW compatibility samples) adds one attach, full-size render and reopen per validated format plus a refused SRF. `CMS_EDITOR_RUNS=chromium,…` limits runs |

## Pipeline

Linear sRGB (Rec.709 primaries, D65), float64 on the CPU and highp float32 on
the GPU, in this fixed order:

| Step | Control (range) | Operation |
| --- | --- | --- |
| Decode | – | sRGB EOTF on 8-bit values. |
| White balance | Temperature, Tint (±100) | Bradford adaptation from an assumed illuminant to the neutral one. Temperature moves it 0.75 mired per unit along the CIE daylight locus; tint moves it 0.0002 Duv per unit. Exactly the identity at 0/0. |
| Exposure | ±5 EV | × 2^EV. |
| Tone | Contrast, Highlights, Shadows, Whites, Blacks (±100) | Applied to luminance in the sRGB-encoded domain `p`, then to RGB as a ratio, so hue is kept. Contrast blends toward a power S-curve through middle grey (0.18 linear); highlights/shadows add `x⁵(1−x)` / `x(1−x)⁵` bumps (black and white stay fixed); whites scale `x(1 + k·x²)`; blacks offset `k(1−x)²`. Strengths in `TONE_LIMITS` keep every curve monotonic (tested). |
| Vibrance | ±100 | Saturation about luminance, weighted by `1 − chroma`. |
| Saturation | ±100 | Scales the distance from luminance; −100 is grey. |
| Range fit | – | Out-of-range colours move toward their own luminance instead of clipping channels independently. |
| Encode | – | sRGB OETF. |
| Detail | Texture, Clarity, Dehaze (±100); Sharpening, Luminance and Color noise reduction (0–100) | Spatial, on the encoded values; see [Detail](#detail). |
| Tone curves | Master RGB, then Red, Green, Blue: 2–16 integer points on 0–255 | On encoded values. Monotone cubic (Fritsch–Carlson/PCHIP slopes): passes through every point, never overshoots, flat beyond the first and last point. Points stay ordered and distinct. Both renderers sample the same 1024-entry table linearly. |
| HSL | Hue, Saturation, Luminance (±100) for Red 0°, Orange 30°, Yellow 60°, Green 120°, Aqua 180°, Blue 240°, Purple 270°, Magenta 300° | Range weights from the HSV hue of the encoded pixel, blended between neighbouring centres with a raised cosine (sums to 1, no hard edges). Hue turns ±30° on the HSV wheel at constant luminance; saturation scales chroma about luminance in linear light; luminance is up to ±1 EV × the pixel's HSV saturation. Greys and untouched ranges are returned exactly. Then range fit. |
| 3D LUT | Intensity 0–100% | Encoded RGB mapped through `DOMAIN_MIN`…`DOMAIN_MAX` to the grid, tetrahedral interpolation, output clamped to 0–1, mixed with the input by intensity. |
| Creative | Looks, bleach bypass, film, grain, glow, vignette, colour grading | See [Creative and text](#creative-and-text). Glow, vignette and grain depend on the position in the output frame. |
| Quantise | – | Rounded to 8 bits. |

Each stage after Encode runs only when it changes something, so neutral
settings reproduce the source bit for bit and Interval 3 edits render exactly
as before (locked fixture in `pipeline.test.js`; a second one in
`advanced.test.js` locks every stage together; update them only on purpose).
The CPU renderer tabulates tone mapping and the transfer functions (within
1e-6) and is tested to stay within one code value of the exact spec.

**LUT colour assumptions.** A LUT receives the editor's sRGB-encoded,
display-referred RGB after every other adjustment, and its output is read as
sRGB. That suits "look" LUTs made for Rec.709/sRGB material. LUTs that expect
camera log (S-Log3, LogC), linear or Rec.2020 input will not look as intended;
the editor cannot tell what a LUT was built for and does not claim colorimetric
accuracy.

**Limits of 8-bit sources.** Input is 8-bit and display-referred. Highlights
can compress bright tones that still hold detail, but clipped areas stay
clipped: there is nothing to recover in a JPEG. Strong pushes can show banding
that was hidden in the source. Shadows lift noise and JPEG artefacts.

## RAW

RAW files (Sony ARW and SR2, Nikon NEF and NRW, Canon CR2, CR3 and CRW, Fujifilm RAF
including X-Trans, Panasonic RW2, Olympus/OM System ORF, Pentax PEF and DNG; per-camera
results in [raw-compatibility.md](raw-compatibility.md)) are developed from their sensor data with LibRaw 0.22.1
(`libraw-wasm` 1.6.0, pinned). The embedded camera JPEG is never used: not as the
preview, thumbnail, "before" image or export. Nothing is uploaded.

**Supported, with evidence:** Sony A7 III uncompressed 14-bit and 12-bit ARW
(genuine files: `rawFixtures.test.js` with `RAW_FIXTURE_DIR`, and the browser
check); uncompressed 16-bit Bayer DNG (synthetic DNGs written by the tests, decoded
by the real LibRaw build). Validated in Interval 0 only: A6400 lossy ARW.
Nikon D3100 12-bit lossless-compressed NEF (genuine files: `rawFixtures.test.js`
with `NEF_FIXTURE_DIR`, and the browser check in Chromium, Firefox and WebKit:
full-size export with exposure, crop and watermark). LibRaw reads no lens name
from D3100 maker notes (left empty). A neutral NEF development is 0.4–0.9 EV darker
than Nikon's in-camera JPEG (its tone curve and Active D-Lighting); white balance
on neutral tones agrees.
Interval 21 validated 19 more genuine files from 18 cameras (Canon, Fujifilm, Nikon,
Sony, Panasonic, OM System/Olympus, Pentax, Ricoh, DJI, Apple, OPPO): see
[raw-compatibility.md](raw-compatibility.md). **Refused with a reason:** Sony SRF (four-colour
sensor), Nikon High Efficiency NEF (TicoRAW, not in open-source LibRaw), and recognised
formats without a genuine sample (Samsung SRW, Sigma X3F, Minolta MRW, Hasselblad 3FR,
Phase One IIQ, Leica RWL, Kodak DCR). A file without colour data is refused rather than
developed with wrong colour. A half-size import rounds an odd sensor width down (DSC-R1:
3925 to 3924 px); full decodes are cropped to that size, never resampled.

**Order of operations**

| # | Stage | Where |
| --- | --- | --- |
| 1–5 | Sensor decode, black-level subtraction, white-level normalisation, AHD demosaic (previews: half size, each 2×2 block one pixel), as-shot white balance normalised by the largest multiplier so nothing clips | LibRaw in a worker; 16-bit linear camera RGB (`DECODE_SETTINGS`) |
| 6 | White balance: per-channel gain from as shot to the chosen multipliers, then LibRaw's clip at the sensor white | `developRaw`, both renderers |
| 7 | Camera RGB → linear sRGB (Rec.709, D65) with LibRaw's `rgb_cam` (the camera's Adobe-derived D65 matrix, or a DNG's own ColorMatrix) | `developRaw` |
| 8 | Relative white balance, exposure (plus the profile's baseline), Camera Natural colour and tone or RAW highlight rolloff, tone, vibrance, saturation, range fit | `processLinear` |
| 9 | sRGB encode, tone curves, HSL, LUT | `processDisplay` |
| 10–11 | 8-bit quantisation; canvas encoding | renderer; page |

Re-applying white balance after LibRaw equals decoding with those multipliers:
within 4–6/65535 on half-size decodes of both A7 III files and on synthetic DNG
interiors. With the full AHD demosaic it differs only near hard edges, because AHD
interpolates with the balance it is given. Preview and export use the same method.

**White balance** (RAW section): As shot (shown as the equivalent kelvin and tint),
Daylight (5500 K, CIE D55), or Custom temperature 2000–12000 K and tint ±150
(0.0002 Duv per unit; positive is magenta). Kelvin to multipliers goes through the
camera's XYZ→camera matrix and the Planckian locus, and reproduces LibRaw's own
daylight multipliers to three decimals. No Auto: grey-world averaging is not
accurate enough to offer. The Color panel's Temperature and Tint remain a relative
shift after development, as for JPEGs, so presets behave the same on every format;
presets never change RAW white balance.

**Rendering profiles** (`raw/rawProfiles.mjs`, `raw.profile` in the settings, RAW panel
"Profile"). Interval 22 found no decoder error behind dark RAW renders: black and white
levels, white balance and matrices check out (clipped areas reach exactly 1.0), but
linear sensor values were shown with no scene-to-display rendering, and cameras keep
2–3.5 stops of headroom above middle grey. DNG BaselineExposure was also ignored.

| Profile | Exposure added | Curve | Used for |
| --- | --- | --- | --- |
| Camera Natural | +1.35 EV + DNG BaselineExposure | Toe (luminance^1.25 about 18% grey), extended-Reinhard shoulder pinned to the sensor white | New RAW imports |
| Linear / Neutral | DNG BaselineExposure | None (highlight rolloff only when exposure pushes white past 1) | Technical editing |
| Legacy | None | None | Edits saved before document version 14; shown in the list only for them |

The curve acts on luminance (hue kept; out-of-gamut colours fitted toward luminance; version 3
below differs for night scenes and strong reds), after Exposure and before the tone sliders,
curves and everything else. The profile's
baseline is never written into the Exposure slider. Positive Exposure moves the shoulder
with the sensor white, so highlights roll into white instead of clipping. Constants were
fitted to the tone response (camera luminance against our linear development) of 19
camera models: 34 Nikon D3100 NEF+JPEG pairs, 24 A7 III frames and one embedded preview
per other camera; RMS 7.8 L* across all, ≤ 4 L* for D3100, A7 III, X100V and OM-1. The
fitted toe contrast (1.37) was lowered to 1.25 so shadows are not crushed. Merged HDR photos
keep their own tone stage. Reset, Before and Original keep the photo's profile; recipes and
presets leave it out; Sync's RAW group copies it (not Auto Exposure). Results per camera:
[raw-compatibility.md](raw-compatibility.md).

**Camera Natural version 2** (Interval 22.1; `raw.profileVersion`). Measured on
120 photographs with camera references, the remaining brightness differences are a per-camera
exposure calibration, not the curve: the offset that aligns the curve with a camera's tone
response is stable within a model (D3100 −0.30 EV, MAD 0.10 over 62 NEF+JPEG pairs; A7 III
+0.25 EV, MAD 0.30, 27 frames; A6400 +0.10) and follows sensor generation across models
(cameras before about 2012 −0.5 to −0.7, 2016+ full frame +0.2 to +0.8). The global baseline
is already centred (median model offset +0.05 EV), and a more camera-like toe (1.45) would
lower the error only from 4.2 to 3.3 L*. So version 2 keeps the curve and adds the calibration
for the two models with that evidence (`CAMERA_CALIBRATION`); single-sample models get none.
Auto Exposure covers the rest per photo.

**Camera Natural version 3** (December 2026, new imports). Edits keep the version they were saved
with; the Profile menu offers them the current one. Measured on 2,434 RAW+JPEG pairs (A7 III, A6400,
D3100), version 2 with Auto Exposure had two faults:

- **Night photos too dark.** Cameras' own curves are steeper: in A7 III night photos the middle and
  bright tones matched version 2, but the camera's shadows were 5–8 L* deeper. Auto Exposure matched
  the preview's median, which lies in those shadows, and so darkened three quarters of these photos,
  by up to 1.5 EV.
- **Strong reds and oranges dull or pink.** Cameras apply that curve to each colour channel, so a
  bright red clips to a strong red. Version 2 applied a soft curve to luminance and then pulled
  colours that no longer fit toward grey, which turns red pink. The one daylight colour matrix also
  leaves orange lamps too yellow.

So version 3 (`CAMERA_LOOK`) gives night scenes (EV100 8 and below, fading out by 10; an unknown
exposure counts as day) a steeper curve, contrast 1.6: on luminance for greys, on each channel for
colours. By day only reds and oranges of at least 85 % saturation get it. In these colours, where
blue is below green, 10 % of the difference is taken off green in daylight, up to 24 % under warm
lamps. Other daylight colours are unchanged: at the same exposure the median daylight photo differs
from version 2 by 0.001 ΔE, 99 % by less than 0.9.

Median per photo against the camera's JPEG, version 2 with the earlier Auto Exposure → version 3 with
the current one (day from EV100 10; brightness is of the part that is not black or clipped):

| Photos | Brightness, EV | Within 0.3 EV | Whole frame, ΔE | Strong reds and oranges, ΔE |
| --- | --- | --- | --- | --- |
| A7 III night (314) | −0.40 → +0.10 | 45 → 93 % | 4.8 → 3.7 | 18.1 → 5.9 |
| A7 III dusk (143) | −0.20 → −0.10 | 76 → 87 % | 6.4 → 5.8 | 15.2 → 13.1 |
| A7 III day (884) | −0.15 → −0.10 | 83 → 87 % | 6.6 → 6.6 | 14.3 → 9.9 |
| A6400 night (128) | −0.20 → −0.10 | 76 → 100 % | 6.8 → 5.0 | 17.2 → 6.7 |
| A6400 dusk (72) | −0.15 → −0.10 | 83 → 94 % | 6.7 → 5.8 | 20.2 → 11.4 |
| A6400 day (140) | −0.20 → −0.15 | 76 → 91 % | 6.3 → 6.1 | 23.9 → 16.4 |
| D3100 night (210) | −0.10 → −0.05 | 90 → 99 % | 5.6 → 4.4 | 12.7 → 5.6 |
| D3100 dusk (68) | −0.05 → −0.05 | 100 → 100 % | 3.9 → 3.7 | 14.1 → 7.1 |
| D3100 day (455) | −0.10 → −0.10 | 98 → 99 % | 4.4 → 4.4 | 11.3 → 6.9 |

Limits: the brightest sunset oranges come out slightly more golden than a D3100's; in daylight cameras
still render a little steeper than version 3, which keeps the daylight look on purpose. On the CPU
(exports, previews without WebGL2) a night photo renders 1.5 to 1.9 times as long as with version 2,
up to 0.9 s more for 24 MP on one thread; by day the difference is about 6 %.

**Auto Exposure** (`raw/rawAutoExposure.mjs`, RAW panel). A suggestion, never applied by itself:
Preview, Apply (stored as `raw.autoExposure`, added to the gain like Exposure, never written into
the slider), Reset and Dismiss (per session); undo, save and export include it. Inputs come from
the import's half-size decode (no second decode): luminance samples (192 px, 123 KB, 86 ms) and
the median lightness of the camera's embedded JPEG preview, decoded small by the browser in the
RAW worker (only its brightness is used; previews under 320 px are ignored). A suggestion takes
about 3 ms.

- **Camera match** (when there is a preview): the exposure, on the 0.05 EV grid within ±1.5 EV, at
  which the profile's median lightness meets the preview's. The preview is the camera's own
  rendering of that photo, so night, backlit and high-key intent is kept rather than normalised.
  If the preview's median is below 20 L* (most of the frame is black), its lit tones are matched
  instead: the percentiles from 20 L* up, at least the brightest 15 % of the frame.
  On 40 D3100 files the preview's median lightness equals the camera JPEG's within 0.05 L*.
  Differences under 0.3 EV are not offered; brightening never adds more than 1 % near-white
  unclipped pixels.
- **Scene fallback** (no usable preview): cameras do not normalise scene brightness (the key that
  matched each camera varied ±0.64 EV), so this is corrective: a centre-weighted log-average key
  against 0.18, lowered by up to two stops for dark scenes from EV100; keys within 1 EV are left
  alone and only the excess is suggested. Nothing is brightened below EV100 7; darkening needs 5 %
  of the frame near white or clipped (else high-key); +0.7 EV at most from ISO 3200.
- Either way no suggestion when more than 35 % is clipped at the sensor.

Measured against camera brightness (the exposure at which Camera Natural v2 matches the camera's
median L*): D3100 against its genuine JPEGs, mean error 0.15 → 0.10 EV (62 photos, 9 offered, none
worse); Sony A7 III/A6400 previews 0.34 → 0.12 EV (39, 17 offered); the Interval 21 cameras
0.52 → 0.04 EV (19, 15 offered; Canon bodies +0.75 to +1.0, CCD-era −0.55 to −0.95). The last two
are measured against the same previews the suggestion reads, so they show it reaches its target,
not independent accuracy. Scene fallback, on daylight photos underexposed by 1/1.5/2 EV:
+0.26/+0.51/+0.84 on average, never the wrong direction. Matching the lit tones of dark previews
(December 2026) left 95 % of the daylight suggestions as they were.

**RAW image layers** develop with their own profile (`rawProfile` on the layer, Layers panel
"RAW profile") through the same layer render path: new RAW layers Camera Natural, layers
saved before document version 15 legacy (no field, so their saved form is unchanged).

Not compared with Lightroom or another converter, so no equivalence is claimed. Limits:
one D65 matrix for every illuminant (tungsten colour less accurate than dual-illuminant
profiles, only partly made up for by version 3), no DCP or camera profiles, no lens
corrections. Auto Exposure is not offered for RAW layers or merged HDR.

**Highlights.** Clipped sensor channels stay clipped, as in LibRaw mode 0; there is
no reconstruction and so no "highlight recovery" control. Raising Exposure on a RAW
rolls luminance above 50% off toward the sensor white instead of clipping it
(`highlightRolloff`). Lowering it reveals nothing hidden: the default already shows
everything up to the sensor white.

**Precision.** LibRaw output is 16-bit linear; the GPU reads it as an `RGB16UI`
integer texture, the CPU as float64. Nothing is reduced to 8 bits before the final
quantisation (test: a +5 EV push of a 16-bit shadow ramp keeps over 3× the levels
of the same ramp from an 8-bit file). Output is 8-bit sRGB.

**Preview, before/after, export.** Previews and thumbnails come from half-size
sensor data (3012×2012 for an A7 III, downscaled in linear light where the device
limit is smaller), so zooming past about 50% is upscaled. Original and Split show
the neutral development (as shot, no edits, in the photo's profile). Export decodes the RAW again: half
size when the output fits, else the full AHD demosaic, area-averaged to the output
size, rendered in 256-row bands that the page writes into its canvas and encodes.
GPU preview vs CPU: ≤ 1 code value (7 RAW cases; Chromium, Firefox, WebKit). PNG
export vs the Node reference with the same LibRaw build: 0.

**Memory and isolation.** LibRaw runs only in RAW workers, never on the page. Each
job gets a fresh worker, ended afterwards or on cancel, which is what frees the
wasm heap. One runs at a time on every device (peak: one LibRaw heap; importing three
ARWs takes 3.7 s instead of 3.2 s with two); previews go before exports, exports before
imports, and a newer preview cancels the older one. LibRaw is instantiated after the file
header is checked and before the whole file is read (see [Known issues](#known-issues)).
If it cannot start (too little memory for its heap, or a compile failure) the import says
so and JPEG, PNG and WebP keep working. Imports decode half size only; nothing is decoded at full size before
an export. Removing a photo cancels its import. A worker that dies mid-job is
reported as out of memory; one that stops responding is stopped by the watchdog
([Mobile reliability](#mobile-reliability)). The full decode cannot be tiled with this wrapper
(LibRaw holds the whole image); the stages after it are banded and seam-free
because they are per-pixel.

Genuine A7 III 14-bit ARW (49 MB) on Windows (i7-9700), whole browser incl. GPU
and workers (`npm run check:editor:raw`):

| Browser | Import | Preview | Full-size JPEG export (4024×6024) | Memory: with preview → export peak |
| --- | --- | --- | --- | --- |
| Chromium 141 | 0.9 s | 1.0 s | 5.5 s | 645 → 1358 MB |
| Firefox 142 | 2.3 s | 2.1 s | 17.8 s | 930 → 1740 MB |
| WebKit 26 (Playwright, Windows) | 1.0 s | 1.0 s | 6.1 s | 690 → 1555 MB |

The Playwright Windows WebKit crash of Intervals 5–8 is mitigated, not gone (see
[Known issues](#known-issues)). Safari on macOS and iOS is **not verified**; test on a
real iPhone before relying on it. iOS canvases cap at about 16.7 MP, so a 24 MP
export fails there with the existing message (choose a smaller size). Not measured
on an M1 MacBook Air.

**Security and licences.** Files are identified by content and size-checked before
decoding; LibRaw's reported dimensions are checked before pixels are allocated;
damaged files and decoder errors become per-file messages. The decoder (ISC
wrapper, LibRaw under CDDL-1.0, Little CMS, IJG libjpeg, zlib) is a separate
1.4 MB wasm loaded only by the RAW worker; notices are in
`public/photography/third-party-notices.txt`. Licence decisions:
[dependencies-licensing.md](photography-platform/dependencies-licensing.md).

## RAW to JPG

**RAW to JPG** (library header; **Convert RAW files to JPG** on an empty workspace) converts
camera RAW files without opening each one (`ui/RawConvertDialog.jsx`, `model/rawConvert.mjs`).

- **Adding files.** **Add RAW files…** imports through the normal path (content sniffing,
  limits, duplicates); RAW photos already in the workspace are listed too, ticked (or only the
  selected ones when a selection exists). Non-RAW files are listed as "not a camera RAW file";
  refused formats (SRF, Nikon HE NEF, unvalidated makers) show their reason. Conversion waits
  until every file has been read. HDR merges are not offered.
- **Each row:** a thumbnail developed from the sensor data, output name, camera, full output
  size and megapixels, planned Auto Exposure; while converting, the stage and progress, Cancel;
  afterwards the saved size or the error with Retry.
- **Output:** JPEG only (the shared export format is not changed), quality (default 92) and
  size (full sensor size by default, or long edge, width, height, percentage), one ZIP (split
  into parts like batch export) or separate files, named `<name>-quangedit.jpg`.
- **Match the camera's brightness** (on by default) applies each photo's Auto Exposure
  suggestion ([Camera Natural v2 and Auto Exposure](raw-compatibility.md#camera-natural-v2-and-auto-exposure-interval-221))
  as one undoable batch step before converting. Existing edits and profiles are kept, and an
  Auto Exposure that has already been applied is not changed.
- **Pipeline:** the batch export queue (`startBatchExport` with forced JPEG settings): one
  photo at a time, full-size LibRaw decode in a worker, banded render workers, the same memory
  limits and messages as any RAW export. Embedded camera previews are never used.
- **Metadata:** every JPEG exported from a RAW file (here or in Export) gets an EXIF block from
  `io/jpegExif.mjs`. It holds make, model, lens, exposure time, f-number, ISO, focal length, the
  capture time as the camera recorded it, pixel size, Orientation 1 (pixels are already
  upright), sRGB colour space and Software. It has no GPS, serial numbers, maker notes or
  thumbnail. Lens names are LibRaw's (A7 III with the Tamron: "E 28-75mm F2.8 A063"). Other
  exports still copy no metadata.

Measured with `npm run check:editor:raw-convert` (`RAW_CONVERT_DIR`, 12 genuine files of the
12 formats plus SRF and a text file; i7-9700, Windows 11, with a GPU-heavy application running, so these are upper bounds):

| Browser | Read 14 files | Convert 12 at full size (ZIP) | Longest frame gap | Result |
| --- | --- | --- | --- | --- |
| Chromium 141 (GPU) | 37 s | 92 s | 1.0 s | 12/12, EXIF and sizes correct |
| Firefox 142 | 81 s | 407 s | 1.8 s | 12/12, EXIF and sizes correct |

Before the X-Trans budget, Firefox took over 120 s to demosaic the 26 MP X-T4 RAF in one run and
the watchdog stopped it (11/12). Full RAF decodes now get 12 s/MP
(`RAW_WATCHDOG.syncSecondsPerMegapixel.xTrans`). Headless
Chromium without a GPU (SwiftShader) stalls the page for seconds on WebGL readbacks; use
`CHECK_GPU=1`.

**Limits:** 50 photos per workspace; each file is decoded twice (half size on import, full size
when converting); phone browsers cap canvases at about 16.7 MP, so phones are warned to pick a
smaller size; JPEG output is 8-bit sRGB, with no TIFF, DNG or 16-bit output.

## Merge HDR

**Capturing a bracket.** Three frames of one scene, 2 EV apart (−2, 0, +2), ideally on
a tripod: on Sony bodies Drive mode → Bracket (continuous, 3 frames, 2.0 EV), in M or A
mode so the shutter speed changes and ISO and aperture stay fixed. **DRO bracketing is
not an exposure bracket**: it records one exposure and saves it several times (with
differently processed JPEG previews), so there is nothing to merge; the editor refuses it.

**Inputs.** Exactly three files, all RAW (Sony ARW, Nikon NEF or DNG, the formats merged from
genuine brackets; other RAW formats are refused with a reason) or all
JPEG/PNG/WebP. Refused with a reason: mixed kinds, duplicates (hash), different cameras
or RAW sizes, different orientation or aspect ratio, the same recorded exposure (all three, or any two), more
than 8 EV span, unrelated scenes, motion that would crop more than 30%, roles that
contradict the measured brightness. Raster inputs of different sizes are merged at the
smallest. Roles (under, normal, over) are suggested from shutter, aperture and ISO when all
three record them (never from file names), else from measured brightness, and can be
changed; the normal exposure is the reference. Inputs can be new files or photos already
imported; they are never changed.

**RAW merge (radiance).** Each frame is LibRaw's 16-bit linear camera RGB (black and white
levels, AHD demosaic, as-shot balance; [RAW](#raw)), brought to the reference's white
balance, divided by its exposure relative to the reference and averaged with weights
proportional to that exposure (brighter frames carry less relative noise), falling
smoothly to zero as any channel nears its sensor white (0.80–0.96). The exposure ratio is
**measured** from mutually well-exposed pixels (median, linear data) and compared with
EXIF; a difference over 0.35 EV is reported and the measured value used. The result is
float32 camera RGB in reference units, unclipped up to the darkest frame's sensor white
(`hdrWhite`, 4 for a −2 EV frame). Areas clipped in every frame stay at that white.

**Raster merge (exposure fusion).** JPEG/PNG/WebP are already tone mapped and clipped, so
no scene radiance is reconstructed: the frames are blended by contrast, saturation and
well-exposedness in a Laplacian pyramid (Mertens et al. 2007). The UI and the HDR panel
call it exposure fusion; the result is an ordinary 8-bit photo.

**Alignment.** Median-threshold bitmaps (exposure-independent) searched over an image
pyramid, with rotation searched in 0.25° steps up to ±1°, then Lucas–Kanade refinement of
translation and rotation on rank-equalised luminance using the reference's gradients
(no noise bias), on the largest pyramid level up to 1600 px. The HDR panel shows the
measured bitmap mismatch before → after per frame; above 20% (or a shift over 6% of the
width) alignment is reported as failed and that frame is merged unaligned with a warning;
featureless frames are merged unaligned with a warning. The output is cropped to the
area all frames cover, so there are no empty borders. Large parallax and perspective
changes are not modelled (similarity transform only). Accuracy: synthetic brackets
within 0.2 px; genuine A7 III sensor data with simulated motion within 0.3 px and 0.15°.

**Ghosts.** At analysis size (≤ 1024 px) each frame is compared with the reference where
both are well exposed (RAW: exposure-normalised log ratio; raster: after histogram
matching); disagreement beyond a threshold set by Ghost reduction strength is opened,
dilated by 1% of the width and feathered, and those areas take the reference only. Not
detected: motion where the reference is clipped (the darker frame alone fills it).

**Tone mapping and editing.** A merged photo is a new photo (`DSC09501-HDR`); the merge is
fixed and only its rendering is edited, non-destructively. RAW merges get an HDR section:
Highlight compression 0–100 (the rolloff knee from 0.9 to 0.1; 50 is the RAW knee, 0.5)
and Shadow lift 0–100 (up to 2× in the deepest tones, monotonic), with Natural and
Stronger looks; global and per pixel, so no halos and GPU = CPU. Exposure, RAW white
balance, tone, colour, curves, HSL, LUTs, presets (which never change HDR controls),
undo and before/after all work; Original shows the merge with default tone mapping.
[Detail](#detail) (Clarity, Dehaze) adds local contrast on top of the global rolloff.
HDR GPU preview vs CPU: at most 1 code value (9 cases; 0 in Chromium).

**Saving and export.** Edit documents (version 4 and later) store `format: "hdr"` with the mode, the
three inputs by role (name, size, SHA-256) and the merge settings; restoring asks for
those files and the merge picks up its saved roles, settings and edits. Export decodes
the three sources again at the chosen size (RAW: half-size sensor data when enough, else
the full demosaic), merges them one at a time into the accumulators (never three decoded
frames at once) and renders bands; PNG export equals the Node reference within 1. Names:
`DSC09501-HDR-quangedit.jpg`, `-HDR` never doubled, a second merge of the same reference
`DSC09501-HDR-2`. Cancelling ends every worker; a cancelled merge adds nothing. When the
estimated memory exceeds the device budget (40% of `deviceMemory`, else 900 MB on phones,
3 GB on desktops), export is blocked with the largest long edge that fits; nothing is
downscaled silently.

**Measurements** (Windows, i7-9700; three 6024×4024 DNGs made from genuine A7 III sensor
data with simulated −2/0/+2 EV and motion; whole browser incl. GPU and workers):

| Browser | Preview merge (decode · analyse · merge) | Full-size JPEG export | Memory: baseline → merge peak → export peak |
| --- | --- | --- | --- |
| Chromium 141 | 5.7 s (1.6 · 2.2 · 1.1) | 14.1 s, 6016×4016 | 531 → 801 → 2117 MB |
| Firefox 142 | 10.8–14.9 s (6.1–9.2 · 2.6–3.6 · 1.8–1.9) | 48.5 s, 6016×4016 | 797 → 1166–1526 → 2444 MB |

After a second merge of the same files Chromium settled at 1.05–1.12 GB and Firefox at
1.15–1.28 GB (the first merge stays in the workspace, so some growth is expected); after
export both returned to about their post-merge level. Phones are **not verified** (full-size
HDR export there is blocked by the memory budget; previews use the 2048–3072 px proxy).
Playwright's Windows WebKit still crashes in most HDR exports from RAW (3 of 4 export
steps with `HDR_WEBKIT_EXPORT=1` in Interval 9) while a LibRaw worker starts and the HDR
worker holds the merge (see [Known issues](#known-issues)); not seen in Chromium or Firefox.
Safari on macOS and iOS is not verified.

**Real-world validation** (A7 III, Windows i7-9700; genuine-file tests and the browser step
run only with the folder variables set):

| Set | What it is | Result |
| --- | --- | --- |
| `DSC09640–09642` (2026-10-23, `HDR_BRACKET_DIR`) | Genuine shutter bracket: 0.8, 3.2, 13 s at f/8, ISO 100, A mode, 15 s apart; indoor, window in frame | Measured −1.99 / +2.00 EV (EXIF −2 / +2); shifts of 9–10 px removed (edge mismatch 1.3% → 0.0%, 1.1% → 0.2%); ghost mask 0%; merged white 3.98. The normal frame clips 0.76% of pixels, the Natural merge 0.55% (the curtain pattern blown in the normal frame is back, but flat under the global rolloff), Stronger 0.41%; mean brightness equal to the normal frame (62.6 vs 62.5); shadows visibly cleaner; no doubled edges at 100%. Chromium: merge 5.5 s (decode 1.6, analyse 2.5, merge 1.1), full-size JPEG export 14.8 s at 6002×4018 as `DSC09641-HDR-quangedit.jpg`, browser memory 506 → 801 (merge) → 1849 MB (export), equal to the Node reference within JPEG re-encoding (mean 0.53) |
| `DSC09636–09638` (`HDR_AUTO_ISO_DIR`) | −2/0/+2 compensation bracket in M mode with Auto ISO: 1/160 s, f/6.3 at ISO 4000, 6400, 6400 | ISO hit its limit, so 0 and +2 hold the same exposure (0.005 EV apart; independent noise). Earlier versions merged it when the duplicate got the "over" role; now refused from metadata and measured data. Forced merge: hand-held alignment 2.6% → 1.3%, ghost mask 0.15%, noise σ 5.5 → 4.0 codes; 0.69 EV is too little range to judge highlights |
| `DSC09633–09635` | Same, all at ISO 6400 | Refused (same exposure) |
| `_DSC9015–9017` (2026-10-05, `HDR_FIXTURE_DIR`) | Sony DRO bracket: one exposure, identical sensor data | Refused; used for simulated brackets on genuine sensor data |

Not validated on real files: hand-held brackets with large motion, moving subjects (real
ghosts), outdoor scenes, Firefox and WebKit timings for genuine files.

## Rendering, preview and export

- **Decode** (worker): `createImageBitmap` with EXIF orientation applied,
  alpha not premultiplied, and the embedded profile converted to sRGB by the
  browser, then read back from an sRGB 2D canvas. The preview proxy and the
  export use this same path, so they start from the same pixels. If a browser
  ignores EXIF orientation (checked once with a 2×1 probe), the editor rotates
  the image itself. Firefox 142 loses alpha when `createImageBitmap` resizes with
  `premultiplyAlpha: 'none'` (transparent areas came back opaque in reduced-size decodes, found
  in Interval 12); a 2×2 PNG probe detects it, and affected browsers decode at the stored size
  and let the canvas scale. Decodes at the stored size never pass resize options.
- **Adobe RGB camera JPEGs.** Some cameras save Adobe RGB without a profile (names starting with
  `_`, EXIF interoperability index `R03`). Browsers show them as sRGB, up to about a quarter less
  colourful (Playwright's Chromium, Firefox and WebKit all do), so the editor converts them after
  decoding (`io/adobeRgb.mjs`, also used for the gallery's images; about 0.13 s for 24 MP). A probe
  leaves the conversion out where the browser does it; Safari is not tested. Photos, image layers
  and Merge HDR are covered; `npm run check:editor:engines` checks it in each browser. Edits saved
  before version 21 keep the old reading; to give such a photo its real colours, remove it and add
  it again.
- **Preview**: a proxy of at most 4096 px on the long edge, capped by
  `MAX_TEXTURE_SIZE`, drawn by WebGL2 into a canvas of the same size. Zoom and
  pan are CSS transforms of the processed pixels; past the proxy's resolution
  the viewer says so. Without WebGL2 (or with a failed shader), the CPU
  renderer draws a 2048 px proxy in the worker, one job at a time, keeping
  only the latest values.
- **Before/after**: one shader pass. Pixels left of the split show the
  untouched source texture (tested exact), so the two sides always share zoom,
  pan and scaling.
- **Export**: a dedicated worker re-decodes the original at the chosen size
  (never upscaled) into one canvas, then reads, renders and writes it back in
  256-row bands with progress, and encodes that canvas. No full-resolution copy
  or second canvas is held. Cancelling terminates the worker. On desktops (band
  workers, see [Detail](#detail)) an edited photo is instead decoded to the page and
  its 256-row bands rendered by up to four workers with the same per-pixel code,
  bit for bit equal (tested): 24 MP camera JPEG 2.5 → 1.1 s (+0.2 GB peak), A7 III
  ARW 5.6 → 3.9 s (peak 1.42 → 1.14 GB, LibRaw's heap is freed before rendering);
  Chromium, heavy tone and colour edits without Detail. One export runs at
  a time. JPEG output is flattened onto white in linear light. Metadata (EXIF,
  GPS) is not copied, except camera EXIF in JPEGs from RAW files ([RAW to JPG](#raw-to-jpg)). If the browser cannot encode the format, or cannot hold a
  canvas of the export size (iOS Safari caps canvases at about 16.7 MP), the
  export fails with a message instead of falling back or shrinking the image.

**Expected differences**

| Comparison | Difference | Cause |
| --- | --- | --- |
| GPU preview vs CPU reference | ≤ 1 code value, mean ≤ 0.044 (79 cases: every slider extreme, curves, HSL, identity and look LUTs at 17³/33³/65³, intensity, everything combined; Chromium 141, WebKit 26, Firefox 142, headless) | float32 vs float64, GPU rounding |
| PNG export vs Node CPU reference | 0 | Same pixels, same code |
| 24 MP JPEG export vs Node reference on sharp's decode | mean 0.52 | Browser vs libvips JPEG decoding, JPEG re-encoding |
| Preview vs export at the same pixel | resampling only | Per-pixel pipeline; the proxy is downscaled before processing |

Display P3 and other wide-gamut sources are converted to sRGB on decode, and
exports are untagged sRGB. Semi-transparent PNG/WebP pixels pass through the
canvas's premultiplied storage, so very low alpha loses precision.

## Geometry (Crop & Transform)

**Crop** (C, or **Crop** under the preview): the viewer shows the whole transformed frame
with the crop box; drag the box, its edges or corners (44 px touch targets), or focus one
and use the arrow keys (Shift: larger steps). Enter or **Apply** keeps it, Escape or
**Cancel** restores the geometry the tool opened with (one more undo step); every drag is an
ordinary undo step. Ratios: Freeform, Original, 1:1, 4:3, 3:2, 16:9, 9:16, 5:4, 4:5 or a
custom W:H, turned with Landscape/Portrait; a new ratio makes the largest crop with it around
the current centre. Ratios are in output pixels and never stretch the photo. **Perspective
corners** shows the frame without perspective and four points to place on lines that should
form a rectangle. The inspector section holds the numbers: 90° turns and 180°, Straighten
(−45° to +45°, 0.05° steps, fine grid while dragging), flips, Vertical/Horizontal keystone
(±100: the shorter edge of the quad mapped onto the frame is 60% of the other at 100),
Stretch and Resize. Detail is not previewed while the crop tool is open.

**Order** (`geometry.mjs`), source to output, all at native size: quarter turns (clockwise)
then flips → straighten about the frame centre (the frame keeps its size) → perspective (a
homography taking a quad of the straightened frame onto the frame, so it follows the
straightened axes) → stretch → crop → resize; then the Export panel's resize. Every render
maps each output pixel centre back to the source through one 3×3 matrix (inverse mapping, no
holes) and samples it with a Catmull-Rom kernel, edges clamped, RGBA premultiplied;
pixel-aligned crops, turns and flips at full size copy pixels exactly. Turning or flipping
acts on the result shown: crop, angle, perspective, stretch, resize and ratio are carried
along (tested against the composed transforms).

**Coordinates and sizes.** Crop and corners are normalised (0–1, origin top left) in the
stretched, straightened frame; the crop snaps inwards to whole native pixels (the output size
in the viewer bar and inspector). **Crop to fill** (default) shrinks the crop about its
centre whenever straightening or perspective would put empty corners inside it, and a first
straighten makes the largest crop with the photo's proportions. Turned off, areas outside the
photo fade to transparent (PNG, WebP; white in JPEG), white or black over one output pixel.
**Stretch** scales an axis 50–200%, normalised so the output never gains pixels; **Resize**
fits the crop into width × height and never upscales (upscaling is not offered); unlocked it
scales each axis to its own size, which distorts and says so.

**Preview and export.** The WebGL2 shader warps the proxy with the same matrix, kernel,
1/256 px position grid and rounding as `warpRows`, so preview, before/after and split share
one mapping (RGBA and RAW within one code value of the CPU, merged HDR within two at the
range fit of out-of-gamut colours; parity cases in `check:editor`). The CPU fallback, Detail
frames, thumbnails and 1:1 inspection warp in the worker. Zoom is in output pixels: 100% is
the export's pixel grid at original size, and 1:1 Detail renders a region cut from the warped
output, equal to those export pixels (unit test). Exports decode the original only as large
as the warp needs (`decodeSize`: at least one source pixel per output pixel in every
direction), warp it (RAW: the development, after LibRaw's worker has ended; merged HDR: the
finished merge, its three sources and merge settings untouched), then render as before, with
Detail radii relative to the geometry's native output. On desktops the warp runs on the band
workers, each sent only the source rows its band reads (bit for bit a whole warp, tested);
this holds the decoded original and the warped output at once (about 2 × 96 MB at 24 MP
RGBA). Neutral geometry keeps every earlier path and size unchanged. Invalid transforms (a
perspective that would send part of the photo to infinity, folded or degenerate corners) are
rejected when edited, read from a file, or exported.

**Measurements** (`npm run check:editor:geometry`, Windows i7-9700, headless Playwright,
whole browser memory; small PNG with straighten 6.5°, 3:2, flip, perspective, with and
without Detail: **exports equal the Node reference exactly** in all five environments):

| Environment | Crop key step · straighten · perspective (to the painted frame) | 24 MP JPEG straightened −4°, cropped (5442×3628) | Genuine ARW, straighten 2.5°, 4:5, Texture: 1:1 first frame · export | Merged RAW HDR (DSC09640–42), straighten and turn: export |
| --- | --- | --- | --- | --- |
| Chromium 141 | 68 · 54 · 41 ms | 4.4 s, peak 1051 MB (baseline 489) | 5.4 s (1573 MB) · 4.7 s (1416 MB) | 16.4 s, 3730×5572, 2106 MB |
| Firefox 142 | 30 · 9 · 7 ms | 3.5 s, 1354 MB (863) | 15.8 s (1969 MB) · 15.6 s (1875 MB) | not run |
| WebKit 26 | 81 · 77 · 25 ms | 16.9 s, 924 MB (500) | not run (LibRaw crash, see Known issues) | not run |
| Chromium, no WebGL2 | 32 · 26 · 33 ms | – | – | – |

Warp alone (Node, one thread, 24 MP RGBA, straightened): 2.1 s; a pixel-aligned crop 0.25 s.
Without geometry nothing changed (neutral plans skip the warp). WebKit's 24 MP time includes
main-thread decoding (Playwright's Windows WebKit has no worker canvas).

## Detail

Texture, Clarity, Dehaze, Sharpening and Luminance/Color noise reduction, in a Detail
section between HSL and Tone Curve. All operate on pixels (`pipeline/detail.mjs`), after
the base stage and before curves, HSL and LUT, on the encoded values split into luma
`P` and chroma (`R − P`, `B − P`), so luminance edits never shift hue; the result is
range-fitted toward `P` like the base stage.

| Control | Method |
| --- | --- |
| Color NR (0–100) | Chroma pulled to its box mean (radius 1–8 native px), kept where luma or chroma varies more than noise (an edge, also between colours of equal luma). |
| Luminance NR (0–100) | Adaptive Wiener (Lee) filter on `P`, radius 1–3 px, noise level up to 0.06; 10% of the removed detail is put back so surfaces do not look plastic. |
| Dehaze (±100) | Koschmieder model `I = J·t + A(1 − t)` in linear light. Transmission from the per-pixel dark channel of the guide (He et al.), refined by a guided filter on luma; grey airlight (mean luminance of the haziest 0.1%), so no colour cast; floor t ≥ 0.25 (at most 4× gain, so noise in dense haze grows up to 4×). Negative adds grey haze, more where the estimate says farther. A bounded approximation, not a physical reconstruction: on clear skies it darkens and saturates the sky. |
| Clarity (±100) | Self-guided filter on `P` (box radius 1.2% of the long edge, edge threshold 0.015): base = `a·P + b`, detail = `P − base`; strong edges stay in the base, so halos stay small (≤ 6 codes at a black–white step, tested). Weighted toward mid-tones, soft-limited, detail below 0.02 boosted less. It lifts fine structure too, so on high-ISO files it raises grain (combine with NR). |
| Texture (±100) | Band between Gaussians of σ 1 and 4 native px; large band values (edges) boosted less, noise-level values not boosted. Negative removes the band. |
| Sharpening (0–100) | Unsharp mask against the σ 1 Gaussian, gain up to 2, noise threshold 0.008, overshoot soft-limited to 0.08. |

Order: colour and luminance NR (from the same input), Dehaze, Clarity, then Texture and
Sharpening (from the same input). Measured on a 2048 px synthetic image (unit tests): Texture
lifts 12–24 px structure ×1.5 and leaves 96 px structure alone, Clarity also lifts
160 px structure ×1.4, Sharpening acts below 12 px; ±100 moves mean brightness less than
one code. On a genuine ISO 6400 A7 III frame (flat patch, σ in codes): luminance NR 50/100
3.8 → 1.7/1.1 with chroma unchanged; colour NR 50/100 5.6 → 2.2/0.9 with luma unchanged;
Texture +100 raises luma noise by 25%, Clarity +100 by 45%.

**Resolution independence.** Fine filters (NR, Texture, Sharpening) run at the render size
with radii in the photo's native pixels times render/native, so a preview looks like the
export downscaled (tested: mean difference within 1.5 codes of the plain downscale
difference). Below about one native pixel they fade, as fine detail does when an image is
downscaled: at fit zoom on a 24 MP photo Sharpening and NR are barely visible, exactly as in
a downscaled export. Clarity and Dehaze use a **guide**: the base stage of the image
area-averaged to at most 768 px, where guided-filter coefficients are computed; every
render samples them bilinearly and applies them to its own full-resolution luma (fast
guided filter), so edges stay sharp and preview, export and any export size share one
guide.

**Tiles and bands.** A tile (512 px wide, 256 rows) is processed with a halo equal to the
sum of the fine filters' footprints (`detailHalo`, at most about 17 px at full size),
clamped at the image edge (edge pixels replicated), and only its core is kept. Tiled and
whole renders are bit-identical (tested down to 1-row bands and 7 px tiles, raster with
alpha, RAW, merged HDR). Scratch planes are sized by one tile plus halo and reused; nothing
is allocated per image besides the output. Transparent pixels: blurs are normalised by
alpha and the guide averages colour weighted by alpha, so colours under transparent pixels
never reach visible ones; alpha is copied.

**Preview.** The GPU shader is not used for Detail: with any Detail value set, the worker
renders the frame with the export's renderer (same code, so the same result), first a
1024 px draft, then a 2048 px frame when values stop changing; the viewer says which one is
shown ("CPU preview: draft", "CPU preview at W×H"). The guide is cached while only
fine filters change. WebGL2 draws the frame (scaled to the canvas) and still renders the
"before" side; the CPU fallback draws it on its 2D canvas. With all Detail values at 0 the
GPU path runs as before, bit for bit. A multi-pass WebGL2 version was not built: it needs
float render targets (several 64–128 MB textures at a 4096 px proxy, a risk on phones) and
its own parity checks; the CPU frame is exact.

**Export.** On desktops (at least 4 logical cores, more than 4 GB reported, not a phone)
Detail exports render in 256-row bands on `min(4, cores − 2)` render workers
(`io/detailPool.mjs`): the original is decoded at the export size (RAW: developed by LibRaw,
whose worker then ends), the page computes the guide while yielding, and each worker
receives only its band plus the halo. Bit for bit equal to the one-thread render (tested
with transparency, JPEG flattening and RAW). This holds the decoded image and the output
canvas at once, about 300 MB more at 24 MP. Elsewhere, and for merged HDR, the one-thread
export stays: JPEG/PNG/WebP render in place in the decode canvas, each band keeping a copy of
the rows above it (tested equal to a whole render); RAW and HDR render from the decoded
image. Cancelling works between bands.

Profile before the change (Node, 24 MP, all six controls, 11.2 s): the per-pixel Detail
loops 42%, box blurs 23%, transfer functions 10%. Unclamped blur loops and larger tiles gained
0–8% (V8 already optimises the clamped loops), so the filters are unchanged and the speed-up
comes from the band workers.

**1:1 inspection** (**1:1 Detail** next to the zoom buttons): the visible area rendered at
one source pixel per device pixel by the export's renderer, so Sharpening and noise
reduction show what a full-size export shows; this is not CSS zoom of the preview. The
original is decoded once at full size in a worker (RAW: the full demosaic) and only a crop is
kept: the region (at most 2048×1536), half its size again on each side to pan, and the
largest Detail halo, plus the guide source (≤ 768 px, independent of the settings). Edits and
pans inside that crop re-render only the region in the render worker; leaving it decodes
again. Equal to the same pixels of a full-size export (unit tests, and 0 difference in
Chromium against the Node reference). Original and Split compare with the source or the
neutral RAW development; drag or arrow keys pan, Escape closes. Not available for merged HDR
(it would merge three full-size files) or for RAW on phones and devices reporting ≤ 4 GB.
Genuine A7 III ARW (Chromium): first frame 3.6 s (full development), browser peak 1652 MB.

**Measurements** (`npm run check:editor:detail`, Windows i7-9700, headless Playwright,
whole browser incl. GPU and workers; draft / final frame after a value is committed):

| Browser | 24 MP JPEG (4096 px proxy): first Detail value · Sharpening change · Exposure change · four more controls | Full-size JPEG export, all six controls: Interval 7 → 8 (4 band workers) | Memory: baseline → export peak (Interval 8) |
| --- | --- | --- | --- |
| Chromium 141 | 1.1/2.3 s · 0.18/1.3 s · 0.28/1.8 s · 0.85/2.8 s | 16.2 → 6.1 s (6000×4000) | 469–485 → 1419–1452 MB |
| Firefox 142 | 0.53/1.1 s · 0.21/0.78 s · 0.36/1.1 s · 1.0/2.9 s | 24.8 → 7.0 s | 858 → 1717 MB |
| WebKit 26 | 1.4–1.8/2.2–2.7 s · 0.47–0.60/1.1–1.5 s · 0.61–0.70/1.7–2.1 s · 0.64/2.0–4.7 s | 18.5 → 9.0 s | 446 → 1373 MB |

Genuine A7 III ARW (`DSC09640`, Texture 40, luminance NR 30, Sharpening 40), full-size JPEG
export with band workers: 5.6–5.8 s at 1403–1493 MB peak (Chromium), 17.0 s at 1859 MB
(Firefox). Previews are unchanged (still one worker; the timings in the second column are
Interval 7's).

Genuine ISO 6400 ARW (`DSC09356`, Texture and luminance NR): first value 1.1/2.3 s
(Chromium), 1.1/2.5 s (Firefox); full-size export 11.8 s at 1689 MB peak (Chromium), 25.8 s
at 1994 MB (Firefox). Against Interval 6: photos without Detail are unchanged (GPU preview,
2.0–2.4 s for a 24 MP JPEG export); Detail costs about 7–10 s more per 24 MP export with
all six controls, and its preview is not interactive at GPU speed. PNG exports equal the
Node reference exactly in all five environments. Playwright's Windows WebKit has no
worker canvas, so decoding runs on the main thread there, but Detail rendering stays in its
worker; the iPhone 13 emulation (WebKit) has
the Detail section reachable in the Adjust tab with no sideways scrolling. Not measured on
a physical phone.

## Creative and text

**Creative** (section after LUT; `pipeline/creative.mjs`) holds looks and five parts, each
with its own reset. All are settings applied at render time, neutral at their defaults
(character settings such as hue, radius or threshold change nothing until their amount is
set), undoable, saved in edit documents, and in presets and sync as the **Creative** group.

| Part | Controls | Method (an approximation, not a simulation of a chemical process or another app) |
| --- | --- | --- |
| Bleach Bypass | Amount, Contrast, Desaturation, Highlight protection | A black-and-white "silver" copy (S-curve on luma) laid over the colour in soft-light mode (on greys 3p² − 2p³: denser shadows), mixed by amount with highlight protection, then desaturated toward luma; skin hues (around 25°) are spared up to 60% of moderate desaturation; 100/100 is monochrome. |
| Film | Fade, Highlight roll-off, Black and White tint (hue + strength) | Lifted blacks (up to code 56), rational shoulder `v / (1 + a·v⁴)^¼`, tints colouring only the lifted black and the lowered white. Monotonic (tested). |
| Grain | Amount, Size, Roughness, New grain pattern | Cubic B-spline value noise on a lattice of 1–4 native output px, normalised to unit variance at every position (no grid pattern), two octaves mixed by roughness, from an integer hash of the lattice point and the photo's `grainSeed` (saved; changes only with New grain pattern). Weaker in deep shadows and highlights. At smaller renders the amplitude is scaled as a downscale averages it (tested statistically), so previews look like the export downscaled; at 100% and in 1:1 Detail it is the export's grain. |
| Glow | Bloom amount, radius, threshold; Halation amount, radius, threshold, hue (red–orange) | Soft-threshold bright pass of the finished colours on the guide grid (≤ 768 px, as Clarity), Gaussian blur (bloom σ 1–8%, halation 0.2–2% of the long edge), sampled bilinearly and screen-added in linear light: bloom in the image's colour, halation as a tinted, tighter bleed. Small specular highlights below one guide pixel glow less than large ones. Dehaze and Clarity do not change which areas glow. |
| Vignette | Amount ±, Midpoint, Roundness ±, Feather | Elliptical falloff on the output frame (after crop, rotation, perspective), toward a circle (+) or rectangle (−); negative darkens in linear light (up to −2.3 EV), positive lightens toward white. Always centred on the exported frame. |
| Color Grading | Shadows, Midtones, Highlights, Global: hue, saturation, luminance; Balance, Blending | Weights `(1 − L)^q`, `L^q` and the rest (sum 1, smooth; balance bends L, blending sets q 3.5–1.2). Zero-luma tint offsets that fade out toward pure black, luminance offsets ±0.07 (monotonic for any combination, tested). Colour wheel by pointer; the Hue/Saturation/Luminance sliders are its keyboard and screen-reader alternative. |

Three more parts (`pipeline/digital.mjs`, Interval 11.5), approximations chosen by eye, not
measured from any camera or codec:

| Part | Controls | Method |
| --- | --- | --- |
| Digital Camera | Sensor color ± (cool CCD-like / warm), Response, Highlight clipping, Noise, Noise color | A channel-crosstalk matrix (rows sum to 1, greys stay grey); a symmetric power S-curve per channel (0, ½, 1 fixed) with up to +50% saturation; each channel scaled and hard-clipped on its own (up to 35% of the range), so clipped colours shift hue; white noise per pixel of a virtual ~2 MP sensor (1600 px long edge, or per capture pixel), luma plus per-channel chroma (blue noisiest), stronger in shadows, from the photo's `grainSeed`. |
| Low Resolution & JPEG | Low resolution, Pixel edges, JPEG compression, Quantization, Dither | A capture grid of at most 768 px (the guide grid) down to 48 px on the long edge (geometric), area-averaged from the guide source and rendered with every earlier stage; JPEG: full-range YCbCr, 4:2:0 averaged chroma, 8 × 8 DCT with the ITU-T T.81 example tables scaled by IJG quality 92 → 2; the output is resampled from the grid (Pixel edges 0 bilinear … 100 nearest neighbour, alpha-weighted). Quantization: 256 → 2 levels per channel; ordered 8 × 8 Bayer dither only inside a capture. |
| Lens & Diffusion | Chromatic aberration, Channel shift, Shift angle, Soft focus, Radius | Red scaled out and blue in from the centre (0.6% at 100) and/or moved apart along an angle (0.8% of the long edge), sampled bilinearly from the base image before the display stages (a lens effect; the spatial renderer's halo grows by the displacement); soft focus: the image blurred on the guide grid (σ 0.4–3% of the long edge) mixed in linear light, fully where brighter, half where darker. |

**Resolution semantics.** The capture grid and the channel displacement are fractions of the
frame, so pixel blocks, 8 × 8 JPEG blocks and fringes cover the same part of the photo in the
preview, at 100%, in 1:1 Detail and in a full-size export; noise follows grain's rule (a smaller
render shows the deviation a downscale would leave). JPEG alone uses the 768 px grid, so it
always softens a large photo to that size: it is a degradation effect, not an encoder setting.
Thumbnails are their own guide, so captures there are never finer than the thumbnail.

**Filter Library** (`model/filters.mjs`, `ui/FilterLibrary.jsx`): 48 original filters in four
categories (Digicam & early digital 12, Vintage & nostalgic 11, Cinematic & dramatic 13,
Experimental 12; the seven Interval 11 looks keep their names and ids), plus Custom. Search
(every word, accents and case ignored), category tabs, Favorites and Recent (this browser only,
`localStorage`), a 3-column grid of thumbnails of the shown photo with its edits. One click
applies a filter: it **replaces the Creative group** (keeps the grain seed and every other
section: Light, Color, HSL, Detail, curves, LUT, geometry, RAW, HDR, text) in one undo step and
records `filter: { id, strength }`. Strength 0–100 scales the amounts from neutral (0 is the
photo without Creative effects; hues, radii and thresholds stay); a second filter replaces the
first. Changing a Creative control afterwards marks the filter **Modified** and locks strength
until **Revert changes** or **Save as custom** (a preset with only the Creative group, listed
under Custom and usable with a strength). **Compare** shows the photo without the filter;
**Remove filter** sets Creative to neutral. Hover or focus previews a filter. Every filter is
labelled an approximation; a test renders all of them and fails if two differ by less than 2.5
codes on average.

**Thumbnails.** One 144 px source per photo, proxy and geometry: the shown proxy area-averaged
(to 288 px and warped when there is geometry) on the page, then rendered in a worker of its own
(`filterThumbs` task, four filters per call) with each filter's patch over the photo's other
settings. Only filters in the shown list are rendered; a change of photo, settings or list drops
older work between calls, and old thumbnails stay until replaced (a settings change waits
300 ms). About 55 kB each, kept for the current photo only.

**Order and colour space.** After the LUT, on display-referred sRGB values: [channel shift,
before the display stages] → glow and soft focus → sensor colour → response → clipping →
bleach bypass → fade → grading → quantisation → vignette → sensor noise → [capture: low
resolution, JPEG, reconstruction] → grain, then 8-bit quantisation; geometry is applied before
any colour (the photo is warped first), so position-dependent effects use output pixels; text
is drawn last, over the finished photo. Colour-only effects run per pixel on the CPU and in the
shader; glow, soft focus, vignette, grain and noise need the pixel's position, so CPU renders of
photos with them use the spatial renderer of [Detail](#detail) (bands, 1:1 regions, band
workers). Capture and channel shift are **CPU only** (`params.cpuOnly`): the preview renders
them on the CPU like Detail (draft at 1024 px, final at 2048 px), and while cropping they are
left out. The WebGL2 preview runs everything else in the shader, with the glow and soft-focus
maps computed in the render worker from the guide grid. Neutral Creative settings leave every
earlier path bit for bit unchanged.

**Reference audit (DigiCamFX, 24 Oct 2026).** Inspected in a browser without uploading a photo,
so controls and names were verified, results were not: tools JPEG (quality presets, resolution,
JPEG quality, noise, sharpen, 2× pixelate), Filters (two groups of preset buttons, among them
Nashville, Sepia, 2014, Bleach Bypass, B&W, B&W Clamped, Desat; Intensity, Vignette and an
iPhone6 grain slider), Collage, Blur/Pixelate (uniform, vignette or drawn; Gaussian or pixel
size), CCD (blur, bloom amount and tint, lens reflection, noise with blend mode, JPEG quality,
resolution, sharpen, pixelate), and fully automatic Nokia, 1/4", iPhone3gs and one emoji-named
effect. Effects are applied destructively with Apply; filter buttons are labelled swatches,
not photo thumbnails. Already possible here before: bleach bypass, desaturation and
monochrome, sepia-like grading, vignette, grain, bloom. New here: JPEG blocks, low resolution
and pixelation, chromatic aberration and channel displacement, quantisation and dither,
sensor noise, per-channel clipping and early-camera response, soft focus. No code, artwork or
preset values were taken; every filter here is an original approximation.

**Text** (section Text, **Text** under the preview or T): Add text, then edit the wording,
font (Schibsted Grotesk or Martian Mono, SIL OFL, bundled as static 400/700 faces: WebKit draws
the variable face on canvas at its default weight), bold, italic (Grotesk), size
(% of the short edge), colour, opacity, alignment, outline, shadow, position, rotation and
scale; Duplicate, Bring forward / Send backward and Delete. With the tool on, drag a text to
move it (the photo does not pan), the corner handle scales, the round handle rotates (Shift:
15° steps); focused text moves with the arrow keys (Shift: larger), Delete removes it, Enter
or a double-click edits the wording; handles are 44 px on touch screens. Since Interval 12 each
object is a text layer in `adjustments.layers` (see [Layers](#layers)): `{ id, type: 'text', text,
font, weight, italic, size, x, y, rotation, scale, color, opacity, align, outline, shadow }`
plus the layer fields; Bring forward / Send backward move it within the whole stack. Coordinates are relative to the output frame (centre at x, y),
so text keeps its place and proportions after a crop, a turn or any export size. Text is
plain data drawn with `fillText`; on import, control and bidi-override characters are
removed, 500 characters, 20 lines and 30 objects per photo at most, values clamped.

**Text rendering.** Preview and export use the same layout (in output pixels) and drawing
code (`text/textRender.mjs`, `rasterizeTextLayer`): each object is drawn (outline, then fill,
with its shadow) into a sprite at the render's own resolution (the preview canvas, or the export
size) cut to its ink, outline and shadow, then composited like any layer with its opacity and
blend mode (opacity now applies to text and shadow together, as group opacity). Fonts load from the site's own assets (about 300 kB, only once text is used;
no font service); characters outside their Latin, Latin Extended (and Cyrillic for Martian
Mono) subsets are drawn with a system font, and the Text panel says so. Placement measured
in the check: preview, full-size and 300 px exports agree to 0.4% of the frame in Chromium,
Firefox, WebKit and both phone emulations; glyph rasterisation differs slightly between
browsers. Text is not shown in Original, sits on the edited side of Split, is hidden while
cropping and in 1:1 Detail, and is not drawn in thumbnails. In the preview it is as sharp as the
preview canvas (up to 4096 px), so past that zoom it is upscaled like the photo.

**Presets, sync, reset.** Presets contain Creative, never layers. Paste copies Creative, never
layers; **Sync…** copies the layer stack only when Layers is ticked. Reset all clears layers too
(one undo step); the Text section's reset removes text layers only.

**Filter Library measurements** (`npm run check:editor:filters`, Windows i7-9700, headless
Playwright, whole browser memory; Chromium with `CHECK_GPU=1` on the RTX 3070, as headless
Chromium otherwise draws WebGL2 with SwiftShader). PNG exports of nine digital filters (every new
operation), with geometry and transparency, and batch ZIP entries equal the Node reference
(max 0; WebKit 1 for Classic CCD) in Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation
and without WebGL2. Shader vs CPU: 69 creative parity cases, new effects and GPU-capable
filters included, within one code value (posterize: at most 4 pixels one level apart).

| | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| Library open · 48 thumbnails (600×400 photo) | 69 ms · 0.7 s | 68 ms · 0.9 s | 1.4 s · 1.5 s |
| 48 thumbnails: 24 MP · genuine JPEG · genuine ARW | 1.2 · 0.9 · 1.4 s | 1.0 · 1.0 · 1.2 s | 0.6 s · not run |
| Filter switch to painted frame, 600×400: GPU · CPU-only (median) | 153 · 255 ms | 190 · 323 ms | 350 · 575 ms |
| 24 MP switch: Soft Focus (GPU) · Early Smartphone · Chromatic Fringing (final CPU frame) | 128 ms · 0.8 s · 2.6 s | 157 ms · 1.1 s · 2.8 s | 237 ms · 0.9 s · 2.0 s |
| 24 MP JPEG export: none · Early Smartphone · Soft Focus · Chromatic Fringing; peak | 0.7 · 1.9 · 3.4 · 3.8 s; 1794 MB (baseline 601) | 0.7 · 2.1 · 4.2 · 4.8 s; 2093 MB | 1.5 · 2.1 · 3.7 · 4.9 s; 1637 MB |
| Genuine A7 III JPEG, Classic CCD: switch · export (none); peak | 0.7 s · 2.0 s (0.6); 1726 MB | 1.1 s · 2.0 s (0.8); 2189 MB | not run |
| Genuine ARW, Early Smartphone: switch · export (none); peak | 0.7 s · 4.4 s (3.5); 2132 MB | 1.0 s · 20.5 s (14.8); 2342 MB | not run |
| Merged RAW HDR (DSC09640–42), Soft CCD Glow export | 15.4 s, 2731 MB | not run | not run |

The first CPU-only filter on a photo also sends the proxy to the render worker (24 MP: about
1.4–1.6 s instead of 0.7 s). Phones (emulation, not devices): thumbnails 0.9 s (iPhone 13) and
0.7 s (Pixel 7), GPU switch about 200 ms; without WebGL2 the median switch is 247 ms. Node,
one thread, final 2048 px CPU preview frame from a 4096 px proxy: 135 ms (Pixelated) to 850 ms
(Chromatic Fringing), drafts 60–330 ms. No physical iPhone was tested.

**Measurements** (`npm run check:editor:creative`, Windows i7-9700, headless Playwright,
whole browser memory). PNG exports with a look and every effect, with geometry + vignette,
and a pasted photo equal the Node reference exactly (0) in all six environments (Chromium,
Firefox, WebKit, iPhone 13 and Pixel 7 emulation, no WebGL2); ZIP entries equal the single
exports byte for byte. Shader vs CPU: 26 creative parity cases within one code value.

| | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| Slider to painted frame, 600×400 · 24 MP (4096 px proxy) | 185–200 ms · 2.7 s (SwiftShader); 52–89 ms on the RTX 3070 (`CHECK_GPU=1`), 52 ms without creative | 230–250 ms · 244 ms | 152–155 ms · 221 ms |
| Glow map after a radius change (preview) | 0.9 s; merged HDR 4.1 s | 1.2 s | 1.0 s |
| 24 MP JPEG, Warm Analog + bloom + bleach + text: export, peak | 5.9 s, 1536 MB (baseline 596) | 11.4 s, 1697 MB | 7.1 s, 1449 MB |
| Genuine A7 III ARW, bleach + grain: export, peak | 6.3 s, 1468 MB | 20.7 s, 2242 MB | not run |
| Merged RAW HDR (DSC09640–42), bloom + halation | 21.4 s, 2276 MB | not run | not run |

Three exports of the ARW cancelled after 1.5 s: 1299, 1291, 1290 MB (no growth). Headless
Chromium renders WebGL2 with SwiftShader, so its preview timings for grain are CPU-bound;
the creative shader is per pixel (grain reads 32 lattice values) and meant for a GPU.

## Layers

**Using them** (Layers panel at the top of the inspector, Adjust tab on phones; collapsible).
The stack is listed top first above **Background**, the photo with all its own settings.
Add **Image file…** (JPEG, PNG, WebP, ARW, DNG; imported for this photo only, not added to the
workspace), **Photo…** (another workspace photo), **Text** or **Adjustment**; a new layer goes
directly above the selected one. Select a row to edit that layer: blend mode, opacity, and for
image layers X, Y, W, H (px of the canvas), angle, Free resize, Flip horizontal/vertical and
Reset transform. Reorder by dragging the grip (mouse, pen or touch), with Move up/down, or
Alt+↑/↓ on a focused row. The eye hides a layer, the lock keeps its content, position, opacity,
blend mode and settings (visibility, name and order still change; it cannot be deleted).
Double-click or F2 renames. **Delete…** asks first and never touches the file. With an image or
adjustment layer selected, the Adjust panel edits **that layer's colour settings** (Light,
Color, HSL, Tone Curve, LUT, Creative colour parts, presets), labelled with the layer's name;
select Background to edit the photo. On the photo (**Move**, or T), image and text layers get a
box: drag to move (the photo does not pan), corner handle to resize (proportional; Shift or
Free resize: each axis), round handle to rotate (Shift: 15°), arrow keys move the focused
layer; handles are 44 px on touch screens. Every change is one undo step (drags record one
step on release).

| Type | Content | Settings |
| --- | --- | --- |
| Image | A source file named by SHA-256 (plus name, size, format, dimensions); box `x`, `y` (centre, 0–1 of the canvas), `width`, `height` (canvas short edges), `rotation`, `flipH`, `flipV` | Per-pixel colour controls applied to the layer's own pixels; RAW sources are developed with their as-shot white balance first |
| Text | The Interval 11 text object (`text`, font, size, colour, outline, shadow, `x`, `y`, `rotation`, `scale`) plus flips | – |
| Adjustment | – | The same colour controls, applied to everything below it |

Common fields: `id`, `type`, `name`, `visible`, `locked`, `opacity`, `blend`. Limits: 40 layers,
8 image, 30 text, 12 adjustment. Colour settings are Light, Color, HSL, Tone Curve, LUT, and from
Creative bleach bypass, film fade and tints, colour grading, sensor colour, response, highlight
clipping and quantisation. Detail, glow, soft focus, grain, noise, vignette, capture/JPEG and
lens effects need neighbouring pixels or the frame position and stay with the Background; RAW
white balance and HDR tone stay with their own source.

**Order and canvas.** `layers[0]` sits on the Background, the last entry is on top; each layer is
composited over everything below it. Per render: (1) each source is developed (Background: RAW,
HDR, every adjustment, Detail, Creative, Crop & Transform, exactly as before; image layer: its
decode or RAW development and its colour settings), (2) image and text layers are placed with
their transform, (3) composited bottom to top, adjustment layers acting on the composite below
them, (4) encoded. The canvas is the Background's output frame: Crop & Transform shapes the
canvas, and layer positions are relative to it, so they keep their place in the frame at every
zoom, export size and device pixel ratio. Cropping does not move layers with the photo's
content, and the Background's vignette and grain do not cover the layers.

**Blending** (`pipeline/blend.mjs`, W3C Compositing and Blending Level 1): Normal, Multiply,
Screen, Overlay, Soft Light, Hard Light, Darken, Lighten, Color Dodge, Color Burn, Difference,
Exclusion, Hue, Saturation, Color, Luminosity. Blending runs on **sRGB-encoded** values (as CSS,
canvas and most editors' 8-bit modes), not linear light; non-separable modes use the
recommendation's weights 0.3, 0.59, 0.11. Colours are straight; the general formula
`Co = (αs·((1 − αb)·Cs + αb·B(Cb, Cs)) + αb·(1 − αs)·Cb) / αo` with `αs` = the layer's alpha ×
edge coverage × opacity, so a layer over transparency keeps its colour and soft edges never
darken. An adjustment layer moves the composite toward `B(Cb, adjusted)` by its opacity and
keeps its alpha. Results are not claimed to match Photoshop.

**Compositing** (`pipeline/composite.mjs` CPU reference, `compositeShader.mjs` GPU mirror). The
canvas is RGBA8 after every layer pass, on both. An image layer's raster is sampled at each
canvas pixel centre through its inverse transform with the geometry warp's Catmull-Rom kernel
(premultiplied, 1/256 px grid) and faded over one pixel at its edges; text is rasterised by the
shared `textRender.mjs` at the render's own resolution and placed pixel for pixel. Passes are per
pixel (the kernel reads the layer's raster, never the canvas), so bands need no overlap and
tiles cannot seam. Preview: with visible layers the shader draws the photo into a framebuffer,
then one pass per layer between two framebuffers (an adjustment layer runs the main shader in
direct mode first); without WebGL2 the CPU composites the CPU frame. Layers are left out in
Original, on the "before" side of Split, while cropping and in 1:1 Detail. Export: the photo
renders as before into the export canvas, which is read once; each visible layer is prepared
alone (image: decoded, or for RAW developed in the RAW queue, at the size its box needs on the
export canvas, never more than the source; text: rasterised at export size), composited in
256-row bands on the band workers (on the page, yielding, on phones), then released; the canvas
is written back and encoded. At most one layer raster is held besides the canvas and its copy.
A photo without layers, or with only hidden layers, empty text or neutral adjustment layers,
renders exactly as before.

**Projects.** Layers are part of the photo's settings: undo, autosave, Save edits/Open edits
(version 9). Documents keep layer records and source references, never pixels. Version 8 and
older files open with their text objects as text layers (same ids, order and fields; tested with
documents written by the Interval 11.5 editor). When an image layer's file is not loaded (after a
reload, or on another machine) the row says "missing", the layer is not drawn and the export is
blocked with the layer's name; **Reconnect file…** accepts only the file with the same SHA-256
(another file is refused with a message); importing the same file as a workspace photo also
resolves it. Presets never contain layers; Paste never copies them; **Sync…** copies the whole
stack only when **Layers** is ticked (it replaces the target's stack). Thumbnails and the Filter
Library show the photo without layers.

### Groups and clipping (Interval 24)

**Using them.** **Group** (button, or Ctrl/Cmd+G on a row) puts the selected layer in a new group
(with nothing selected it adds an empty one); **Ungroup** (Ctrl/Cmd+Shift+G) keeps the children in
place. **In group** moves a layer into a group or back to the top level; dragging the grip drops a
layer above or below the row under the pointer, as that row's sibling (so into its group).
Groups collapse with their chevron or ←/→ on the row (a view setting, not an undo step). **Clip
to layer below** (Ctrl/Cmd+Alt+G) clips a layer; **Add clipped adjustment** adds one already
clipped. Rows are indented per group level; clipped rows show an arrow and "Clipped to …". A
layer with a mask shows its mask thumbnail, which opens it in the Masks panel. **From
selection…** adds an adjustment layer masked by a selection the photo already holds; in a canvas
layer mask, **+ Sky/Subject/Background** run the models and **+ Saved selection…** copies an
existing grid (no model run). Delete on a group deletes its contents (asked first; a locked layer
inside blocks it).

**Behaviour** (`model/layerTree.mjs`; composited by `composite.mjs`, its GLSL mirror and exports):

| | Result |
| --- | --- |
| Clip run (a base and the layers clipped to it) | Isolated: the base at full opacity in Normal onto transparency, clipped layers composited *atop* (colour moves to `B(Cb, Cs)` by their alpha × mask × opacity; the base's alpha, soft edges and mask are kept), then the run over what lies below with the base's mode and opacity. A clipped adjustment changes only the run. |
| Bases | Image, text and group layers; never an adjustment layer; groups are never clipped. A hidden, empty or fully transparent base hides its clipped layers. Deleting a base releases them (unclipped, in place). Moving a base moves its run; a clipped layer moves within its run, and dragging it elsewhere releases it. |
| Pass-through group (default) | Children act on everything below, as if ungrouped (no extra buffer); opacity and mask then fade between that and what lay below, in premultiplied colour. |
| Group with a blend mode (Normal included) | Isolated: children composited onto transparency (an adjustment inside changes only the group), then blended as one with the group's mode, opacity and mask. A group used as a clipping base is isolated in Normal, its mode and opacity applying to the run. |
| Limits | 12 groups, nested 3 deep, within 40 layers. Invalid saved trees are repaired on load (missing, circular or non-group parents go to the top level, too-deep groups move up, invalid clips are removed); no layer is dropped. |

Blending stays sRGB-encoded 8-bit W3C (see above); every isolated level is one more canvas-sized
RGBA8 buffer while it is drawn (preview: one framebuffer per open group; exports and the CPU
preview: one canvas each). Layer masks on the canvas (adjustment, text, group) may hold selection
components, evaluated in the photo's own space through its Crop & Transform like a local
adjustment's; image layer masks hold selections of the layer's own image (Interval 24.1, below).
Selection data counts toward the photo's 1 M-character selection budget, shared by local
adjustments and layer masks.

Not in this interval: per-layer fill opacity, knockout, and group blend modes inside clip runs
other than the base's. Layers from other cameras keep their own
dimensions, orientation (applied on decode) and RAW profile; everything is composited in sRGB at
the canvas's size.

**Documents.** Version 17 adds `type: 'group'`, a layer's `parent`, `clip` and selections in
canvas layer masks; the keys are absent when unused. Version 18 (Interval 24.1) adds selections in
image layer masks and Detail keys on adjustment layers; version 17 files read unchanged, version 17
editors refuse version 18 files. Version 16 documents read and render exactly
as before (`fixtures/edits-v16.json`, written by the Interval 23.5 editor, 298d719); version 16
editors refuse version 17 files rather than flatten them. CMS treatments store the same document.

**Accuracy and cost.** Unit references (`pipeline/groups.test.js`) check clipping with partial
alpha and opacity, clipped blend modes and adjustments, base masks, pass-through and isolated
groups, nested opacity, group masks and banded = whole-image composites against float
references (≤ 1 code). GPU vs CPU (`check:editor:layers` parity: a clip run over opaque and
transparent backdrops, nested isolated > pass-through masked groups): 0 codes in Chromium,
≤ 1 in Firefox and WebKit. CPU cost at 6 MP (Node, one thread, 3 image + 2 adjustment layers):
4.7 s flat, 5.3 s as a clip run in nested groups (depth 2, +46 MB of buffers).

**Accuracy and measurements** (`npm run check:editor:layers`): Windows i7-9700, headless Playwright,
whole browser memory, Chromium without `CHECK_GPU` (SwiftShader).

- **Parity** (29 cases: every blend mode with a rotated, flipped, soft-alpha layer at 80%, over
  transparency, an exact sprite, five adjustment layers, a three-layer stack). Shader passes vs
  the CPU reference over the shader's own photo render: raster passes ≤ 1 code in Chromium 141,
  Firefox 142 and WebKit 26; adjustment passes ≤ 1 in Chromium, ≤ 4 in Firefox and WebKit, where
  a 1-code difference in the adjusted colour (the established shader tolerance) is amplified by
  Luminosity's clip-to-gamut step (few pixels, mean 0.02). End to end, including the photo's own
  shader-vs-CPU difference: ≤ 1 (Chromium), ≤ 6 (Firefox, WebKit; dodge and burn amplify it).
  The CPU reference against the browsers' own canvas blend modes (an independent implementation
  of the same formulas): ≤ 4 codes, dodge/burn ≤ 10 (canvases store premultiplied 8-bit values).
- **Exports**: PNG exports with a hard-alpha PNG layer (multiply, 80%, 20°) and an adjustment
  layer, in both orders, **equal the Node reference exactly** in all six environments (Chromium,
  Firefox, WebKit, iPhone 13 and Pixel 7 emulation, no WebGL2); a text layer changes only pixels
  around it, centred within 6 px of where its fields put it. Soft-alpha PNG layers are decoded
  through the browser's premultiplied canvas, which can move their colours by a code before
  compositing (covered by the unit and parity tests instead).

| | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| Add a 300×200 PNG layer to its first composited frame · blend change · opacity change · drag frame (median) | 287 · 72 · 141 · 157 ms | 651 · 18 · 50 · 32 ms | 742 · 63 · 70 · 47 ms |
| 24 MP photo + 12 MP JPEG layer + adjustment layer: layer preview · JPEG export · peak · after deleting both | 114 ms · 2.0 s · 1803 MB · 1424 MB | 279 ms · 2.2 s · 1979 MB · 1755 MB | 604 ms · 2.9 s · 1597 MB · 857 MB |
| Genuine A7 III ARW + JPEG layer (soft light) + ARW layer (screen, 2000 px) + text: layer previews · export · peak | 3.8 s · 7.7 s · 7.7 s · 1612 MB | 0.5 s · 4.5 s · 19.4 s · 2185 MB | not run (LibRaw crash, see Known issues) |
| Merged RAW HDR (DSC09640–42) + JPEG layer (overlay, 60%) + text: export · peak | 17.2 s · 2319 MB | not run | not run |

Phones (emulation, not devices): adding a layer 0.3 s (Pixel 7) and 0.8 s (iPhone 13), drag
frames 64–147 ms, grips and row targets 44 px, no sideways scroll. Without WebGL2 the CPU
composites at the preview size (drag frame 90 ms at 600×400). The RAW layer preview waits for
the RAW queue (one decoder at a time), so a RAW layer appears after its half-size decode.
Repeated project switching with layers was not measured separately; the raster cache is bounded
(8 rasters, 384 MB) and cleared when the workspace empties. No physical iPhone was tested.

### Image layer masks and Detail adjustment layers (Interval 24.1)

**Selections on an image layer.** With an image layer selected, **Mask from Subject / Sky /
Background / Object** (Layers panel) and **+ Subject / Sky / Background**, **Object** and **Replace
mask with** (Masks panel, editing that layer's mask) analyse the layer's own image: its source
decoded with its orientation (a RAW layer developed by LibRaw in its profile, never an embedded
preview), with the layer's colour settings, at analysis size (`segment/layerSource.mjs`); never the
composite below and never canvas pixels after the transform. The grid spans the whole source,
which is exactly the layer's box ('layer' mask space), so moving, scaling (also non-uniformly),
rotating or flipping the layer, or cropping the photo, moves the mask with it without another
analysis and without re-rasterising it; it is resampled once per render from the stored grid.
Object taps are mapped through the layer's matrix to the source point under the pointer (exact at
any zoom and pan; tested with rotation, flips and non-uniform scale). Transparent sources are
analysed over mid grey and the coverage is multiplied by the source's alpha, so empty pixels are
never selected (Background, an inverted subject, still covers them, but there the layer shows
nothing). A selection added to a new mask (which shows everything) starts the mask from nothing;
**Replace mask with** keeps the mask's density and on/off. Refinement is the existing mask
tooling: Add/Subtract, Invert, Edge (contract/expand), Feather, Density, brush, mask on/off,
component rename, Remove layer mask. A result that arrives after another layer was selected is
dropped, never applied to it. Layer selections are of that layer's file, so syncing layers to
another photo keeps them correct.

**Detail on adjustment layers.** Texture, Clarity, Dehaze, Sharpening and luminance/colour noise
reduction on an adjustment layer filter the composite at the layer's place (an isolated group's or
clip run's own canvas when inside one) with the Detail renderer's neighbourhoods, then apply the
layer's colour settings to the filtered pixels, and mix the result back once through the layer's
blend mode, opacity and mask (`composite.adjustmentLayerPass`): the same as one combined effect at
any opacity. Radii are in full-resolution canvas pixels, as for local adjustments. Neighbourhoods
are alpha-weighted and the Clarity/Dehaze guide fills empty cells from the visible colours around
them (`detailRenderer.fillTransparentGuide`; before, a flat colour next to transparency brightened
by up to 12 codes at its edge), so clipped or grouped Detail has no fringe. On a transparent canvas
only the box of visible pixels is filtered. A stack with Detail is previewed on the CPU (the
existing Detail preview); bands carry a halo, so exports are seam-free and equal on the page and
the band workers. Image layers still carry colour settings only.

Fixes made on the way (they also affect local adjustments): a Detail pass inside a group drew on
the main canvas in the CPU preview, and a second Detail pass could be filtered from a backdrop
without the first.

**Accuracy and cost.** Unit tests (`pipeline/detailLayers.test.js`, `layerMaskGeometry.test.js`,
`segment/layerSource.test.js`): Detail then colour equals the independent one-step reference
exactly at partial opacity and in blend modes; masked results unchanged outside the mask; band
sizes 5 and 16 equal to the whole image; band workers equal to the page; preview composition with
four Detail layers in groups equal to the export; source → layer → canvas for seven placements on
two canvas sizes and two raster sizes; tap round trips at two zooms; preview vs evaluated masks
identical. `npm run check:editor:layer-masks` runs the whole workflow (a 6 MP background, a car
photo as a layer, Mask from Subject, Edge −20 and Feather 25, moved and rotated, Select Object by a
tap on the rotated layer, a clipped adjustment with Exposure, Temperature, Clarity and Sharpening,
undo/redo, PNG export, save and reopen). CPU cost at 6 MP (`node scripts/bench-layer-detail.mjs`,
one thread, i7-9700; the Interval 24 composition rebuilt): 4.1 s flat (+80 MB), 5.2 s as a clip
run in nested groups (+126 MB), 5.7 s with Detail over the whole canvas, 5.5 s with a selection-
masked image layer and a clipped Detail layer (+123 MB).

**Browser measurements** (`check:editor:layer-masks`; Windows i7-9700, headless Playwright,
SwiftShader WebGL, whole-browser peak memory; 6 MP background, 1100×1650 car layer). In every
environment the PNG export equals the Node reference on every pixel, Mask from Subject covers the
car (1.0) and not the sky (0.0), the Object tap lands within 0.003 of the source point under it on
the rotated layer, and save/reopen restores the stack exactly.

| | Subject on the layer | Object tap | Export with / without the Detail layer | Peak memory with / without |
| --- | --- | --- | --- | --- |
| Chromium | 11.4 s | 0.8 s | 5.6 / 2.5 s | 1499 / 1456 MB |
| Firefox | 93 s | 4.3 s | 2.1 / 1.8 s | 1952 / 1922 MB |
| WebKit | 16.6 s | 1.3 s | 2.8 / 2.1 s | 2091 / 2046 MB |
| iPhone 13 emulation (WebKit) | 15.5 s | 1.2 s | 2.7 / 2.2 s | 1904 / 1794 MB |
| Pixel 7 emulation (Chromium) | 12.5 s | 3.5 s | 5.1 / 2.5 s | 1487 / 1387 MB |
| Chromium without WebGL2 | 9.1 s | 0.9 s | 1.9 / 1.7 s | 1484 / 1400 MB |

The preview read from the renderer (`window.__photoEditorPreview`; Playwright's WebKit can
screenshot stale WebGL frames) equals the export once both are halved (3000×2000 preview, all
WebGL2 runs); the CPU preview (2048 px) is within a mean of 0.24 codes (p99 2). A transform alone runs no analysis and leaves the mask data unchanged. Genuine RAW layers
(Chromium, `LAYER_MASK_RAW_DIR`): Sony A7 III ARW, Nikon Z6 NEF, Canon 5D Mark IV CR2, Canon EOS R
CR3, Fujifilm X-T4 RAF and iPhone 12 Pro DNG were each masked by Subject on their LibRaw
development (confidence 0.84–1.0, 14.6–21.1 s) and exported at 3000×2000 (5.7–8.2 s). Merged HDR
photos cannot be image layers, so masks on HDR-derived layers were not tested. Phones are
emulated, not physical devices.

Difficult layers, judged visually (Chromium, published photos as layers): a car behind a chain-link
fence keeps the fence in its mask (it is in front of the car; confidence 0.63 and 0.87), a car
cut by the frame keeps the straight frame edge, a gull in surf and a car on a transparent cut-out
are isolated cleanly, windows keep the source's own pixels and shadows under cars are left out; a
bird in bare branches gets "nothing stands out" (Select Object or the brush instead). Fine hair
and fur were not in the test set. Extraction is never perfect: the outline is at analysis
resolution (1024 px long edge), refined with Edge, Feather and the brush.

## Intelligent selections

Masks panel → **Select**: Sky, Subject, Background (new local adjustments), Object (tap the photo);
inside a local adjustment's mask **+ Sky**, **+ Subject**, **+ Background**, the **Object** tool.
Each makes a `selection` component (`model/masks.mjs`), combined, inverted, faded, feathered and
brushed like any other component. Everything runs on the device (`src/editor/segment/`).

**Approach (Interval 23).** Compared on 21 published photos (cars, a motorcycle, buildings, skies,
birds, trees) before choosing, with the editor's own code (`npm run bench:selection`):

| Tried | Result | Used |
| --- | --- | --- |
| Hand-made sky cue (brightness, texture, colour, connected to the top) seeding SAM | selected dark trunks, light-blue car paint, water, lit windows | no |
| Sky U²-Net (MIT, 176 MB), weights quantised to 8 bits here (44 MB) | correct skies through branches, poles and lamp posts; no sky indoors, under trees, on water; IoU with the original model median 0.998 (83 photos) | Sky |
| U²-Netp salient object detection (Apache-2.0, 4.6 MB) | finds where the subject is; outlines are coarse | Subject (where) |
| SlimSAM-77 (Apache-2.0, 14 MB int8) | good outlines, but its encoder peaked at 1.7 GB | no |
| MobileSAM (Apache-2.0; 28 + 16 MB at 32 bits; 8-bit weights changed outlines, IoU down to 0.54) | outlines from a box or taps; 0.4 GB, 4.2 s per photo on one WebAssembly thread | Subject (outline), Object |

**Subject (Interval 23.1, `segment/subject.mjs`).** U²-Netp's raw peak gates it: below 0.7 nothing
stands out (benchmark: open landscapes ≤ 0.65, photos with a subject ≥ 0.77) and that is reported.
Otherwise SAM is prompted with each salient region above 0.5 and above 0.25 (box and most salient
point), the box around all of them, and the two most salient points alone; each prompt gives three
masks. Candidates are ranked on SAM's predicted quality and stability, the saliency they capture
and the non-salient area they add, and shape (a band across the photo, many pieces, a sliver, most
of the photo touching three edges). Separate salient objects of the same standing join (two swans).
When SAM confidently outlines a whole at least 3× larger that contains the best candidate (a car
around its tail light), the whole is chosen. **Next candidate** steps through the other distinct
answers; **Select again** returns to the automatic one. Background is that subject inverted; Object
prompts SAM with the taps (green include, red exclude; Alt or Exclude reverses), and
**Smaller/Larger part** steps through SAM's three answers. The SAM image embedding is kept for the
photo, so after the first Subject or Object every further one takes about a second.

**Sky (23.1).** Regions the network finds are kept only where sky can be: the main sky reaching the
top, regions next to it (within 3 % of the long edge: across a branch) or starting just below it.
Regions further down (a dark driveway at night, a reflection in a window) are dropped, and a dark
region must reach the top. A dark sky not spanning the whole top is flagged as easily confused.

Models run in `segment/selectionWorker.mjs` (onnxruntime-web 1.31.1, WebAssembly, one thread: the
site is not cross-origin isolated). They are served from `photography/editor-models/` (no other
origin; the editor's CSP allows none), fetched only on first use (Sky 44 MB, Subject 27.5 MB,
Object 25 MB; the buttons say how much is still to download), cached by the browser and checked
against their SHA-256 (size only without a secure context). The worker ends 90 s after the last
selection, returning its memory; Cancel ends it at once. The analysis image is the photo's
development (every global setting) without crop, rotation, local adjustments, layers, retouch or
watermark, at 1024 px on the long edge, rendered by the CPU renderer (also without WebGL2).

**Refinement.** Each model's coarse mask is refined against the analysis image: within a few pixels
of its edge, each pixel is compared with the average colour of the confident inside and outside
pixels near it (a local colour model, as simple matting), so the edge lands on the photo's edge and
mixed pixels (branches against sky) get partial coverage; elsewhere coverage is 0 or 1. Then
Edge (−100 contracts, +100 expands, up to 1 % of the long edge) and Feather (up to 2 %) apply.

**Data.** A selection stores its grid (8 bits, run-length coded, base64; usually 20–100 KB), kind,
algorithm version, confidence and an object's taps, never photo pixels. It is stored rather than
regenerated so a saved edit renders identically everywhere; **Select again** reruns the same kind
(and taps) and replaces the grid, keeping Edge, Feather and the rest. Grids larger than 300 000
characters are reduced (×0.75 until they fit); a photo holds at most 1 000 000 characters of
selections. Only local adjustments hold them (they are in the photo's own space, so they follow
crop, rotation and perspective), and they are never synced to other photos. Edit documents are
version 16; version 15 files read unchanged; older editors refuse version 16 files.

**Honesty.** Each selection stores a confidence (0–1): a heuristic from the models' own evidence,
**not a calibrated probability** (the panel says so). Below 0.7 (Sky) or 0.6 (Subject, Background,
Object) the panel gives the reasons in words (a band across the photo, a competing answer, salient
parts left out, background included, pieces, a sliver, an unsure outline, a dark sky) and suggests
Next candidate, Add/Subtract or Select Object. "No sky was found" and "No clear subject" are
reported, not guessed. Saved selections keep their grid and algorithm version
(`sky-u2net-int8/2`, `u2netp+mobilesam/2`, `mobilesam/2` since 23.1); older ones render exactly as
saved and change only with Select again.

**Benchmark (23.1).** `scripts/selection-benchmark.json`: 49 published photos and 9 previews of the
owner's RAW samples (cars, motorcycles, birds, architecture, skies, night, foliage, reflections;
**no people**: none of the usable photos is a portrait). Reference masks come from prompts placed by
hand, outlined by SAM, edge-refined and reviewed on overlays (`npm run selection:references --
--out <dir>`); they are SAM-assisted, not hand-painted, so boundary scores favour SAM, and skies
through branches are coarse. `npm run bench:selection -- --out <dir> --refs <dir> [--root
<checkout>]` scores IoU, precision, recall, boundary F (2 px), false-positive and -negative regions
(≥ 0.5 % of the photo) and warnings; reports and RAW previews stay outside the repository.
"Correct" is IoU ≥ 0.75, or nothing selected where nothing should be.

| Same photos and references | Interval 23 (main) | 23.1 |
| --- | --- | --- |
| Subject correct (51 judged) | 34 | 37 |
| Subject IoU mean / boundary F median | 0.754 / 0.79 | 0.827 / 0.89 |
| Subject wrong and not flagged | 11 of 17 | 7 of 14 |
| Subject right but flagged | 2 of 30 | 1 of 32 |
| Sky correct (47 judged) / IoU mean | 37 / 0.880 | 37 / 0.886 |
| Sky wrong flagged / right flagged | 8 of 10 / 2 of 29 | 8 of 10 / 2 of 29 |

Fixed: the frame-filling M3 (tail light only, IoU 0.12 → whole car), the spire, the lit arch bridge
(0 → 0.79), the Impreza behind a fence (0.08 unflagged → 0.38 flagged), the Afterglow sunset band
(0.9 confidence → flagged), and the night Subaru's driveway taken as sky (sky IoU 0.39 → 0.61,
flagged). Still wrong and not flagged: the backlit GT2 RS (0.65), a stone and a brick tower (part
only), rose hips, three landscapes where U²-Netp finds a lamp post, trees or dunes salient; sky on
two cars' reflective bodywork and the Afterglow treeline. 58 photos are a small collection: these
numbers do not establish general reliability.

**Models and memory (23.1).** SAM and U²-Netp weights are stored as 16-bit floats and cast back to
32 bits when the session is created (every SAM mask on the benchmark kept IoU ≥ 0.998): Subject
downloads 27.5 MB instead of 49 MB, all models 71.7 MB instead of 93.4 MB. Rejected: an 8-bit SAM
decoder (one mask fell to IoU 0.10) and encoder (0.54, Interval 23). Session options (memory
pattern, arena, optimisation level) did not lower memory: U²-Net's 320 × 320 intermediates dominate,
and a WebAssembly heap never shrinks, so the peak is about the largest single run (Sky ≈ 470 MB in
Node, all models ≈ 580 MB), freed only when the worker ends: 90 s after the last selection, on
Cancel, after a failure, or at once when the page is hidden. On phones and devices reporting
≤ 4 GB (`constrainedDevice`), sessions the current kind does not use are released first (Interval
23.2), so their space in the heap is reused: the peak stays near the largest kind instead of all
models together; a released model returns from the HTTP cache. A selection that sends nothing for
180 s is ended with an error (a suspended or dead worker); the status shows elapsed seconds and,
after 20 s, that some browsers run these models slowly.

**Speed.** One WebAssembly thread (Node, i7 class, quiet machine, 8 photos, main → 23.1): Sky median
2.8 → 2.6 s, Subject 6.6 → 6.5 s, then Background or an Object tap about 1 s. Browsers (first use,
models from the local preview server; Sky / Subject / Background / Object tap): Chromium 5.7 / 12.7
/ 3.4 / 1.1 s, WebKit 7.6 / 12.0 / 3.6 / 0.9, iPhone 13 emulation 18.7 / 11.4 / 8.6 / 0.9, Pixel 7
emulation 5.8 / 19.5 / 2.7 / 1.2, no WebGL2 5.7 / 14.3 / 2.4 / 1.0, Firefox 42 / 67 / 35 / 3.1
(Background reruns the candidates, slower than in Interval 23 in Firefox: 22 → 35 s). **Firefox** is slow on every run, not on loading: U²-Netp takes 21 s per inference
against 2 s in Chromium, after a 0.8 s session creation, so it is Firefox's WebAssembly speed on
onnxruntime's kernels, not download, initialisation or our pre- and post-processing. Four threads
would help (Chromium 2.0 → 0.5 s, Firefox 21 → 6.5 s) but need a cross-origin isolated page
(COOP/COEP headers, which GitHub Pages cannot send) and onnxruntime's thread worker bundled: not
done. WebGPU was unavailable in the test browsers. Phones were emulated on a desktop CPU; no
physical phone was measured.

RAW photos are selected on their development like any other (no per-format code). Genuine files
(`SELECTION_RAW_DIR`, Chromium): Subject found on a Sony A7 III ARW (0.75), Canon 5D IV CR2 (1.0),
Canon EOS R CR3 (0.91), Fujifilm X-T4 RAF (0.87), Nikon Z6 NEF (0.33, flagged) and an iPhone 12
Pro DNG (0.98); Sky on the DNG (0.88) and the CR3 (0.46, flagged), none reported on the others.
Merged HDR photos were not tried.

`npm run check:editor:selection` (Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation, no
WebGL2) runs Cancel, Sky, a full-size export (darker inside, unchanged where the mask is 0), Subject,
Background, Select again (identical grid), Next candidate and back, an Object tap, saving and reopening, and requires no
request to leave the site.

### Edge refinement (Interval 24.2)

A selection's grid is 1024 px; on a 24 MP photo one cell is about 6 px, so its upscaled edge is a
soft, stepped ramp of 10–20 px that also carries background texture (the analysis-size refinement
above, magnified). **Refine edge** (on for every new selection, a checkbox in the selection's
settings; turning it off is the before/after comparison) recomputes the edge from the original
pixels of the image the selection describes: the photo's file (or an image layer's own file),
decoded at its own size up to 6144 px on the long edge (RAW: developed with neutral settings, so
later edits never invalidate it), never the models again (`segment/refine.mjs`, `contour-colour/1`):

1. The grid's 0.5 contour is kept, sub-pixel, and its ramp narrowed to about 1.5 px.
2. Within a band of about one grid cell around it, each pixel's coverage is estimated from its colour
   against the inside and outside colours just beyond the band (simple matting), so the edge lands
   on the photo's own edge and mixed pixels get partial coverage. It is trusted only where the
   sides differ well beyond their own texture, both are sampled, an image edge is within reach, the
   pixel is a mix of the two colours (a reflection or highlight is not), and less with distance
   from the original contour. A guided filter smooths it; changes forming islands (a hole in a
   panel, a speck outside) are undone.
3. Edge and Feather apply afterwards at that resolution (Edge keeps a crisp ramp).

Only 128 px tiles near the outline are computed, each from its own window, so the result does not
depend on order or worker; the map holds 8-bit codes for those tiles (1–3 MB for a car at 24 MP).
Nothing derived is saved: a selection stores `refine: { version, radius }` (radius 0; a wider band
was measured and not offered, below), and edit documents are version 19. Version 18 files read
unchanged and are not refined (previously approved CMS treatments therefore render exactly as
approved until edited); version 18 editors refuse version 19 files.

**Where it runs.** `segment/refineClient.mjs` keys each map by its owner file, grid and settings;
one owner at a time is decoded and refined in a short-lived worker (Safari without worker canvas:
on the page), after edits settle (300 ms). Maps are registered on the page (LRU, 96 MB, 48 MB on
constrained devices); the preview shows the unrefined grid until its map is ready (the panel says
so). An export waits for every map it needs, registers them on its render workers, and fails with
a message rather than export an unrefined edge. Preview and export sample the same map, through the
same mask maps as before (layer transforms, flips, Crop & Transform, clipping, groups, Detail and
PNG alpha are unchanged). Select Object's draft is not refined until accepted. Merged HDR photos
have no original file, so their own selections are not refined (the panel says so).

**Choosing it.** Compared at full resolution with `npm run bench:refine` on 8 synthetic 6000 × 4000
scenes with exact alpha (real photos as backgrounds and paint; antialiased glass, spoke holes,
mirror stalk, 4 px antenna, wing struts, motion blur, defocus, branches, fur; the coarse grid from
the real Select Object path, or from the exact alpha where SAM picked another object) and 6
24 MP car photos with references made by SAM on native-resolution 1024 px windows along the outline
and reviewed on overlays (model-assisted, so they favour SAM-like hard edges). Scores within two
grid cells of the outline (where a refinement can act): mean |error| (SAD), coverage on background
(leak) and missing on foreground, boundary F (2 px).

| Tried | Result | Used |
| --- | --- | --- |
| Colour guided filter of the upscaled grid | SAD 0 to −6 %, boundary F +0.03–0.1, background texture copied into the mask | no |
| Joint upsampling / sharpening alone | leak −50 %, but edges stay where the 1024 px grid put them | step 1 |
| Colour model, box windows, unguarded | best synthetic scores; on real cars blocky chunks cut from a dark bumper on asphalt, tyre tread punched out, sky reflections removed | no |
| Colour model with the guards above (final) | as below | yes |
| Wider band (radius 0.5, 1) | motion blur SAD 0.167 → 0.159; branches 0.150 → 0.174, defocus and cars worse | not offered |

| Same inputs, full resolution | Grid (24.1) | Refined |
| --- | --- | --- |
| Synthetic cars (building, dark on dark, reflective) SAD / leak / boundary F | 0.229 / 0.100 / 0.610 | 0.126 / 0.039 / 0.676 |
| Motion blur, defocus SAD / boundary F | 0.193, 0.184 / 0.503, 0.523 | 0.167, 0.123 / 0.499, 0.587 |
| Branches, fur (good grid) SAD / leak | 0.257, 0.294 / 0.119, 0.118 | 0.150, 0.256 / 0.051, 0.048 |
| 6 car photos: boundary F | 0.18–0.37 | +0.016 to +0.057 on all 6 |
| 6 car photos: SAD / leak | — | −7 to −24 % / −9 to −45 % |
| Pixels > 6 px on the wrong side ("holes" in the band) | — | photos −4 to +5 % (5 of 6 worse); synthetic +1 to +11 % on 5 scenes, −33 % on 1 |

Failures, reported: where the models' outline is wrong (a dark side window left out, a wing or
roof louvres missed) the refined edge is the same wrong outline, only crisper; parts the grid misses
entirely (antenna, wing struts, most spokes, fence wires: thin-structure recall unchanged, ≈ 0–0.35)
are not recovered; fur and branch tips stay coarse; a motion-blurred edge is made no softer than
the grid's. Glass and reflective panels are kept as the grid had them (never made transparent).
Use Add/Subtract brushes for these; brushes are separate components and unaffected by refinement.
14 inputs do not establish general reliability; no portraits were available.

**Cost.** Node (i7 class, one thread): 0.9–2.6 s per 24 MP owner when quiet; about 65–70 MB of
working memory beyond the 96 MB decoded guide; maps 1–3 MB each (three refined 24 MP layers: 6.8 MB).
Browsers (`check:editor:layer-masks`, 1100 px layer): refined within 1–2 s after the Edge/Feather
edits settle in Chromium and Pixel 7 emulation; exports unchanged in shape (the map is reused).
A 24 MP owner's decode for refinement costs as much as decoding it for an export (≈ 96 MB, RAW:
a full development), once per owner and settings.

**Checks.** `refine.test.js` (offset edges land on the image edge, interiors exact, no holes,
transparency, Edge/Feather, tiling independence, cancellation), `refineClient.test.js` (schema,
keys, annotation identity, the worker job, failures, cancellation, banded export on fake workers
equal to the page). `check:editor:layer-masks` refines the car layer's Subject and Object
selections and requires the PNG export to equal a Node reference that refines them too: bit-exact
in Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2 (the refinement is
deterministic across engines); preview vs export mean difference 0 (no WebGL2: 0.24).
`check:editor:selection` (Chromium, WebKit, iPhone 13) and `check:cms:editor` (Chromium, WebKit) pass
with refinement on. Genuine RAW layers (`LAYER_MASK_RAW_DIR`, Chromium) refined and exported from
their development: Sony A7 III ARW, Canon CR2 (2) and CR3 (2), Fujifilm RAF (2), Nikon Z6 NEF and
NRW (2), Olympus ORF, Pentax PEF, Panasonic RW2 (2), DNG (4). Not refined: the OM-1 ORF (no subject
found, a landscape) and three high-efficiency NEFs (refused on import since Interval 21). A merged
HDR exported to a file and imported as an image layer is an ordinary image (refined); a merged HDR
photo's own selections are not.

**Physical iPhone (not tested; emulation is WebKit on Windows).** On an iPhone 16e in Safari:
import a 24 MP JPEG, add a car photo as an image layer, Mask from Subject, wait for "Edge refined",
toggle Refine edge, brush Add/Subtract at 200 % (no stroke from a pinch), move and rotate the layer
(no new "Refining"), add a clipped Detail adjustment, export a PNG; background Safari during
refinement and return (it refines again); repeat the selection and export three times without a
tab reload.

### Recover Detail (Interval 24.3)

Edge refinement cannot add what the 1024 px grid misses entirely (an antenna, a wing strut, a
mirror stalk). **Recover detail** (a selected selection's settings, with Refine edge on) is a brush:
paint over the missing part, a little wider than it; it is looked for in the original pixels under
the stroke (`segment/recover.mjs`, `recover/1`), in the same worker pass and map as the refinement,
before Edge and Feather:

- The background is the ring of pixels just outside the stroke (not selected), as up to four
  colour clusters per 32 px block. The part's colour is that of the clear outliers near a pixel
  (else of the whole stroke). A pixel is structure when it is closer to the part's colour than to
  its nearest background cluster and clearly unlike that cluster; its coverage is its position
  between the two colours (simple matting), so thin parts and edges get partial coverage.
- Only parts joining the selection, or spanning half the stroke, are kept; small enclosed holes (a
  highlight on a wing) are filled; nothing is ever added outside a stroke.
- Where the part does not stand out from its surroundings, nothing is added and the panel says
  which strokes found nothing: the Add brush is the fallback. **Undo last stroke** and **Clear
  recovered detail** remove strokes; undo/redo, Subtract and Erase work as before.

Strokes are stored on the selection (`recover: { version, strokes }`, the brush stroke format in
the mask's space, so they follow layer transforms and count in the photo's point budget; radius at
most 10 % of the short edge); edit documents are version 20 (version 19 files read and render
unchanged, version 19 editors refuse version 20). While a new stroke is computed, the preview keeps
the selection's previous refined map; exports wait for the exact one. Long strokes are processed in
512 px pieces, each in its own window.

**Measured** (`scripts/refine-bench/recover.mjs`, the four synthetic 24 MP scenes of Edge refinement:
antenna, wing and two struts the grid misses; the same strokes for every method):

| Scene | Add brush: recovered / px added wrongly | Recover detail | Automatic (outline band, no strokes) |
| --- | --- | --- | --- |
| Car over stone | 0.99 / 48 939 | 0.79 / 197 | 0.003 / 727 |
| Dark car at night | 0.87 / 48 912 | 0.68 / 16 | 0.03 / 792 |
| Light car over trees | 0.99 / 48 781 | 0.59 / 205 | 0.003 / 174 |
| Motion-blurred car | 0.95 / 55 758 | 0.93 / 1 008 | 0.01 / 545 |

Automatic recovery (the same detection along the whole outline) found almost none of the missing
parts and added more wrong pixels than right ones (a part is far from the outline, or looks like
background beside it), so it is not offered. Rejected on the way: one mean and spread for the
background (a sky, a white trim and a brown wall around a stroke made a black antenna look like
background), a threshold on distance in units of the background's spread instead of the nearest-
colour decision (recall 0.59–0.86; and an antenna over a dark window was lost), growing from
recovered parts into anything unlike the background (leaked into the road on a real photo).

**Brush size matters.** Recover detail has its own brush (1.2 % of the short edge by default, [ and ]
change it): the ring must be the part's immediate surroundings. With the Add brush's default (6 %)
over a 3 px antenna on a house facade, background the ring never saw (a patch of siding) was added
beside it. A 3 px antenna drawn over the 350Z layer's facade at four positions, each painted five
times ±3 px off: with brushes of 0.8–2 % it was recovered in 51 of 60 strokes (69–103 % of its
pixel count at 0.8–1.2 %; up to 118 % at 2 %, its soft edge and a few pixels beside it); where it crosses a dark window it can be lost (a few strokes
found nothing: reported, Add brush). Two failure modes remain: a dark line crossing the stroke and
joining the part (a gutter's shadow line behind the antenna) is added within the brush width, as a
small cross (Subtract or Erase it); a part wider than the stroke spills into its surroundings, which
then count as background, leaving notches in it (paint over all of it). **Real photos** (no reviewed references: judged on crops). The Emira's missing black mirror: only its darkest parts (its shell
reflects a sky as grey as the road). The Huracán's missing rear wing: almost nothing (wider than
the brush; the ring falls on the wing itself). Whole parts are better selected with **Object** (a
tap); Recover detail is for thin ones. No portraits, fur or fences with references were available.

**Checks (24.3).** `recover.test.js` (a thin part joined to the selection, nothing outside strokes,
detached background parts dropped, low contrast adds nothing, partial coverage, transparency,
Edge/Feather after recovery, determinism, scattered surroundings, bounded windows, v20 strokes and
budget, keys, preview fallback vs exact export). `check:editor:masks` and `check:editor:selection`
(Chromium, WebKit), `check:editor:mobile` and `check:cms:editor` (Chromium, WebKit) pass; genuine
RAW layers (ARW, CR2, CR3, RAF, NEF, DNG) are refined from their development as before (recovery
uses the same guide; no RAW stroke was run in a browser). An HDR exported to a file and imported as a
layer is an ordinary image. `check:editor:recover` (Chromium, the harbour ORF as a layer): a stroke
over the mast Subject left out recovers it (6 274 canvas px changed, none outside the stroke; one
dark sliver beside its foot is wrong); a second stroke and an Edge change before the first result,
undo and redo, tool and layer switching and a cancelled export leave the same result; a fresh
session's export of the saved file is identical (no stale map); a version 19 file renders
identically in this editor and in main. No physical iPhone was available: the checklist above applies, plus a
Recover detail stroke with a finger at 200 % (no stroke from a pinch).

**Colour decontamination** (replacing edge colours by the subject's) was measured and not added: on
the synthetic scenes the halo over white or black (mean 8-bit error in the edge band) was 66–79 with
the refined alpha, 1–2 with the exact alpha, and changed by under 1.2 with decontaminated colours.
Halos come from coverage, not from background colour in the edge pixels.

**Cost.** Recover detail adds 0.35–0.6 s to a 24 MP refinement for four strokes (Node, one thread),
15–51 MB of working memory beyond the decoded image, a few hundred bytes per stroke in the edit.
Browsers (`check:editor:layer-masks`, a Recover detail stroke over that antenna): 349–411 of its
≈ 470 px recovered; painting 0.2–1.1 s (only the stroke's outline is drawn while painting), the
result 1.1–1.5 s later (Chromium, Firefox); the PNG export equals the Node reference with the stroke
applied in Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2 (iPhone: 461 px).

## Retouch (Remove, Spot Heal and Clone Stamp)

`model/retouch.mjs` (data), `pipeline/retouch.mjs` (rendering), `ui/RetouchTool.jsx` (on the
photo), `ui/RetouchPanel.jsx`. Edit document v12 adds `adjustments.retouch`; v11 and older read
with none.

- **Data, never pixels:** each operation is one stroke `{ id, type: 'heal' | 'clone', enabled,
  points, radius, hardness, opacity, spacing, offset }`, in the photo's space before Crop &
  Transform: points normalised to its oriented width and height, radius a share of the short
  edge, `offset` source − target. So repairs stay put at any zoom, pan, preview or export size
  and after any crop, turn, perspective or RAW development change. Limits: 200 operations,
  1 000 points per stroke, 20 000 per photo.
- **Order:** stage 0, on the source pixels (decoded JPEG/PNG/WebP, developed RAW sensor data,
  or the finished HDR merge) before white balance, every other adjustment, Detail, geometry,
  masks, layers and the watermark. Operations run in order, each reading the result of the ones
  before. Image and text layers are not retouched (the base photo only).
- **Clone:** a feathered copy (hardness, opacity, stamp spacing) from the offset source; the
  offset is fixed at the stroke's first point. Aligned keeps it for later strokes until a new
  source is set (Alt/Option-click, or Set source then a tap).
- **Heal:** the same copy plus a correction field: target − source on a ring around the stroke,
  interpolated inside by relaxing Laplace's equation on a grid of 48 cells across the stroke's
  box (400 Gauss–Seidel passes). Texture from the source, tone and colour from the target's
  surroundings; no patch edge, halo or seam (tested). The source is found when the stroke ends
  (`findHealSource`: 120 nearby offsets scored on surrounding luminance and texture, clear of
  the stroke and the photo's edges) and saved, so exports never search again; drag the source
  handle to choose another. Not content-aware fill: large or structured areas need Clone.
- **Remove (R, edit document v13):** a `remove` operation (offset unused; optional `source`, a
  normalised rectangle) fills the brushed area content-aware (`pipeline/inpaint.mjs`): a
  coarse-to-fine pyramid (coarsest level ~24 px across the hole), at each level PatchMatch
  (7×7 patches compared on colour and luminance gradient, propagation and random search) and
  voting weighted by match quality and by confidence (patches anchored near the hole's edge count
  more, ×1.3^-distance), sharper at the finest level, which then takes each pixel from its best
  patch. Each further target reusing a source patch pays half the typical patch distance, so large
  fills do not repeat one patch. It copies from the photo within one hole-extent around the
  stroke (never from a round guard band of 15% of the brush radius next to it, often the object's
  fringe), or only from the chosen source area. The inner brush is replaced outright; the outer
  half of the falloff feathers, except rim pixels whose colour is much closer to the brushed
  interior than to the photo just outside the guard (the object reaching into the soft edge):
  those are replaced fully, so no faint ring of the object survives. Deterministic (seed from the
  operation id); same code in preview and export. Fills run in a worker (`inpaintClient.mjs`)
  with progress and Cancel; a newer edit or a superseding fill ends the worker (a fresh one starts),
  so fills never queue behind abandoned ones; export workers fill synchronously.
  **Measured** (`npm run bench:remove`, Node 24, same 24 MP photo and machine for both
  versions): 40 px radius 0.18 s, 120 px 1.02 → 0.91 s, 240 px 4.7 → 3.4 s; peak memory above the
  loaded photo +10, +66 → +45, +216 → +162 MB (the Interval 20 figures of 0.12/0.52/2.0 s and
  +50 MB came from a different set-up and are not comparable). Preview fill ~0.2 s, about 0.7 s
  from stroke end to the filled preview (Chromium, real GPU).
  **Quality** (17 scenes × 3 seeds: 9 that already worked, 8 large objects on structure and
  texture; truth known for each): against Interval 20, the already-good set's colour error
  4.0 → 2.8 and seam 1.7 → 1.0 (small brick 14.5 → 4.7); the hard set's repetition 0.15 → 0.0,
  object leak 2.1 → 0.8, seam 6.9 → 5.6, colour error 17.9 → 17.5. Tried and rejected: a coarser
  start (36/48 px; easy scenes 2.8 → 6.7), 5×5 or 9×9 patches (worse, or +50% time for a small
  gain), a max-pooled edge channel (helped fences, hurt small brick), other weights (noise).
  Clean on skies, walls, brick, grass, gravel and pavement for small and medium objects, thin
  wires, and at the photo's edge; large objects on irregular texture no longer repeat patches.
  **Structure guidance** (`pipeline/structure.mjs`): where the hole is at most 320 px across
  (else the pyramid level where it is), coherent colour edges in a ring around it (Di Zenzo
  tensor, so a grey rail on green counts) vote in a Hough transform; each line gives the ends
  that run into the hole, with a fitted direction and a colour profile across the edge. Two ends
  pair only when their tangents point at each other as a straight line or a circular arc (at most
  20° from the chord, ends at most ~5% of the gap off line) and their profiles match (or, across a
  background change such as a pole over a kerb, correlate in shape with the line colour shared);
  confidence ≥ 0.45, each end used once, at most 6 guides, at most one crossing (both ≥ 0.7). The
  path (known part traced outward along the edge, bridging gaps up to 10 px; Hermite curve through
  the hole) becomes a sixth patch channel: within 6 px of a guide (full-size pixels) its signed
  distance, so a pixel near a structure must come from the same place across that structure, with
  a fifth of the reuse penalty; other pixels ignore it. Three or more parallel guides among many
  unexplained edges (brick joints, tile grout) count as texture: no guidance. No guide, no change:
  the fill is then byte-identical to Interval 19.
  **Measured** against Interval 19 (`bench:remove`, baseline 4357bd3, 3 seeds, same machine):
  the 9 regression scenes are unchanged (byte-identical); 11 structure scenes: colour error
  12.9 → 12.0, continuity 0.64 → 0.74, invented edges 0.32 → 0.18 (wires 0.16 → 1.0 continuity,
  lane lines 11.6 → 7.3, curved kerb 9.1 → 5.2, pole over kerb 10.4 → 8.5); hard set 17.5 → 16.4
  (rail sleepers 43.6 → 35.3). Worse: synthetic railing 6.1 → 6.7 (rail continued, posts ending
  in the hole misaligned). 24 MP: 40 px 0.18 → 0.25 s, 120 px 0.91 → 1.02 s, 240 px 3.37 →
  3.53 s; peak memory +10 → +17, +46 → +50, +170 → +155 MB (features now exist per level only
  while it is filled). Detection is most of the added time (~60–150 ms cold, guides or not).

  **Limits:** a structure seen on one side only, dashed markings broken by the mask, dense grids,
  and a second line crossing a guided one below 0.7 confidence are left to the patch fill (not
  continued); posts that end inside the hole may come back misaligned; along a guide, colour can
  drift where lighting changes along the structure. Dense foliage comes out softer. It never
  reconstructs what was hidden behind an object and is not suited to removing people: choose a
  source area or use Clone there.

- **Preview:** a retouched copy of the proxy. Appended operations are applied in place and only
  their box is uploaded to a second GPU texture (before/split still read the untouched one); a
  clone stroke in progress is drawn from one snapshot per stroke. Other changes rebuild the copy.
  The 1:1 view decodes its crop with retouch applied.
- **Export:** applied in every path (worker, band workers, RAW, HDR) to the source at the export's
  decode size; canvas paths read one operation's region at a time (no full-size copy). Preview
  and export share the code: a PNG export equals the Node reference exactly.
- **Never copied:** presets, recipes, paste and sync leave retouch out (tested); a clone source
  is forgotten when another photo is selected.
- **Measured** (`check:editor:retouch`, Chromium 141 on the real GPU): stroke preview 3.6 ms per
  pointer move in the page (~35 ms per move including two frames), commit 5.5 ms, first heal on
  a 4096 px proxy 28 ms (24 MP JPEG proxy 42 ms), heal click to visible preview ~0.5 s; 24 MP JPEG
  export 0.66 s; genuine A7 III ARW 4024×6024 PNG 4.8 s, D3100 NEF 3084×4644 3.4 s, changed only
  inside the repairs. Headless SwiftShader redraws are ~0.75 s per move (software WebGL).

- **Touch:** one finger paints; a second finger drops the stroke and pinch-zooms (two fingers
  also pan). No stroke starts while another finger is down, so a finger landing again during a
  pinch never paints. **Pan** (zoom bar, shown while a retouch brush is on) lets one finger move
  the photo instead. Set source on touch follows the finger with a marker and takes the point
  where it lifts. A stroke in progress is dropped (never committed) when the tool or photo
  changes. Source handles and panel controls are 44 px on touch screens.

**Manual iPhone 16e Safari check** (emulation is not Safari; run on the phone, Vercel preview):
1. Open a 24 MP JPEG and a RAW; Adjust tab → Retouch → Remove. Paint one finger over a small
   object at 100% and at 3× zoom: the stroke follows the finger with no lag or page scroll.
2. Start a stroke, put a second finger down, pinch; lift one finger and put it down again
   while the other stays: no repair is added and nothing is painted.
3. Zoom in, tap **Pan**, drag one finger: the photo moves, nothing is painted; tap Pan again.
4. Clone Stamp → Set source: touch, slide to the exact spot (the dashed ring follows), lift;
   paint: the copy comes from where the finger lifted. Drag a repair's source handle.
5. Paint a large removal: "Removing… n%" appears below the notch area; tap Cancel (easy to
   hit): the photo is unchanged. Paint again: it fills.
6. Paint along the screen edges and near the home indicator: no Safari back swipe, no page
   scroll, controls clear of the notch and home indicator in portrait and landscape.
7. Start a stroke and switch tools or photos mid-stroke: no repair appears.
8. Size and Hardness sliders and the Retouch header are easy to hit; Undo/Redo step repairs.
9. Rotate 90° and crop, then export full size: repairs stay on their objects.

## Masks and local adjustments

**Using them** (Masks panel, below Layers; Adjust tab on phones). **New local adjustment →
Brush, Linear or Radial** adds an empty local adjustment with that tool on: paint, or drag on the
photo to place the gradient (+ Brush, + Linear, + Radial add a component without a pointer).
While a local adjustment is selected, the Adjust panel shows only **its** Light, Color, HSL and
Detail (labelled "local …"); select it again to edit the photo. With an image, text or
adjustment layer selected, **Add mask to "…"** gives it a mask (starts as "Everything selected":
paint Erase or subtract to hide). For the selected mask: Amount (local adjustments), Mask on
(layer masks), Invert mask, Start with nothing/everything, Density, overlay (tint colour or the
mask in greyscale), the component list (add or subtract, invert/"Outside", opacity, feather,
duplicate, delete, turn off), numeric X, Y, angle and transition (linear) or radii and angle
(radial). On the photo: brush (size, hardness, stroke opacity, Paint/Erase, Alt erases while
held, pen pressure narrows strokes; a ring shows the brush), drag to create a gradient, drag its
handles (linear: start = full effect, end = none, centre moves; radial: centre, both radii,
rotation). Gradient centres are focusable: arrow keys move them (Shift: larger steps), Delete
removes. Keys: M tool on/off, O overlay, X paint/erase, [ ] brush size, Esc ends the tool.
While a tool is on, one pointer paints or drags (the photo does not pan, the page does not
scroll); a second finger cancels the stroke (the mask returns to what it was before it) and the
two fingers pinch-zoom around their midpoint, lifting one pans; with the tool off one finger
pans. Handles are 44 px on touch screens. Every stroke or drag is one undo step.

**Model** (`model/masks.mjs`, plain data in the photo's settings). A mask is
`{ space, base, enabled, invert, opacity, components }`; a component is a brush (`strokes`), a
`linear` (`x0, y0` full → `x1, y1` none, `feather` 0 = straight ramp … 1 = smooth curve) or a
`radial` (`x, y`, radii `rx, ry`, `rotation`, `feather` = share of the radius that fades), each
with `id`, `name`, `enabled`, `op` (`add`: m + c − m·c; `subtract`: m·(1 − c)), `invert`,
`opacity`, applied in order from `base` (0 or 1); the mask's invert and density apply last, so
combining is deterministic. A stroke is `{ mode: add|erase, radius, hardness, opacity, points:
[[x, y, pressure]…] }`: capsules along the path (no gaps however far apart the points are), a
pixel's coverage within one stroke is its maximum (a stroke does not build up over itself),
strokes combine like components. Pressure scales the radius (0.2–1 ×; mice and touch use 1).
Flow is not implemented. Points are recorded every 1.5 screen px or 15% of the radius, so a long
stroke is a few hundred points (about 25 bytes each).

| Owner | Space (coordinates) | Follows |
| --- | --- | --- |
| Local adjustment (`adjustments.local`) | `image`: the photo as imported, before Crop & Transform | the photo's content through crop, rotation, flips, perspective, stretch and resize |
| Adjustment and text layer (`layer.mask`) | `canvas`: the output frame | the composition, as layer positions do |
| Image layer (`layer.mask`) | `layer`: the layer's own box | the layer when it moves, rotates or flips |

Positions are fractions of the space's width and height (gradients may start outside it,
−2…3); radii in units of its short edge, so circles stay round. Screen, zoom and pan are only
used to convert the pointer into these units. A local adjustment is `{ id, name, enabled,
amount, mask, settings }`; `settings` holds non-neutral Light, Color, HSL and Detail values.
Limits: 16 local adjustments, 16 components per mask, 400 strokes, 2000 points per stroke and
40 000 brush points per photo (local adjustments first, then layer masks), which keeps edit
documents within 4 MB. Imported masks are validated like every other setting: unknown types,
bad ids and non-numbers are dropped or defaulted, coordinates and radii clamped, and the space
is the owner's whatever the file says.

**Rendering** (`pipeline/mask.mjs`, `composite.mjs`). A mask is evaluated per canvas pixel: its
centre is mapped into the mask's space (a homography: identity, the geometry's output → source
matrix, or the layer matrix), shapes are evaluated there, and the coverage is stored as 8-bit
codes. It scales a raster pass's alpha (`αs` = alpha × edge coverage × opacity × mask) or an
adjustment's opacity per pixel, so blend modes, layer opacity and transparent edges behave as
without a mask. Hard edges are antialiased over one canvas pixel. Local adjustments are passes
directly above the finished photo and below the layers, in list order: the Detail settings as a
Detail pass (`detailRenderer.mjs` with only those settings, its guide from the composite so far),
then Light, Color and HSL through the adjustment-layer renderer, both mixed back by mask ×
amount. They act on the 8-bit finished photo (after its global settings, including Creative
grain and vignette), like adjustment layers, not on the linear RAW or HDR data. Neutral settings,
amount 0 and empty masks add no pass. Preview: the GPU reads a mask texture computed by the same
code on the page (exactly the CPU's codes). A local adjustment with Detail is composited on the
CPU over the GPU's own frame (read back once per change of the photo's settings), or over the
CPU Detail frame (draft, then final) when the photo itself needs the CPU; labelled either way
(see Interval 16.6). Exports evaluate masks band by band at the
export's size; Detail passes read a halo of rows around each band from the unchanged composite
and render only the rows and columns their mask covers, so tiles have no seams. On desktops the
page computes a Detail pass's guide once and its bands run on the render workers (each with its
halo of unchanged rows; a result is written back only when no band still to be sent reads its
rows); masked adjustment passes render only the box their mask covers. While the brush paints,
the edited mask keeps its finished strokes' coverage, each component's coverage and the codes,
so a new point, a new stroke or a brush's first stroke recomputes only the box its segments
touch (a dirty rectangle); any other change (a moved gradient, undo) evaluates in full. Exports
skip bands outside a mask's bounds (`maskBounds`: strokes, ellipses, the near side of a linear
gradient; inverted masks are unbounded). Masks of more than six components skip
the cache; it holds two brush components and is released when the brush is put away. All three
give the same codes and pixels as before (tested, `pipeline/localPerf.test.js`). Clipping masks (a layer clipped to the one below) are **not built**: they would need
nested passes and a second alpha source per pass, and no control is shown for them.

**Projects.** Version 10 documents add `local` and `layer.mask`; version 9 files open unchanged
(tested with a document written by the Interval 12 editor). Masks are geometry and paths, never
bitmaps. Presets never contain masks or local adjustments; Paste never copies them; **Sync…**
copies **Local gradients** only when ticked: linear and radial components with their settings
(brush components are dropped, and a local adjustment left with nothing is not copied); **Layers**
copies layer masks with the stack. A local adjustment's `settings` are kept apart from its
`mask`, so reusable values can be applied without touching a photo's masks or layers.

**Accuracy and measurements** (`npm run check:editor:masks`; Windows i7-9700, headless
Playwright, Chromium on SwiftShader):

- **Parity**: masked passes (an image layer masked in its own space in three blend modes, an
  adjustment layer masked by a gradient, brush strokes and a subtracted radial, a local adjustment
  under crop, rotation and perspective): raster passes 0 codes, adjustment passes ≤ 1 code from the
  CPU reference in Chromium 141, Firefox 142 and WebKit 26.
- **Exports** equal the Node reference **exactly** in all six environments (Chromium, Firefox,
  WebKit, iPhone 13 and Pixel 7 emulation, no WebGL2): a gradient dragged while zoomed, a
  brush with an erase stroke, a radial with Clarity; then geometry with a masked Multiply
  adjustment layer, a masked image layer and a fourth local adjustment. Saving, reloading and
  reopening gives the same masks and the same pixels. A 24 MP PNG with a Dehaze gradient and a
  Clarity/Sharpening radial equals the reference (Chromium), so band boundaries leave no seams.
- **Genuine** (A7 III ARW, DSC09640): a sky gradient, a radial with Clarity and a brush; every
  sampled pixel farther than the Clarity halo from all three masks is unchanged (0 of 710 207 in
  Chromium; 0 of 488 474 in Firefox, with geometry). A masked text layer (erase stroke) and a
  merged RAW HDR (DSC09640–42) with a local gradient (exposure, Dehaze) export in Chromium.

| | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| Gradient drag · brush move to painted frame (median, 600×400) | 84–133 · 150 ms | 40–55 · 46 ms | 93 · 79 ms |
| Local Clarity to the final CPU frame (600×400) | 270–330 ms | 205–210 ms | 258 ms |
| 24 MP, Dehaze gradient + Clarity radial: export · peak · after | 25 s (PNG) · 1.76 GB · 1.36 GB | 22 s (JPEG) · 1.90 GB · 1.40 GB | 20 s (JPEG) · 1.94 GB · 1.26 GB |
| Genuine ARW (6024×4024) with three local adjustments: PNG export · peak | 14.8 s · 1.89 GB | 22.2 s · 2.44 GB (geometry, 5420×3419) | not run (LibRaw crash) |
| Merged RAW HDR + local gradient: JPEG export · peak | 24.3 s · 2.48 GB | not run | not run |

Mask evaluation (Node, same machine): a linear or radial over a 2048×1365 preview 80–90 ms; a
400-point brush stroke 232 ms from scratch and 34 ms per new point while painting (p95 38 ms).
Single-thread local Detail at 24 MP: 2.1 s (Clarity radial) to 3.8 s (Dehaze over a half-frame
gradient). Phones (emulation): brush frames 80 ms (iPhone 13) and 150 ms (Pixel 7), list rows and
handles 44 px, no sideways scroll, no global `overflow: hidden`; touch painting does not pan.
Without WebGL2 the brush frame is 69 ms. RAW decoder concurrency is unchanged (one at a time).

**Interval 15** (same machine, 2026-10-29; Chromium rows are one run each of
`check:editor:masks` on `main` and on this branch, genuine files from `2026-10-23 hdr`):

| | Before | After |
| --- | --- | --- |
| Brush, per new point, 2048×1365 (Node, median · p95) | 32 · 37 ms; 69 · 78 ms with a radial in the mask | 1.0 · 1.8 ms; 1.1 · 1.9 ms |
| Masked exposure pass, 24 MP, gradient over 40% (Node, one thread) | 2.70 s | 2.00 s |
| 24 MP PNG, Dehaze gradient + Clarity radial (Chromium) · peak | 26.4 s · 1.72 GB | 19.1 s · 1.84 GB |
| Genuine ARW, three local adjustments · peak | 15.0 s · 1.87 GB | 10.9 s · 1.78 GB |
| Merged RAW HDR + local gradient · peak | 24.1 s · 2.51 GB | 20.7 s · 2.37 GB |
| Brush move to painted frame · gradient drag · local Detail preview (Chromium, 600×400) | 153 · 101 · 293 ms | 150 · 149 · 351 ms |

Every export still equals the Node reference exactly. The 24 MP peak rises about 115 MB (band
copies held by the Detail workers). In the browser the brush frame did not change: mask maths was
no longer its cost; the rest (React update, mask texture upload, the headless software GPU) was not
profiled further. The gradient-drag and Detail-preview rows moved with single-run noise only (those
paths do not use the changed code on the GPU preview); treat them as unchanged until repeated.

**Interval 16.5: brush responsiveness** (same machine, 2026-10-29; `npm run check:editor:brush`
with `CHECK_GPU=1`, one run each on `main` and this branch, 60 moves painted one per animation
frame from inside the page, so input timing is the browser's own):

| Brush on a 24 MP photo (4096 px preview) | `main` | After |
| --- | --- | --- |
| Chromium, real GPU: input → preview draw, p50 · p95 | 509 · 530 ms | 12 · 53 ms |
| Chromium, real GPU: frame interval p50 · p95 (FPS) | 517 · 550 ms (2) | 16.7 · 50 ms (33) |
| Genuine A7 III JPEG (DSC09640): input → draw p50 · p95 | 513 · 534 ms | 11 · 36 ms |
| No WebGL2 (CPU preview): input → draw p50 · p95 | 129 · 138 ms | 3.7 · 39 ms |
| iPhone 13 emulation (WebKit): input → draw p50 · p95 | 522 · 567 ms | 7 · 37 ms |

The cost was not mask maths, React or WebGL: a CPU profile of the stroke put ~445 ms of each
~520 ms frame in the mask overlay, which allocated a four-element array per pixel of the whole
preview on every move. The overlay now maps coverage codes through a 256-entry table into one
reused `ImageData` and, while painting, redraws only the box the new segment changed: the mask
cache reports that box with a version (`rasterizeMask(...).change`), so a box is applied only
over the raster it follows. The check asserts that the overlay painted box by box equals a full
redraw (alpha exact; premultiplied colour within canvas rounding). What is left per frame is the
cached mask update and the full-frame R8 texture upload (~8 ms together at 4096 px); the first
point of a stroke still costs ~750 ms in Chromium (WebGL program link for the first masked pass
and the first full rasterisation). Headless Chromium without `CHECK_GPU` uses SwiftShader (frames
of seconds at 4096 px) and the Pixel 7 run is software-rendered too: use them for function, not
speed. Exports, the GPU and CPU compositors and the codes are unchanged.

**Interval 16.6: first stroke, local Detail, exports** (same machine, 2026-10-29; Chromium with
`CHECK_GPU=1`, one run each of `main` and this branch unless noted; `check:editor:brush` with
`BRUSH_LOCAL=clarity BRUSH_MOVES=30` for local Detail).

| | `main` | After |
| --- | --- | --- |
| First brush point → stroke on screen (24 MP, 4096 px preview) | 778 ms | 39–41 ms |
| Longest of the first four frames · per-move input → draw p50 | 733 · 7.6 ms | 16.7 · 7.6 ms |
| Mask cost at a new stroke: first stroke · later strokes (Node, 4096 px) | 500 · 168 ms | 10 · 5 ms |
| Local Clarity brush, first stroke 0.5 s after setting it: moves showing Clarity · release stall · release → final | 0 of 29 · 1266 ms · 3.9 s | 0 of 29 (still filtering) · 7–11 ms · 0.27–0.82 s |
| Same, a later stroke, or the first after a 3 s pause | not measured | 29–30 of 30 · 6–10 ms · 6–9 ms |
| 24 MP, four local passes, compositing on one thread (Node) | 6.4 s | 4.2 s |
| Exports (`check:editor:masks`, SwiftShader): 24 MP PNG, Dehaze gradient + Clarity radial · peak | 18.0 s · 1.77 GB | 7.4 s · 1.65 GB |
| Genuine ARW, three local adjustments · peak | 9.7 s · 1.61 GB | 7.9 s · 1.50 GB |
| Merged RAW HDR (DSC09640–42) + local gradient · peak | 19.7 s · 2.38 GB | 18.5 s · 2.25 GB |

The first point waited for the layer/mask programs to link (~490 ms, now started when the photo
is shown, with `KHR_parallel_shader_compile` where available) and a full rasterisation of the mask
(now a dirty box: a new stroke on the cached strokes, or a new brush's first stroke); pointerdown
also previews without waiting a frame. Local Detail was rendered on the CPU every time the mask
changed and, while painting, never caught up. Now each local Detail pass is filtered once per
backdrop and settings, unmasked, in a worker of its own (24 MP preview at 4096 px: 0.8–2 s per
control), kept (two frames) and mixed through the mask on every move, in the box the mask cache
reports, uploaded with `texSubImage2D`; frames equal `compositeImageSync` exactly
(`pipeline/localPreview.test.js`). A local adjustment with Detail but no mask yet is filtered
while the tool is on, so its first stroke already shows Detail. Until a filtered frame is ready
the pass is left out and the label reads **Rendering on the CPU…**. Painting over local Detail
runs at about 30 fps at 4096 px (the per-move mix and upload); exposure-only strokes at 60.
Memory: the GPU frame, the composite and each kept filtered frame are 4 bytes per preview pixel
(45 MB each at 4096 px), freed on another photo or when local Detail goes. While an export runs
the local worker is ended and the preview waits, so the export keeps every core: the check
exports right after loading the edits, so on `main` the export shared the cores with the Detail
preview too (with the preview filtering during the export the branch took 20.7 s for the 24 MP
PNG). Every export still equals the Node reference exactly. RAW decoding and the HDR merge are
unchanged (one frame decoded at a time, the merge worker ended before compositing); their peaks
fell only with the compositing. `check:editor:memory` (genuine files, two cycles, now with a
local Clarity brush step): growth between cycles 144 MB, no workers left in an empty workspace.
The first cycle's local Clarity step sampled a whole-browser peak of 10.9 GB (the second
3.1 GB); see Interval 16.6.1 below: the sampler summed unrelated processes. Thumbnails no
longer redraw on mask or layer edits (two redraws per brush move before).

**Interval 16.6.1: brush outline and memory** (2026-10-30, same machine, `CHECK_GPU=1`).

- *Cursor lag:* hovering with the brush set React state on each `pointermove`; React commits
  continuous-event updates in a later task, after the frame the move was aligned to, so the
  outline (the only cursor: the native one is hidden) was a frame behind. Hovering never drew
  the preview (0 draw calls). The outline is now a small layer moved by a `transform` written in
  the handler (no React render, no CSS filter, the stage rect read at most once per frame), with
  a centred + or − for add or erase (Alt swaps it). `check:editor:brush` hovers with real
  input: input → frame showing the outline 30.3 → 14.0 ms p50, 32.4 → 15.8 ms p95 (exposure and
  local Clarity alike; the rest is Chromium's frame-aligned input). First brush point unchanged
  (38–40 ms). While a new local Detail value renders, one ~150 ms frame (GPU readback and
  compose) still pauses the outline once.
- *10.9 GB peak:* `check:editor:memory` found "the browser" by `*profile*` on the command line,
  which also matched the sampling PowerShell (`-NoProfile`), the owner's Brave
  (`--profile-directory`), NVIDIA Overlay and any concurrent Playwright browser
  (`playwright_chromiumdev_profile-*`), plus their child processes: about 1.1 GB of unrelated
  processes in every reading here, and a whole concurrent browser check when one ran. Not
  reproduced in 7 runs (SwiftShader and GPU, 2–5 cycles; editor peaks 3.2–4.3 GB with the old
  filter, 3.4 GB with the new one, always in the ZIP step); most likely a concurrent check. The
  check now matches only browser executables started with its own temporary folder, and
  records private memory per process type, a 250 ms timeline per step, and live page
  ArrayBuffers, canvases and ImageBitmaps (`Runtime.queryObjects` in an object group released
  each time, or the check keeps everything it counts alive). Corrected baseline: 273 MB (was
  read as ~1.4 GB).
- *Lifecycle:* after each cycle 0 workers, 0 MB of page ArrayBuffers, 0 ImageBitmaps, page heap
  8 MB. Chromium kept each closed Merge HDR dialog's three thumbnail canvases alive with no
  script reference (no path from any GC root in a heap snapshot); a thumbnail now sets its canvas
  to 0×0 on unmount, so they hold no pixels. Four GPU cycles: empty workspace 1525, 1827, 1981,
  2074 MB working set (private 931, 1041, 1459, 1277 MB; GPU process 760–891 MB), growth between
  the last two 93 MB: memory the allocators and the GPU process keep, not objects the page holds.

**Physical iPhone (not tested by the agent).** Besides the list below, check: pinch-zoom with the
brush on (two fingers zoom and do not paint; one finger paints after), a stroke over a local
Clarity (Detail appears while painting), the gallery viewer's pinch, one-finger pan, double tap
and Reset zoom, in and out of fullscreen. Interval 16.6.1 adds: with an Apple Pencil that hovers, the brush outline
follows the tip (no outline for fingers); a RAW import followed by local Clarity; Before/After
while a Detail preview renders; ten minutes of strokes across photo switches without a reload
(Safari may reload a tab under memory pressure: note it in Diagnostics if it happens).

**Physical iPhone (not tested by the agent).** On the phone, open the editor from a Vercel
preview, import a camera JPEG and check: one-finger painting (no page scroll or zoom), brush size,
hardness and Erase, the overlay (`O`), a linear and a radial dragged by their handles, two-finger
cancel, undo/redo of a stroke as one step, Edited/Original/Split, rotation to landscape and back,
safe-area spacing, and ten minutes of painting without reloads. Diagnostics (bottom of the
Export panel) copies a report kept on the device; it contains no photos or file names. Nothing is
uploaded automatically.

## Batch editing

**Selection** (library list and filmstrip). The active photo is the one shown and edited,
and the source of a sync; it is always selected. Click opens one photo and selects only it;
Ctrl/⌘-click adds or removes a photo without changing the active one; Shift-click selects
the range from the anchor (Ctrl/⌘-Shift adds it); as in file managers, a Ctrl/⌘-click moves
the anchor. Each list row has a checkbox; Ctrl/⌘ A selects every ready photo, Esc clears.
On touch screens **Select…** (Photos panel) or **Select** (filmstrip) turns taps into
add/remove until **Done**. Rows show: active (border), selected (accent ring), edited and
not exported with these settings (dot), exporting (pulsing dot), export failed (red dot and
"Export failed"); the same states are in each button's accessible name. Edits always change
the active photo only; nothing changes the other selected photos until a batch action is
applied.

**Copy, paste, sync** (`model/sync.mjs`). Copy edits (Ctrl/⌘ Shift C) keeps the active
photo's settings (parameters, never pixels). Paste (Ctrl/⌘ Shift V) applies them to the
selected photos: Light, Color, HSL, Detail, Tone curve, LUT and Creative (never text). **Sync…** copies chosen
groups from the active photo to the other selected photos and lists, per photo, which
groups change, with before/after thumbnails (first 12; thumbnails do not show Detail),
before anything is applied. Chosen groups are **replaced exactly** (a neutral source group
resets it on the target, a source without LUT removes the target's LUT); other groups keep
each photo's values. Source-specific data is not a setting and is never copied: a RAW
file's as-shot multipliers, camera matrix and exposure data (`photo.raw`), a merge's files,
roles and merge settings (`photo.hdr`). Two groups are off by default and copy only where
they apply: **RAW white balance** (mode, kelvin and tint; RAW source to RAW and merged RAW
targets, each developed through its own camera matrix) and **HDR tone mapping** (between
merged RAW HDR photos). A LUT that is not loaded blocks the sync until it is imported or LUT
is left out. Geometry is copied only when ticked (paste never copies it): **Output size
(resize)** copies the resize box to any photo; **Crop & transform** (crop, ratio, turns,
flips, straighten, perspective, stretch) only to photos with the same proportions. Settings move freely between JPEG, PNG, WebP, RAW and merged photos.

**Presets, filters, LUTs, reset.** **Preset…** applies a built-in or saved preset to every selected
photo exactly as to one (only the groups it contains); a preset's Creative values replace a
photo's filter record. **Filter…** applies a Filter Library filter (built-in or custom) at a
strength: each photo's Creative group is replaced and its grain pattern, text, geometry and
other groups are kept; paste and Sync copy the filter record with the Creative group. **LUT…** sets a loaded `.cube` (or
none) and its intensity on every selected photo; the colour assumptions are those of
[Pipeline](#pipeline). **Reset…** returns them to neutral (RAW as shot, merges kept). All
four preview the plan like Sync; Cancel changes nothing.

**Undo.** A batch change adds one history entry per changed photo (so Ctrl/⌘ Z on a photo
undoes its part) and one batch entry holding that photo's settings before and after (a few
hundred bytes each; never pixels; the last 20 batches). **Undo/Redo <batch>** restores
every photo still at the value the batch left, and skips (and counts) photos edited since
or removed.

**Export selected.** One format (JPEG, PNG, WebP where the browser encodes it), quality,
size (original, long edge, fit within; aspect ratio always kept, never upscaled) and suffix
for all; each photo rendered from its original file with its own settings by the same code
as a single export (RAW from sensor data, merged HDR from its three files, Detail at full
resolution). Saved as **one ZIP** or **separate files**. Photos that cannot be exported now
(missing LUT, HDR memory budget, unsupported format) are listed with the reason and left
out. Per-photo progress, Cancel for one photo or the batch, and **Retry** for failed or
cancelled photos (as separate files with the same names). File sizes are not estimated
(they depend on content); the dialog states the largest canvas (exact: width × height × 4)
and adds the RAW decoder for RAW photos. Phones and devices reporting ≤ 4 GB get a warning
for full-size RAW/HDR outputs above 16.7 MP (iOS canvas cap).

**Queue** (`batch/exportBatch.mjs`): one export at a time. RAW and HDR exports need several
hundred MB to 1.5 GB each, and one at a time keeps the peak at the largest photo rather than
the sum; Detail already uses up to four render workers per photo, and RAW decoding still
goes through the RAW queue. Each item gets its own workers, ended afterwards or on cancel. A
photo is queued once; removing a photo drops it from the queue or stops it, and its result
is never delivered; a failure ends that photo only, and finished photos are delivered as
they finish. A single export and a batch never run together.

**Names** (`batch/batchNames.mjs`): `exportFileName()` for each photo (`DSC09640.ARW` →
`DSC09640-quangedit.jpg`, `DSC09641-HDR-quangedit.jpg`, Unicode kept, unsafe characters
replaced, suffix never doubled), then collisions numbered in workspace order ignoring case
(`DSC0001-quangedit.jpg`, `DSC0001-quangedit-2.jpg`). A custom name typed in the dialog
(Rename) is kept, sanitised, with the format's extension. Names never contain a path, so
ZIP entries cannot escape the folder; ZIP entries and separate downloads have the same
names. The ZIP is `photos-quangedit-YYYY-MM-DD.zip`.

**ZIP** (`batch/zipArchive.mjs`, [client-zip](https://github.com/Touffy/client-zip) 2.5.1,
MIT, 2.6 kB, no compression or wasm, ZIP64): each encoded photo is streamed into the
archive as it finishes and then released; decoded images are never kept. The archive is
collected as Blob chunks. Parts are limited to 1 GB (256 MB on phones and ≤ 4 GB devices);
a larger batch is split into complete `…-part1.zip`, `…-part2.zip`. A part is downloaded
only after its central directory is written: a ZIP failure discards that part (its photos
are marked failed), and Cancel finishes the ZIP with the photos already done, so no
half-written archive is ever delivered. Entries are stored with one modification time
(the batch start). Integrity is checked by an independent reader (`dev/zipVerify.mjs`:
central directory, local headers, CRC-32) in unit tests and the browser check.

**Validation** (`npm run check:editor:batch`, Windows i7-9700, headless Playwright):
selection, copy/paste with batch undo and redo, Sync without Light, a preset on four photos,
a ZIP and separate files (names, CRC, sizes), a custom name, cancel after one photo then
retry, in Chromium 141, Firefox 142 and WebKit 26 (desktop), and selection mode plus a ZIP
export without sideways scrolling in iPhone 13 (WebKit) and Pixel 7 (Chromium) emulation.
Three batches of four PNGs at full size in a row: Chromium peak 630–642 MB on a 574–587 MB
baseline (no growth between batches).

Genuine A7 III ARWs (`DSC09640–09642`, `BATCH_FIXTURE_DIR`, Chromium): import of three
2.6 s; one photo edited (Exposure, Shadows, Texture), pasted to the other two, Natural preset
on two, then three full-size JPEGs (6024×4024, names `DSC0964x-quangedit.jpg`):

| Batch | Time | Browser memory peak (baseline 641 MB) |
| --- | --- | --- |
| Three separate files | 18.6 s (32.5 s before the Detail band workers) | 1660 MB |
| The same three as one ZIP | 17.6 s (32.0 s); entries byte-identical to the separate files | 1559 MB, 1008 MB after |
| Merge of the bracket (`DSC09641-HDR`), then the three RAWs and the merge (6002×4018) as one ZIP | 32.0 s (47.2 s) | 2140 MB |

Not verified: physical phones (iPhone, Android), Safari on macOS, batches of 50 full-size
RAWs, ZIP parts above 1 GB.

## Watermark (HUYNH Photography)

One fixed mark: **HUYNH** (Schibsted Grotesk 800), **PHOTOGRAPHY** (500, wide
tracking) between two rules, **quanghuynh.com**, in a thin square-cornered frame.
`src/editor/watermark/watermark.mjs` is the only design specification (text,
proportions, glyph advances, defaults, limits); `watermarkRender.mjs` draws it.
Settings never change the text or typography.

| Setting | Default | Range |
| --- | --- | --- |
| Position | bottom right | four corners, centre |
| Size | 11% (of a 3:2 frame's width) | 4–30% |
| Opacity / margin | 65% / 2.5% | 5–100% / 0–15% |
| Colour | white | white, charcoal `#1f1f22`, auto |
| Border, accent lines | on | on/off |
| Outline (charcoal around white, white around charcoal) | on | on/off; off for marks saved without it |

- **Where it lives:** `adjustments.watermark` (edit document v11, `null` =
  none), so it is in undo/redo, saved documents, autosave and CMS treatments.
  Not part of QuangEdit Recipes; portable settings use their own file
  (`quanghuynh.watermark` v1, ≤ 16 KB, validated, preset fixed). Sync copies it
  only with **Watermark** ticked. "Save as default" keeps a per-browser default.
- **Size and placement:** computed from the output frame (after crop, rotation
  and the export resize). The mark covers the same share of the picture's area
  at any aspect ratio (width = size × √(1.5·W·H)), at least 180 px wide, at
  most 50% of the width and 30% of the height; equal margins of
  margin × √(W·H). Box and strokes snap to whole pixels at each resolution.
- **Order:** last, over the photo, local adjustments and layers, at the
  export's own size (never upscaled), as one sprite composited at the opacity
  (no doubled alpha where strokes meet). Every export path (raster, RAW, HDR,
  batch, CMS render) goes through `exportPhoto`'s compose step. **Include
  watermark** (export settings, also in Export selected) leaves it out of one
  export without changing any photo.
- **Auto colour:** mean linear luminance of the pixels behind the box (plus one
  stroke): charcoal above 0.26, else white. The export decides from its own
  pixels; the preview from the shown frame, so they can differ only for
  backdrops within a few percent of the threshold.
- **Preview:** the export-size layout drawn at screen resolution on its own
  small canvas over the photo; a watermark change never re-renders the photo.
- **Outline:** behind every letter, rule and border stroke, 0.02 × the HUYNH size
  (at least 1 output pixel), at 60% inside the sprite and then the mark's opacity;
  the mark is filled over it at full strength. The painted area is `layout.bounds`
  (the box grown by `layout.halo`). Settings saved before Interval 16.7.2 have no
  `outline` key and keep drawing without it.
- **Fonts:** static 500/800 faces (~25 kB each, same site): Playwright WebKit
  draws variable faces on canvas at their default weight. Letter positions come
  from a fixed advance table, so they match across engines; anti-aliasing
  differs (box positions 0 px apart; ink within 2% for HUYNH, up to 11% for
  the 7 px web address; the check allows 10% and 15%).
- **Measured** (`check:editor:watermark`): the watermark step costs 2–12 ms at
  6000 × 4000 and ~5 ms on an A7 III RAW export; pixels outside the box are
  unchanged; border pixels are within 2 levels of the exact blend (8-bit
  premultiplied canvas); preview box within 0.5 screen px of the export.
- **Limits:** a visible mark deters casual reuse; it can be cropped, cloned or
  retouched out, and it is not a signature or metadata. No custom logos yet.

## Edit documents and persistence

```json
{
  "type": "quanghuynh.photo-editor.edits",
  "version": 3,
  "savedAt": "2026-10-22T12:00:00.000Z",
  "exportSettings": { "format": "jpeg", "quality": 0.92, "resize": { "mode": "original", "longEdge": 3840, "maxWidth": 3840, "maxHeight": 3840 }, "suffix": "-quangedit" },
  "photos": [{
    "source": { "name": "DSC0001.jpg", "size": 1234567, "lastModified": 0, "sha256": "…", "format": "jpeg", "width": 6000, "height": 4000, "orientation": 1 },
    "adjustments": {
      "exposure": 0.35, "contrast": 25, "highlights": -60, "shadows": 40, "whites": 0, "blacks": 0, "temperature": 0, "tint": 0, "vibrance": 0, "saturation": 0,
      "orangeHue": -15, "blueLuminance": -30, "lutIntensity": 60,
      "curves": { "master": [[0, 12], [128, 140], [255, 250]] },
      "lut": { "sha256": "…", "name": "teal-orange.cube", "title": "Teal & Orange", "size": 33 }
    }
  }]
}
```

- Values are relative to neutral (LUT intensity defaults to 100). The ten
  Interval 3 controls are always written; other controls, curves and the LUT
  only when they change something. Missing keys are neutral.
- Version 10 added masks (see [Masks and local adjustments](#masks-and-local-adjustments)):
  `local` (local adjustments) and an optional `mask` on layers, stored as geometry and stroke
  paths, never bitmaps. Version 9 files open unchanged with none.
- Version 9 replaced `overlays` with `layers` (see [Layers](#layers)): image layers store
  `source: { sha256, name, size, format, width, height }`, never pixels; settings are compacted
  like the photo's. Older files' text objects become text layers (same ids and order).
- Version 8 added the digital creative controls (`sensorColor` … `diffusionRadius`, see
  [Creative and text](#creative-and-text)) and `filter` (`{ "id": "filter:classic-ccd",
  "strength": 70 }`, the Filter Library record; an unknown id is kept and shown as modified,
  a malformed one dropped). Older files open with them neutral and no filter.
- Version 7 added the creative controls (`bleachAmount` … `gradeBlending`, `grainSeed`) and
  `overlays` (text objects, see [Creative and text](#creative-and-text)); older files open with
  them neutral and no text. Malformed objects are dropped, values clamped.
- Version 6 added `geometry` (only parts that differ from neutral are written, for example
  `{ "angle": 3.5, "crop": { "x": 0.1, "y": 0.1, "width": 0.5, "height": 0.5 } }`); values
  are clamped and degenerate quads dropped on reading; older files open with none.
- Version 5 added the Detail controls `texture`, `clarity`, `dehaze`,
  `sharpening`, `luminanceNoise`, `colorNoise`; older files open with Detail neutral.
- Version 4 added merged HDR sources (see [Merge HDR](#merge-hdr)) and the HDR tone
  controls `hdrHighlights`, `hdrShadows`.
- Version 21 added Camera Natural version 3 for new RAW imports (`raw.profileVersion: 3`) and
  `adobeRgb: true` on photos and image layers read as Adobe RGB. Version 20 files read and render
  unchanged; an Adobe RGB JPEG saved without edits is read as a new import.
- Version 20 added `recover` (Recover Detail strokes) on selections (see
  [Recover Detail](#recover-detail-interval-243)); version 19 files read and render unchanged.
- Version 19 added `refine` on selections (see [Edge refinement](#edge-refinement-interval-242)); version 18
  files read and render unchanged (not refined). Version 18 added selections in image layer masks
  and Detail settings on adjustment layers.
- Version 17 added layer groups (`type: 'group'`, a layer's `parent`), `clip` and selections in
  canvas layer masks (see [Groups and clipping](#groups-and-clipping-interval-24)); version 16 files
  read and render unchanged.
- Version 15 added `raw.profileVersion` (absent = 1), an accepted Auto Exposure
  (`raw.autoExposure`, EV) and a RAW image layer's `rawProfile`; version 14 files read and save
  unchanged.
- Version 14 added the RAW rendering profile (`"raw": { "profile": "camera-natural" }`);
  RAW photos in older files read as `legacy` and render exactly as before.
- Version 2 added curves, HSL and LUTs; version 3 RAW sources (`"format": "arw"`
  or `"dng"`) and RAW white balance (`"raw": { "whiteBalance": "custom" }`,
  `rawTemperature`, `rawTint`). Older files still open; an older editor rejects a
  newer version instead of silently dropping settings.
- **LUTs are referenced, not embedded**: by SHA-256 of the `.cube` file, with its
  name and size. After a reload or on another machine the LUT section and the
  export panel say which LUT is missing; export is blocked until the same file
  is imported again (then every photo using it resolves) or the LUT is removed.
- Parsing is `JSON.parse` plus validation: wrong type or version, more than
  4 MB (checked from the file size before reading it; presets likewise at 1 MB) or 500 photos is rejected; values and curve points are clamped,
  malformed curves and LUT references become neutral, unknown keys dropped.
- Entries match reimported files by SHA-256, or by name and size without a
  hash. Unmatched entries wait and apply when the same file is imported.
- **Save edits** downloads the document. The editor also autosaves it to
  `localStorage` (`photo-editor:edits:v1`): settings and filenames only, never
  pixels. After a reload the editor asks for the originals again; there is no
  full-session restore, because image files are not stored.

## Presets

- A preset is a name plus the **groups** it contains: Exposure, White balance,
  Tone, Vibrance and saturation, HSL, Detail, Tone curve, LUT. **Applying replaces those
  groups exactly** (anything the preset leaves out of a group becomes neutral)
  and leaves every other group of the photo alone, in one undo step.
- Hovering or focusing a preset previews it on the photo (badge "Preview:
  …"); nothing is recorded until it is clicked.
- Saving preselects the groups that are edited, except Exposure and White
  balance (usually per-photo corrections); any group can be ticked.
- Presets never contain or change geometry or layers (they belong to one photo); Creative is a group. Applied with an image or adjustment layer selected, a preset sets that layer's colour settings.
- Built-ins (Natural, Warm Portrait, Cool Landscape, Soft Film, High Contrast,
  Black & White) are ordinary presets run through the same engine; none
  touches exposure or white balance.
- Your presets live in `localStorage` (`photo-editor:presets:v1`), up to 200.
  Export writes `{ "type": "quanghuynh.photo-editor.presets", "version": 1,
  "presets": [{ "name", "groups", "settings" }] }`; import accepts that or a
  single preset, at most 1 MB, validated like edit documents. A preset with a
  LUT stores the LUT reference only.

## QuangEdit Recipes

Portable, reviewable settings in JSON (`model/recipes.mjs`; UI `ui/RecipeDialog.jsx`,
`ui/RecipePanel.jsx`). A recipe holds **reusable settings only**; a full edits file
(below) holds whole photos. Recipe version 1 is independent of the edit document version.

```json
{ "format": "quangedit-recipe", "version": 1, "name": "Cinematic Night", "description": "…",
  "adjustments": { "light": { "highlights": -35 }, "toneCurve": { "master": [[0, 6], [255, 248]] },
                   "colorGrading": { "gradeShadowsHue": 210, "gradeShadowsSat": 25 } },
  "filter": { "id": "look:cinematic-cool", "strength": 60 }, "lut": null }
```

- **Groups**: `light`, `color`, `hsl`, `detail`, `toneCurve`, `colorGrading` (the Creative
  section Color Grading), `creative` (the other Creative effects), plus top-level `filter`
  and `lut`. Keys, ranges and defaults are the adjustment registry's own; the full list,
  filter ids and examples are generated by `recipeReference()` (Recipes → **Recipe
  instructions**, or `npm run recipe:reference`), so nothing is maintained twice.
- **Never in a recipe**: sources, RAW white balance and development, HDR tone mapping,
  crop and transform, layers, text, masks and local adjustments, the grain seed, export
  settings. Applying a recipe leaves all of them untouched.
- **Replace** (default): each chosen group is set exactly; keys the recipe leaves out of
  that group become neutral (with a filter, the filter's values instead, for Creative and
  Color grading). A group present as `{}` resets it. **Merge**: only stated keys (and curve
  channels) change. A converted preset lists every key of its groups, so merge reproduces it.
- **Filter**: a built-in id (`filter:…`, `look:…`) and strength 0–100; it replaces Creative
  and Color grading as in the Filter Library, then the recipe's own values override. Custom
  filters are copied as values. Replacing Creative without a filter clears the filter record.
- **LUT**: `{ name, sha256, intensity, size?, title?, colorSpace: "srgb" }`. Used only when a
  loaded `.cube` has exactly that SHA-256; otherwise the review shows it as missing and
  offers **Import …**; a file with another hash is loaded but not used. Recipes never embed,
  fetch or locate LUTs (no data, paths or URLs: `.cube` files reach 16 MB).
- **Validation** (before anything changes): strict JSON, 64 KB, depth 6, 1000 entries;
  allowlisted fields only, each error names its field (a key in the wrong group says where it
  belongs); numbers finite and in range (rejected, never clamped; rounded to the control
  step as everywhere); curves 2–16 whole-number points with increasing x; unknown filter ids
  rejected. Future versions are refused by number; older ones would migrate through
  `MIGRATIONS` (none yet). Edit documents and preset packs are pointed to their own import;
  a single preset file converts. Nothing is evaluated, fetched or rendered as HTML.
- **Copy settings** (Recipes section): choose groups, name and description; the JSON is
  canonical (fixed order, curve points on one line) and lists only non-neutral values of each
  chosen group. Copy JSON uses the Clipboard API, else selects the text. Export JSON
  downloads `<name>.quangedit-recipe.json`.
- **Paste settings** (Recipes section, or **Recipe…** in the batch panel for the selection):
  paste, read the clipboard, or open a `.json`; the review shows name, description, groups
  (tick which apply), Replace/Merge, missing LUT, the settings that change (one photo, with
  before/after thumbnails) or per-photo changes (several). Cancel changes nothing; Apply is
  one undo step for one photo, or one batch (undone per photo or as a whole) for several.
  Previews are the import thumbnails through the CPU pipeline (no Detail), never full size.
- **Saved recipes**: `localStorage` `photo-editor:recipes:v1`, up to 200, validated on every
  read; review, rename, duplicate, export, delete, import. Presets stay the one-click,
  hover-preview library; recipes are the portable, reviewed one. Each origin has its own
  library (the public editor and the CMS editor never share browser storage), so **Export
  all** writes the library (`quangedit-recipe-library` v1: recipes only, no ids, photos or
  file names) and **Import recipes** reads it or a single recipe; a library imports only if
  every recipe validates, and names that already exist get a number.
- **With an assistant**: copy the Recipe instructions, give them with a photo and ask for
  "natural edits as only a valid QuangEdit Recipe JSON object", then paste the answer and
  review it. API for later intervals: `parseRecipe`, `validateRecipe`, `serializeRecipe`,
  `recipeFromAdjustments`, `applyRecipe(adjustments, recipe, { groups, mode, lut })`,
  `recipeResources`, `planRecipe` (sync.mjs).

## Export filenames

`exportFileName()` in `io/files.mjs` names every export (batch exports and ZIP entries
through `batchFileNames()`, see [Batch editing](#batch-editing)): the source's base name with its last extension removed
(1–5 letters or digits, any case), sanitised, then the suffix, then the chosen
format's extension. The default suffix is `-quangedit`: `DSC09420.ARW` →
`DSC09420-quangedit.jpg`, `portrait.png` → `portrait-quangedit.webp`. A name that
already ends with the suffix gets no second one; Unicode names, extra dots and
names without an extension are kept. A custom suffix typed in the Export panel is
kept (empty is allowed); saved settings that still hold the old default `-edited`
switch to `-quangedit`. A layered photo is named after its Background (the composition is that
photo's), so `DSC09641-HDR` with layers exports as `DSC09641-HDR-quangedit.jpg`.

## Import limits

Files are identified by content (magic bytes), never by name or MIME type. A TIFF
structure (or ORF/RW2's own TIFF magic, a CR3 `crx ` brand, CRW's CIFF heap or RAF's
`FUJIFILMCCD-RAW`) goes to the RAW decoder (`raw/rawFormat.mjs`): DNGVersion first, then
IFD0's Make and Model (SR2/SRF and NRW are model-specific; CR2 needs its `CR` version-2
marker). Known formats without validation are refused by name, anything else as "RAW or
TIFF files from <maker>".
Limits are checked from the header before decoding: 200 MB per file, 16 384 px
per side, 100 MP, and 50 photos per workspace. Duplicates (same SHA-256) are
reported against the original. Errors are per file: unsupported, empty,
damaged header, failed decode, too large.

`.cube` LUTs: 3D only (`LUT_3D_SIZE` 2–65; 17, 33 and 65 are common), optional
`TITLE`, `DOMAIN_MIN`/`DOMAIN_MAX` or `LUT_3D_INPUT_RANGE`, comments and blank
lines; up to 16 MB, parsed and hashed in the worker (a 65³ file in about
0.26 s). 1D LUTs, unknown keywords (for example `LUT_IN_VIDEO_RANGE`),
incomplete or extra data, bad numbers and invalid domains are rejected with the
line and reason; nothing is reinterpreted. LUTs are kept for the session only
(up to about 3.3 MB each at 65³) and never uploaded.

## Memory and performance

**Heavy workflows** (`npm run check:editor:memory`, Chromium, genuine `DSC09640–42` ARW +
JPG; working set of all browser processes after a forced collection): two identical cycles
of import, 6 switches, two full-size RAW exports with Detail, a cancelled and a finished
Merge HDR, Detail on the merge, a ZIP cancelled after one photo and then complete, and
removing everything. Final Interval 9 build: baseline 724 MB; peak 2.7–2.8 GB (the ZIP of
six photos incl. the HDR, 42 s, was 47–49 s); empty workspace after cycle 1 / cycle 2:
1186 / 1207 MB, 1138 MB 35 s later (21 MB growth between identical cycles; before the
viewer stopped keeping the last photo's frames, 1318 / 1328 MB on a 779 MB baseline); live
workers back to 0. The rest above baseline is memory the allocators keep and download Blobs (revoked 30 s after each download starts).

Measured with `npm run check:editor`, headless Chromium on the development
machine (Windows, desktop GPU), two 6000×4000 JPEGs:

| Measure | Result (range over 4 runs) |
| --- | --- |
| CPU render, 24 MP (Node, single thread, i7-9700) | Interval 3 controls 2.6 s; + curves 4.5 s; + HSL 7.9 s; + 65³ LUT 5.4 s; all together 10.4 s |
| Full-resolution 24 MP JPEG export | 2.3–2.4 s in page, 3.3 s until the file is written; banded export: 2.0–2.1 s, 2.9–3.0 s (2 runs) |
| First switch to a 24 MP photo (decodes a 4096 px proxy) | 270–360 ms |
| Switch back to a cached photo | 30–55 ms |
| Import of two 24 MP JPEGs (hash, header, thumbnail) | 0.2–0.26 s |
| Chromium memory, all processes incl. GPU: baseline | 1369–1418 MB |
| … after 10 switches between the two photos | 1881–2018 MB |
| … peak during the 24 MP export | 2474–2850 MB (+1.1–1.4 GB); banded export: 2195 MB on a 1466 MB baseline (+0.73 GB) and 2493 MB on 1715 MB (+0.78 GB, no higher than with two 24 MP photos loaded) |
| … after removing every photo | 1607–1898 MB; with idle workers ended: 2063 MB on a 1715 MB baseline (1 run) |

Removing photos drops every reference (proxies, thumbnails, texture, canvas
buffer), and emptying the workspace ends the idle image workers so their heaps
go at once; Chromium still returns memory to the OS on its own schedule, so
the last row varies. The baseline itself varies by a few hundred MB between
runs; compare deltas.

Bounds: thumbnails only (320 px) for inactive photos; at most two decoded
proxies (LRU), and the viewer drops frames cached for a photo once it is not shown; one GPU texture plus a 16 KB curve table and one LUT texture;
one export worker at a time, holding one canvas and one 256-row band; the CPU
fallback preview keeps its proxy and up to two LUTs in its worker instead of
receiving them each frame; a newer proxy decode terminates the older one.
The GPU preview stays interactive with every stage on (about 0.05–0.07 ms per
64×64 frame in headless browsers; not a real-GPU figure). Not measured on an
M1 MacBook Air; the numbers above are from a desktop Windows machine.

## Browser support and startup failures

Required: `createImageBitmap`, a 2D canvas and `Blob.arrayBuffer` (Safari 15.4+,
current Chrome, Edge, Firefox). Without them the editor shows which API is
missing instead of the workspace. Everything else has a fallback:

| Missing | Fallback |
| --- | --- |
| WebGL2, highp float, or a shader that fails to compile | CPU preview (2048 px), reason recorded |
| Module workers, or `OffscreenCanvas` in workers (Safari < 16.4, Playwright WebKit) | Image tasks run on the main thread, yielding between bands; export can still be cancelled |
| `crypto.subtle` (insecure origin) | No duplicate detection by hash; edits match by name and size |
| `localStorage` | No autosave |

Phones (coarse pointer, screen ≤ 1024 px) and devices reporting ≤ 4 GB use a
3072 px preview (2048 px at ≤ 2 GB); exports always use the full resolution.

A route error boundary around every lazily loaded page shows the failing
operation, the error and a Retry (reload) instead of a blank page, for example
when page code cannot be downloaded after a deploy. **Diagnostics** in the
inspector shows and copies a local report (capabilities, preview engine, image
worker mode, recorded failures; no file names or pixels). The console has the
same as `window.__photoEditorDiagnostics`. Nothing is sent anywhere.

Before React, the editor HTML loads `public/photography/editor-startup.js`, a
same-origin ES5 watchdog (allowed by the CSP's `script-src 'self'`). If
`EditorApp` has not set `<html data-editor>` (`ready` or `unsupported`) within
12 s, or a same-origin error or failed script load leaves `#root` empty, it
shows "The photo editor did not start" with Retry and a copyable report:
startup stages with timings (chunk requested/loaded, preview engine, editor
mounted), what `#root` holds, errors with script paths, CSP violations, user
agent and capabilities; no photos or file names. Errors without a same-origin
script URL (browser extensions, injected scripts such as Brave iOS's wallet
`window.ethereum` shim, masked "Script error.") are listed as `external`,
counted rather than repeated, and never trigger the panel.
`window.__editorStartup.report()` gives the same text. The engine check blocks
the entry bundle, and injects wallet errors, in WebKit and Chromium.

For a page that started but shows nothing, open
`/photography/editor#startup-report`: after 5 s the same report opens (with
Close) regardless of start state, adding the visual viewport, the size and
position of the editor's main parts and the element on top at the top, centre
and bottom of the screen, measured before the panel covers the page. Errors
attributed to the page URL itself are listed as `inline` (iOS reports injected
scripts there) and never open the panel.

Troubleshooting hash switch (`debugFlag` in `diagnostics.mjs`, combinable with
`&`): `cpu-preview` never creates a WebGL2 context. Example:
`/photography/editor#cpu-preview&startup-report`.

Never put `overflow: hidden` on html and body for the editor. With both
clipped, body is a 0px-tall clipping box around the fixed `.pe` (`#root` has no
height) and iOS WebKit (Safari and Brave, iOS 18) paints nothing, though the
editor is mounted and hit-testable. Found on a real iPhone by turning the
scroll lock off; desktop WebKit does not reproduce it. A CSS test and the
engine check guard it.

Tested with `npm run check:editor:engines` (full flow incl. 12 MP export and a
`.cube` LUT): Playwright WebKit 26.0 (iPhone 13 emulation and desktop),
Chromium 141 (Pixel 7 emulation), Firefox 142, forced no-WebGL2 (WebKit) and
no-worker (Chromium); also WebKit 17.4 and 18.2 via `EDITOR_PLAYWRIGHT`
(those Windows builds cannot encode JPEG; the editor says so).
Playwright's WebKit is not Safari on iOS; physical iPhones and desktop Safari
are **not verified**. Playwright's Windows WebKit PNG encoder changes some
values by 1 on its own, so that check allows the encoder error it measures.
Safari cannot encode WebP (the option is disabled when the browser cannot).

## Mobile reliability

**RAW watchdog** (Interval 22.8, `raw/rawTrace.mjs`, `rawClient.mjs`). The RAW worker reports
`ready`, a 1 s heartbeat and checkpoints (`reading`, `module-loading`, `hashing`, `opening`,
`decoding`, `processing`, `rendering`, `transferring`) with elapsed ms and wasm heap size. The
queue stops a worker that never starts (30 s), goes silent in an asynchronous stage (20 s), or
overruns a synchronous LibRaw stage's budget (max(120 s, 1.5 s/MP half-size, 4 s/MP full)).
Only visible time counts, so a backgrounded tab is never cut short. A stopped job fails with
code `stalled`, frees the single decoder slot and keeps the file. Previously a silent stall left
the row "importing" forever and blocked every later RAW job; the 22.7 hang itself was not
reproduced. The last 12 jobs' checkpoints (no names or pixels) are in `window.__peRawTrace`.

**UI.** Importing rows show the stage and elapsed seconds, with Cancel. Rows that failed as
cancelled, stalled, out of memory, worker failure or decoder error offer Retry; a preview that
fails to load offers Try again.

**Brush GPU traffic.** While painting, a new mask whose raster records the changed box since the
version the renderer holds is uploaded with `texSubImage2D` into the same texture instead of a new
full-size texture. With a `baseKey` from the viewer (photo, settings without layers or local
masks, LUT, glow), `composite()` keeps the photo's frame and the first adjustment pass's output
(`FRAME_CACHE = 2`, keyed also by the renderer's source, retouch, geometry, creative and output
state), so a brush move skips those two full pipeline draws. The frames are freed when no layers
are shown or the source or size changes. `check:editor:layers` and `check:editor:masks` require
cached renders to equal uncached ones exactly (a miss, a hit, a growing brush mask, a retouch
change under one key). The brush check reports `gpuPerStroke`. Pixel 7 emulation, 30 moves,
SwiftShader on Windows: frame interval p50 3.7 → 3.5 s, release → final 3.6 → 0.45 s, two more
full-size textures (the kept frames).

**Brush frames (Interval 22.9).** The 22.8 cache never hit while painting: each move gave the viewer
a new (empty) `retouch` array, its retouch sync called `setRetouched(null)` and the new retouch
version changed the renderer's state key, so the full pipeline ran twice per move (about 1.6 s per
draw at 3072×2048 in SwiftShader). Clearing an absent retouch is now a no-op. Then, with one masked
adjustment over kept frames, only the mask's changed box is composited into the target that still
holds the last frame (`partialComposite`; a raster's `change.from` must equal the version that
target was drawn with, else a full draw); the GPU parity page paints with a paint cache, incl. an
unchanged frame, erase and undo, and every frame must equal an uncached render (a wrong box fails
it). Same machine, build mode and 24 MP fixture, 30 moves, frame interval p50 / p95 / max:

| Run | 22.8 | 22.9 |
| --- | --- | --- |
| Chromium, Pixel 7 emulation (SwiftShader) | 3583 / 4317 / 4700 ms | 67 / 83 / 3550 ms |
| Chromium, desktop (SwiftShader) | 6700 / 7650 / 7883 ms | 133 / 167 / 6933 ms |
| WebKit, iPhone 13 emulation (hardware GPU) | 65 / 80 / 183 ms | 65 / 82 / 182 ms |

Input → draw stays 10–18 ms; release → final 440 → 331 ms (Pixel 7). The max is the stroke's first
frame, which renders the cold photo and adjustment frames once; on a phone GPU that is one pipeline
draw, in SwiftShader seconds. Diagnosis: a Chromium trace showed the compositor's `ReadPixels` of
the WebGL canvas waiting on the GPU process, and `BRUSH_GL_TRACE` (a 1×1 `readPixels` after each
draw; `gl.finish()` returns before the work under headless SwiftShader) attributed it per pass. GPU
memory is unchanged: three layer targets, two kept frames and the mask texture (bounded, freed when
no layers show or the source or size changes).

`npm run check:editor:raw-reliability` covers a decoder that never starts (hidden, then visible),
Cancel and Retry, a preview whose decoder goes silent, five import/remove cycles and sustained
memory, and genuine files with `RAW_RELIABILITY_DIR`. Emulation and Playwright WebKit are not
Safari on iOS; use the iPhone 16e acceptance list in [Mobile workspace](#mobile-workspace).
Windows, Playwright WebKit (iPhone 13) and Firefox: every step passes; the never-starting
decoder is stopped 29–30 s after the page is shown (nothing fails during 40 s hidden); on `main`
the same row stays "Waiting for the RAW decoder" indefinitely. Genuine CR2, CR3, RAF, NRW, NEF,
ORF, RW2 and DNG import in 0.9–3.1 s (WebKit) and 2.4–11 s (Firefox). Whole-browser memory over
three import/export/remove cycles stays flat in Firefox (1.6 GB) and rises in WebKit (1.35 →
1.62 GB; includes the GPU process, no RAW worker left alive).

**Interval 22.9.**

- *Phone Layers.* The 22.8 Layers check timeouts (iPhone 13 and Pixel 7, also on `main`) were the
  check opening Adjust without a tool since the 22.6 tray; it now navigates as a phone user does.
  Real defects fixed: rename was double-click/F2 only (now a Rename action), adding Text from the
  Layers tray left its field in the closed Text tool (it opens the Text tool; text layers get Edit
  text), and the phone Adjust panel hid which layer or mask it edits. The check taps select,
  rename, hide, lock, Move up/down, duplicate and delete, and repeats in landscape.
- *RAW.* The importing row's seconds count from the stage shown, not from queueing. The watchdog
  is unchanged; a unit test pins that a decode backgrounded and then suspended mid-stage keeps its
  visible-time budget. `check:editor:raw-reliability` passes in all five runs; 18 of 21 genuine files
  (CR2, CR3, RAF, NEF, NRW, ORF, RW2, PEF, DNG) import in 0.7–3.8 s (WebKit, Chromium) and 1.3–11 s
  (Firefox); the three High Efficiency NEFs are refused with the HE message.
- *Memory.* Chromium post-GC JS heap stays within 0.3 MB over cycles and live WebGL textures return
  to 0 after each photo. The WebKit rise is not a leak: live textures are 0 within 1.5 s of removal
  (the 22.8 step sampled at once), and over eight identical cycles (`RAW_RELIABILITY_CYCLES=8`, two
  genuine RAWs, full-size export) the whole-browser total moves between 0.94 and 1.50 GB with no
  trend (1.19, 0.94, 1.23, 1.28, 1.50, 1.32, 1.36, 1.39 GB). It is allocator
  and decoder memory the process keeps for reuse.
- *Context loss.* Already correct (`lost` reads `gl.isContextLost()`; restoring re-runs the
  retouch sync); `check:editor:retouch` now loses and restores the context and requires the same
  preview (exact in Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation).
- *Sustained session* (`check:editor:sustained`, synthetic 24 MP JPEG plus genuine CR3, NEF, RAF,
  DNG): passes in Chromium, iPhone 13 (WebKit) and Pixel 7 emulation; preview vs export mean
  difference 1.0–4.0 codes, reopened exports identical, no busy indicator left. Auto Exposure
  differs in Playwright's Windows WebKit, which has no `OffscreenCanvas` in workers, so the
  camera match falls back to the scene key (no suggestion); Safari on iOS has it since 16.4.

**First stroke (Interval 22.10).** While the brush is out over a local adjustment with no strokes,
nothing is composited, so the renderer freed its frames and the first point allocated the three
layer targets and drew the photo and adjustment frames through the whole pipeline (seconds in
SwiftShader). The viewer now keeps them (`keepFrames`) and calls `warmFrames()` when idle, under the
keys `composite()` reads, then flushes so the GPU starts at once (without the flush the work waited
for the stroke's first frame). Any newer preview frame abandons a pending warm-up; changed settings,
retouch, geometry or source are new keys (never read stale); the frame cache stays at two; targets
made for a stroke that never came are freed when the brush is put away. Not warmed: Detail locals
(CPU path), layer masks (already composited), retouch tools (reading the proxy's pixels ahead made
no measurable difference: Spot Heal 2720 → 2593 ms, 24 MP 5144 → 5172 ms; reverted).
`glRenderer.test.js` checks hits, parity with uncached frames, invalidation, bounds and context loss.
Worst frame of a stroke's first four, `main` → 22.10 (8 s pause before painting; same machine):

| Run | `main` | 22.10 |
| --- | --- | --- |
| Chromium, desktop (SwiftShader) | 7150 ms | 583 ms |
| Chromium, Pixel 7 emulation (SwiftShader) | 4216 ms | 1366–1883 ms |
| WebKit, iPhone 13 emulation (hardware GPU) | 180 ms | 180 ms |

Continuous strokes are unchanged (p50 117 / 67 / 62–65 ms). In SwiftShader the warm-up itself takes
seconds of GPU time (6.6 s traced on desktop at 4096×2731), so a stroke started sooner still waits
for it, now on the main thread (Pixel 7 at 0.5 s: first point 2.9 s vs 0.3 s on `main`, worst
frame 3.0 vs 4.0–4.6 s). On a hardware GPU it is two draws (milliseconds); the remaining ~150 ms
to the first WebKit draw is not mask rasterization (18 ms at 11 MP) and is not yet explained.

**Immediate strokes and the first point (Interval 22.11).** Submitted GPU work cannot be withdrawn,
and SwiftShader renders on the CPU, so a stroke started while the 22.10 warm-up (two whole frames)
ran had its first frame's script run 2–6× slower: long-animation-frame attribution put 0.7–2 s in
the viewer's frame callback, with no GL or 2D call over 4 ms. `warmStep()` now draws scissored
bands (first 2^19 px; doubled while each is done by the next step, halved after three unfinished
polls), flushes and fences each, submits the next only when the fence has signalled and no pointer
is down, and a stroke drops an unfinished frame (kept frames ≤ 2, pending one counted). Safari has
no idle callbacks: later steps poll every 16 ms (the 200 ms fallback made a phone warm-up take
5.5 s; now 0.36 s). Timing bands instead of counting polls was tried and reverted (iPhone warm-up
3× slower).

The hardware-GPU first point (~145 ms in WebKit iPhone 13 emulation) was application work, not the
GPU: `pe-frame` split the first viewer frame into 87 ms building layers, 26 ms overlay, 2 ms render.
The brush's empty-mask raster was cached under the same key with or without the paint cache; after
another tool cleared the cache, the first point recomputed the whole 6.3 MP mask. Painted rasters
now have their own key, and a mask with no components fills its codes. The rest (~50 ms) is two
frames of scheduling (pointerdown → tool frame → React commit → viewer frame) plus ~17 ms of work.

`check:editor:brush`, `BRUSH_HOVER=0 BRUSH_MOVES=60`, first point / worst of the first four frames,
`main` (22.10) → 22.11, by pause between selecting and painting:

| Run | 0 s | 0.5 s | 2 s | 8 s |
| --- | --- | --- | --- | --- |
| Desktop (SwiftShader) | 737 → 90 ms / 6.4 → 6.0 s | 866 → 40 ms / 5.1 → 5.6 s | 861 → 43 ms / 3.9 → 5.7 s | 40 → 40 ms / 0.58 → 0.57 s |
| Pixel 7 (SwiftShader) | 316 → 31 ms / 4.2 → 3.5 s | 1344 → 79 ms / 3.6 → 3.7 s | 1055 → 31 ms / 2.8 → 3.6 s | 764 → 33 ms / 1.1 → 0.43 s |
| iPhone 13 (WebKit, GPU) | 142 → 51 / 170 → 78 ms | 146 → 58 / 179 → 88 ms | 146 → 51 / 170 → 74 ms | 140 → 55 / 165 → 81 ms |

Continuous strokes unchanged (p50 117 / 67 / 62 ms). Trade-off: with a software GPU the banded
warm-up takes 5.7–9.4 s, so a stroke at 2 s gets less of it and its worst frame (the GPU finishing
the cold frames) is longer than in 22.10, though no longer than before 22.10. The page stays
responsive meanwhile (first point ≤ 0.1 s). Warm-up main-thread cost: 3–15 ms in total.
`check:editor:memory` (genuine A7 III bracket, two cycles): GPU 261 → 260 MB after each cycle, no
workers left; whole-browser working set 880 → 996 MB (allocator reuse, as in 22.9; not a trend).

## Known issues

- Zoom past the proxy (about 170% of the source width for 24 MP) is upscaled.
- Thumbnails re-render on the main thread (about 7 ms each, throttled) when the photo's own
  settings change; painting masks or editing layers does not redraw them (they show neither).
- Main-thread image tasks (no worker canvas) pause the page briefly while decoding.
- Phones, ≤ 4 GB devices and CPUs with fewer than four threads export on one CPU thread
  (no band workers), so heavy edits take several times longer there.
- Pinch-zoom works with two pointers on the preview, also with a mask tool on (emulated
  touch in `check:editor:brush`); it has not been tried on a physical phone. Pinching moves the
  existing preview (no re-render per move); the preview is not re-rendered at a higher
  resolution while zoomed (zoom past the proxy is upscaled, as above).
- Filter Library (Interval 11.5): capture and channel-shift filters preview on the CPU (0.7–2.6 s
  to the final frame on 24 MP, a draft sooner) and are left out while cropping; capture
  thumbnails are coarser than the photo; JPEG compression always works at the 768 px capture
  grid, so it softens large photos; DigiCamFX's results were not compared visually (no photo
  was uploaded there).

- **Playwright Windows WebKit LibRaw crash: mitigated in Interval 9, not gone.** The web content process
  died (Playwright `crash`, "mprotect failed: 487" in Interval 5–7) when a RAW worker created
  LibRaw's shared wasm memory (256 MB initial, 2 GB maximum) **after** it had read the whole
  file into an ArrayBuffer, once an earlier RAW worker had ended, or while another RAW worker
  was decoding. Bisected with worker bundles that differ in one step (A7 III ARWs, trials of
  9 decodes in a fresh WebKit 26, Windows):

  | Worker (fresh per job, one at a time) | Crashed |
  | --- | --- |
  | Production worker (Interval 8), three runs | 3/10, 5/10, 6/10 |
  | Same code read through Playwright routing, as a classic worker | 6/10, 12/20 |
  | LibRaw calls inline, instantiated first; with `self.close()`; 512 MB initial memory; 36 MB results transferred or copied; no LibRaw at all | 0/10 each |
  | Editor `decodeRaw` + `sniffRaw` (read file, then instantiate) | 8/15 |
  | Inline calls, read file then instantiate · `decodeRaw`, instantiate then read | **7/15 · 0/15** |
  | Shared wasm memory held on the page · plain memory held · worker reused while jobs keep coming | 1/10 each · 7/10 · 0/10 |

  Fix: `rawTasks.mjs` checks the size and the header (256 KB), instantiates LibRaw, and only
  then reads the file; no memory is kept and workers are still ended after each job.
  `npm run check:editor:raw-stability` on the fixed production build, 20 trials each: one
  decoder at a time with half-size, full-size and iPhone 13 emulated decodes **0/20, 0/20,
  0/20**; two decoders at once still 12/20 and 14/20, so the editor runs one RAW decoder at
  a time (also the memory target). It still happens when LibRaw starts while other workers
  are busy with large buffers: a fresh worker warmed while the page fills 100 MB crashed
  8/15 (100 MB page allocations *between* jobs: 0/15), and full-size HDR exports from RAW
  crashed in 3 of 4 WebKit runs of `check:editor:hdr` (so `HDR_WEBKIT_EXPORT` stays
  opt-in). Only keeping LibRaw workers alive avoided it, which would keep up to about
  700 MB per worker; that is not done for a test-browser defect. Chromium and Firefox never
  crashed. It looks like a
  defect in the Windows WebKit port's handling of shared wasm memory; Safari on macOS and
  iOS has not been tested, so it is not known whether it is affected.
- Layers (Interval 12): no clipping masks, groups or smart objects; Detail, grain, vignette and
  geometry apply to the Background only (not over the layers); 1:1 Detail, thumbnails and the
  Filter Library show the photo without layers; layer previews of RAW sources wait for the RAW
  queue; in the preview a layer is as sharp as the preview canvas (4096 px at most). Merged HDR
  photos cannot be image layers (only the Background).
- Masks (Interval 13): local adjustments act on the finished 8-bit photo (after its global
  settings, Creative grain and vignette included), not on linear RAW or HDR data, so strong
  local exposure cannot recover clipped highlights; local Detail previews on one CPU thread and
  exports on the page thread (band by band, only where its mask covers); no flow (strokes do
  not build up within themselves), no feathering of a whole mask after combining (gradients have
  feather, brushes hardness), no clipping masks, no component renaming in the UI; 1:1 Detail,
  thumbnails and the Filter Library show the photo without masks; touch was tested with
  synthetic pointer events in emulation and pen pressure only by unit tests of the coverage, not on a
  physical iPhone or pen tablet.
- Geometry is manual: no automatic straightening, lens or camera-profile correction; no
  upscaling; Detail is not previewed while the crop tool is open; perspective corners stay
  inside the frame. Geometry adds the warp to exports (see
  [Geometry](#geometry-crop--transform)). Touch was tested with synthetic pointer events in
  iPhone 13 emulation, not on a physical phone or in Safari.
- Detail previews render on one CPU thread (exports use band workers): see
  [Detail](#detail). A multi-pass WebGL2 Detail preview is not built. 1:1 inspection is not
  available for merged HDR photos.

## Extension points

**Host** (Interval 15): `EditorApp` takes an optional `host` (`{ title, backHref, backLabel,
privacyNote, load(), Panel }`). The public route passes none. The local photography CMS
(`cms/admin/editorHost.jsx`, served only by the CMS) uses it to load a photograph's source and
saved edit document, save treatments and upload a full-resolution render (`HOST_RENDER_SETTINGS`:
JPEG 95, original size). With a host nothing is autosaved to `localStorage`. See
[photography-cms.md](photography-cms.md#editing-in-quangedit).

Every future feature stays non-destructive (settings in the edit document, applied
at render time), local and exportable at full resolution. Not built yet:

| Feature | Where it goes |
| --- | --- |
| More RAW formats (NEF, then CR2/CR3, RAF, ORF) | LibRaw decodes them already; add the maker to `sniffRaw`, then genuine fixtures and `rawFixtures.test.js` cases before claiming support. X-Trans (RAF) needs checking against `checkDecodable`. |
| Clipping masks, layer groups | Nested passes: a clipped layer's `αs` also multiplied by the alpha of the layer below (a second alpha source per pass in `composite.mjs` and the shader). |
| AI subject or sky selection | A new mask component type whose coverage comes from a computed map; the combine rules in `pipeline/mask.mjs` stay. |
| Local adjustments in linear light | Evaluating masks inside the base stage (RAW/HDR linear data) instead of on the finished 8-bit photo; needs the mask in the shader's source space. |
| Canvas-level effects over layers | Vignette, grain and geometry over the whole composite need the spatial renderer on the composited canvas (halo bands per pass). |
| Retouching, healing | Spatial; the tiled renderer and halo bands in `detailRenderer.mjs`. |
| Faster export | Band workers (`detailPool.mjs`) for non-Detail exports and Detail previews; per-pixel stages are independent per band too. |
| GPU Detail | A multi-pass WebGL2 version needs float render targets and parity checks against the CPU renderer. |
| 1:1 for merged HDR | The HDR worker would merge the three full-size files once and keep a crop, as `regionSource` does for one file. |
