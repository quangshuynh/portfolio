# Project maintenance

How to add, change, reorder, and retire projects on the homepage, and how to
keep their GitHub-hosted screenshots and logos current. Background on the data
model, why assets are served from jsDelivr, and screenshot guidelines is in
[project-assets.md](project-assets.md). The [file map](#file-map) at the end lists
important files across the repository; the steps below do not need it.

## Quick reference

| Command | Network | What it does |
| --- | --- | --- |
| `npm test` | no | Runs every test, including the project data validator |
| `npm run build` | no | Production build |
| `npm run dev` | no | Local site at http://localhost:5173 |
| `npm run assets:refresh -- --dry-run` | yes | Shows which pins would move and why; writes nothing |
| `npm run assets:refresh -- --project <key>` | yes | Moves one repository's pin to its verified latest commit |
| `npm run assets:refresh -- --project <key> --update-dimensions` | yes | Same, and accepts screenshots whose size changed (same shape) |
| `npm run assets:refresh` | yes | Refreshes every repository |
| `npm run prepare:images` | yes | Regenerates the WebP logo, video poster, and local-image derivatives |
| `npm run prepare:social` | no | Renders `public/social-preview.png`, the card shown when the site is shared, from the site's own styles and a QuangEdit screenshot |
| `npm run prepare:videos` | first run | Encodes each project video into `src/assets/video` with ffmpeg (on PATH) from its release attachment; `--project K --input FILE` encodes a local copy instead |
| `npm run check:assets` | yes | Validates data and bundled videos, fetches every remote image, and confirms each video's release source still exists |
| `npm run check:video` | no | Builds the site and plays each project video in Chrome (installed channel), Firefox, and WebKit: desktop, Android and iPhone emulation at 320–430 px, throttled networks (1.6 Mbit/s and 400 kbit/s), and a missing file (message, retry, file link). Fails unless playback starts, time advances, a seek lands, and pause and resume hold. `VIDEO_RUNS=a,b` (`--list`), `VIDEO_SKIP_BUILD=1`, `VIDEO_SHOTS_DIR`, `--url <deployment>`. Emulation only: check real phones separately |
| `npm run measure:photography` | no | After `npm run build`: LCP, CLS, image bytes, full-scroll file choice, viewer open/step timings (first file and the sharp file), viewer bytes and blank frames, editor startup and first preview (`MEASURE_SCENARIOS=load,scroll,viewer,editor`), p50/p95 over `MEASURE_RUNS`, Chromium broadband and slow 4G, Firefox, WebKit. `MEASURE_PROFILES` (`desktop,desktop-2x,mobile`, also `mobile-2x`) and `MEASURE_NETWORKS` narrow a run; `--dist <dir>` compares another build; `--url` measures a deployment; `RAW_COMPAT_DIR` adds RAW previews. The viewer scenario also logs requests (gallery traffic while the viewer is open, cancellations, scroll restore); `MEASURE_VIEWER_SLOW_PAGE=1` throttles the whole visit, `MEASURE_THROTTLE=server` throttles in the server for every engine; `MEASURE_SCENARIOS=sessions` opens the viewer 30 times (`MEASURE_SESSIONS`) and samples heap, DOM nodes and listeners |
| `npm run check:photography` | no | Validates the photography catalog and its derivatives ([photography-catalog.md](photography-catalog.md)) |
| `npm run review:photography -- <command>` | no | Private, resumable review of the camera archive: scan, contact sheets, ratings, shortlist ([photography-catalog.md](photography-catalog.md#reviewing-the-archive)) |
| `npm run publish:photography -- --plan <file>` | no | Dry run, `--render` and `--apply` of a private gallery refresh ([photography-catalog.md](photography-catalog.md#publishing-a-refresh)) |
| `npm run check:photography:viewer` | no | Builds the site and checks the gallery viewer's fullscreen in Playwright WebKit (iPhone 13 emulation, desktop), Chromium (Pixel 7 emulation, desktop) and Firefox: stage fills the viewport, portrait/landscape/square/panoramic photos fit uncropped, a 4× pinch uses the whole viewport and stays anchored, pans stop at the edges, double tap, Reset zoom, rotation, previous/next, swipes (a zoomed drag only pans), no DOM changes during pinch and pan (cost per move printed), Esc, page never scrolls and closing restores its scroll; a history stress run (hundreds of rapid steps, immediate closes, Back/Forward, reload) asserts no refused writes and at most 60 per 10 s. `VIEWER_ENGINES=webkit-iphone,…` limits runs; `SHOTS_DIR` saves screenshots |
| `npm run check:editor:mobile` | no | Real editor layouts at 320–1280 px, phone landscape, mocked keyboard viewports for editing/export fields, repeated exports and viewport restoration in Chromium, Firefox and WebKit with phone emulation. Prints timings (including automation overhead) and Chromium post-GC JS heap. Screenshots: temporary directory or `EDITOR_MOBILE_OUTPUT`. Limit reruns with comma-separated `EDITOR_MOBILE_WIDTHS` / `EDITOR_MOBILE_ENGINES`. Requires Playwright browsers; does not test native keyboards or total device memory. |
| `npm run check:editor` | no | Builds the site and checks the photo editor end to end in a local Playwright Chromium: GPU/CPU parity, import, export, memory ([photography-editor.md](photography-editor.md)) |
| `npm run check:editor:raw` | no | Builds the site and checks RAW in Playwright Chromium, Firefox and WebKit (plus iPhone emulation and no WebGL2): RAW GPU/CPU parity, synthetic DNG import, unsupported and damaged files, white balance, exports against the Node reference, `-quangedit` names. With `RAW_FIXTURE_DIR` (folder with `DSC09420.ARW`) also a genuine ARW import and full-size export with timings and memory; `NEF_FIXTURE_DIR` (folder with `_DSC0051.NEF`) a genuine Nikon NEF with exposure, crop and watermark exported at full size. RAW camera files are never committed; both variables also enable `src/editor/raw/rawFixtures.test.js` in `npm test` |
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
| `npm run check:editor:engines` | no | Builds the site and runs the editor flow (load, import, adjust, compare, export) in Playwright WebKit (iPhone emulation and desktop), mobile Chromium and Firefox, plus no-WebGL2 and no-worker fallbacks. First run `npx playwright install webkit firefox chromium` |
| `npm run cms` | yes (publishing) | Local photography CMS: drafts, uploads, ordering, preview, QuangEdit treatments, publication pull requests ([photography-cms.md](photography-cms.md)). `--library-dir` (or `PHOTOGRAPHY_LIBRARY_DIR`) lets QuangEdit read camera-library originals in place |
| `npm run check:cms:editor` | no | Starts the CMS (offline, temporary workspace, no GitHub call; branches only in a temporary clone) and checks QuangEdit in the CMS in Playwright Chromium, Firefox, WebKit, iPhone 13 and Pixel 7 emulation and without WebGL2: open from the details panel, saved treatment restored, recipe merged keeping mask and rotation, save, full-resolution render, review and approve, a published photograph's limitation and queued image, the Watermark view (preference, bulk staging of one photo through the queue, resume of a stopped run reporting it unchanged, explicit approval, the mark only inside its box, preference kept after remove-approved), phone layout, no request leaving 127.0.0.1. With `CMS_EDITOR_FIXTURE_DIR` (three Sony `.ARW`) Chromium also attaches and renders a RAW and a merged HDR, then runs the HDR watermark workflow on a published photograph: retouching and adjustments, an automatic draft cancelled mid-merge and resumed, a redraft after a retouch change, approval, and a publication dry run in a temporary clone (no camera file in its commit). `CMS_RAW_FORMATS_DIR` (other cameras, e.g. the RAW compatibility samples) adds one attach, full-size render and reopen per validated format plus a refused SRF. `CMS_EDITOR_RUNS=chromium,…` limits runs |


Everything about a project lives in two files:

- `src/data/projects.mjs`: one entry per project (copy, links, logo,
  screenshots, sizes, alt text). Array order is display order.
- `src/data/githubAssets.mjs`: one commit pin per public repository. Asset URLs
  are built from `githubAsset('<key>', '<path>')`, so a pin change moves every
  image from that repository at once. The key is normally the project's slug.

## The usual case: new screenshots in a project repository

1. In the project repository, replace the images (same paths are simplest),
   commit, and push to the default branch.
2. In this repository, on a branch:

   ```bash
   npm run assets:refresh -- --project flipper --update-dimensions --dry-run
   ```

   Read the report. It lists the proposed pin, which referenced images changed,
   and any recorded sizes that would change.
3. Apply it:

   ```bash
   npm run assets:refresh -- --project flipper --update-dimensions
   ```

4. If the report says `logo changed` or `video poster changed`, run
   `npm run prepare:images`.
5. `npm test`, `npm run check:assets`, look at it with `npm run dev`, review
   `git diff`, commit, and open a pull request.

No test expectations need editing: tests derive project expectations, sizes
included, from `projects.mjs`.

### What the Flipper refresh looked like

Flipper's four captures were re-taken at 2880x1800 (previously 1600x1000, the
same 16:10 shape). Without `--update-dimensions` the refresh stops and keeps
the old pin:

```text
SKIP    flipper (quangshuynh/flipper): latest 652b25c fails checks, nothing changes, pin stays at 921dac5
          - screenshot docs/images/flipper-dashboard.png: now 2880x1800, projects.mjs records 1600x1000 (same aspect ratio, flipper); rerun with --update-dimensions to accept the new size
          ...
```

With it, the pin and all four sizes change together:

```text
update  flipper (quangshuynh/flipper): 921dac5 -> 652b25c
          commit: '921dac59074cbcf2ba777cc5f00c4b6c4668f8e4'
       -> commit: '652b25cfbb73fa44d4d47a3dfcf2b228176526aa'
          referenced images changed: screenshot docs/images/flipper-dashboard.png, ...
          sizes in projects.mjs:
            flipper docs/images/flipper-dashboard.png: 1600x1000 -> 2880x1800 (same aspect ratio)
            ...
```

The resulting diff is one changed SHA in `githubAssets.mjs` and eight changed
numbers in `projects.mjs`, nothing else.

## Screenshot size and shape changes

`width` and `height` reserve the image's box before it loads, so they must match
the file. The refresh compares each referenced screenshot with its recorded
size:

| Change | Default | `--update-dimensions` | `--update-dimensions --allow-aspect-change` |
| --- | --- | --- | --- |
| Same size | accepted | accepted | accepted |
| New size, same shape (e.g. 2x capture) | blocked | **written** | written |
| Different shape (e.g. 16:10 to 4:3) | blocked | blocked | **written** |

A different shape changes the card's layout, so `--allow-aspect-change` also
requires `--project`, and the report prints the old and new ratios. Check the
card visually afterwards. A tall phone capture in a project that does not set
`tallScreenshots: true` needs that flag too.

`--update-dimensions` also checks a repository whose pin is already current.
That fixes sizes after a pin was edited by hand:

```bash
npm run assets:refresh -- --project flipper --update-dimensions --dry-run
```

Logos are different: their `width`/`height` record the WebP derivative written
by `prepare:images`, and `npm test` fails if the two disagree. Copy the size
that `prepare:images` prints.

## Asset refresh CLI

```text
npm run assets:refresh -- [options] [repository ...]

  repository              key(s) from githubAssets.mjs (default: all)
  --project K, -p K       same as passing K
  --dry-run, -n           report only; write nothing
  --update-dimensions     accept same-shape size changes; also check current pins
  --allow-aspect-change   with --update-dimensions and --project: accept shape changes
  --help, -h              usage
```

For each requested repository it asks the GitHub API for the latest commit on
the default branch, downloads every image `projects.mjs` references from that
repository at that commit (anonymously, from `raw.githubusercontent.com`), and
checks that each one exists, is under 5 MB, decodes as png, jpeg, webp, avif,
gif, or svg matching its extension, and has the recorded size. Only if every
check passes does it propose the new pin.

What it guarantees:

- A repository that fails any check changes nothing: its pin and its recorded
  sizes stay as they were, so the site keeps serving what it was built with.
- `--project flipper` touches only Flipper's pin and Flipper's screenshots.
- Writes are all-or-nothing. Both files are staged beside the originals,
  re-imported, and compared with the planned change before replacing them. If a
  file was edited while the command ran, nothing is written.
- It runs no git commands and never purges jsDelivr.
- Hidden projects are skipped.

Exit codes: `0` success (or nothing to do), `1` a requested repository was
skipped or the write failed, `2` bad arguments. Unknown repository keys and
options stop the run instead of falling back to "all".

### GitHub token (optional)

Unauthenticated, GitHub allows 60 API requests an hour; a refresh uses two per
repository (three with a token). If you hit the limit:

```bash
GITHUB_TOKEN=$(gh auth token) npm run assets:refresh -- --dry-run
```

`GH_TOKEN` works too. A fine-grained token with no extra permissions is enough.
The token is sent only to `api.github.com`, never to file downloads, and is not
printed or written. With a token, a repository the token can see but the public
cannot is refused explicitly. Never put a token in a URL or in `.env` files that
are committed.

## Troubleshooting a skipped refresh

| Report | Meaning | What to do |
| --- | --- | --- |
| `not found at this commit` | file renamed, moved, or deleted | restore it, or fix the path in `projects.mjs` |
| `every referenced file is missing` | images moved, or the repository went private | as above; private projects use local images |
| `now WxH, projects.mjs records WxH (same aspect ratio ...)` | re-captured at another size | rerun with `--update-dimensions` |
| `aspect ratio changed from A to B` | new shape | check the capture, then `--project K --update-dimensions --allow-aspect-change` |
| `not a readable image` | corrupt file or Git LFS pointer | commit the real image |
| `decodes as X, but the extension says Y` | wrong extension or format browsers cannot show | re-export as png/jpeg/webp under a matching name |
| `... KB is over the 5120 KB limit` | far too large for a portfolio | optimize it (see project-assets.md), push, rerun |
| note: `... is N KB; visitors download it at full size` | over 1 MB; not blocking | consider optimizing |
| `HTTP 5xx, could not verify` / `timed out` / `unreachable` | GitHub or network hiccup | rerun later |
| `rate limited by raw.githubusercontent.com` | too many downloads | wait a few minutes |
| `GitHub API rate limit reached (... resets at HH:MM UTC)` | over 60 calls this hour | wait, or set `GITHUB_TOKEN` |
| `GitHub rejected the token (HTTP 401)` | expired or wrong token | fix or unset it |
| `repository not found or not public (HTTP 404)` | renamed, deleted, or private | fix `owner`/`repo` in `githubAssets.mjs`, or switch to local images |
| `repository is private` | only the token can see it | use local images |
| `changed on disk during the run` | a data file was edited mid-run | rerun |

The command follows each repository's default branch. To pin another commit,
edit the SHA by hand, then run
`npm run assets:refresh -- --project <key> --update-dimensions --dry-run` and
`npm run check:assets`.

## Adding a project

1. **Repository.** Make sure the GitHub repository is public. Private projects
   use local images (see below).
2. **Images in the project repository.** Commit the logo (transparent PNG) and
   screenshots, usually under `docs/images/`, following the guidelines in
   [project-assets.md](project-assets.md#screenshot-guidelines). Push.
3. **Pin.** Add one line to `repositories` in `src/data/githubAssets.mjs`, keyed
   by the project's slug, at the repository's current commit:

   ```bash
   git ls-remote https://github.com/quangshuynh/<repo> HEAD
   ```

   ```js
   newproject: { owner: 'quangshuynh', repo: 'newproject', commit: '<40-character SHA>' },
   ```

   Keep it on one line; the refresh command edits that line.
4. **Entry.** Add the project to `src/data/projects.mjs` where it should appear.
   A More projects entry:

   ```js
   {
     slug: 'newproject',
     name: 'NewProject',
     summary: 'What it is and what it does, in one sentence.',
     detail: 'One supporting paragraph on how it is built.',
     technologies: ['Python', 'FastAPI'],
     links: { github: 'https://github.com/quangshuynh/newproject' },
     logo: {
       file: 'newproject-logo',
       source: githubAsset('newproject', 'docs/images/newproject-logo.png'),
       alt: 'NewProject project logo',
     },
     screenshots: [
       {
         src: githubAsset('newproject', 'docs/images/dashboard.png'),
         width: 1, // filled in by the refresh below
         height: 1,
         alt: 'Describe what the screen shows',
         caption: 'Short title for the image viewer',
       },
     ],
   },
   ```

   A featured entry adds `featured: true`, `label`, `takeaway`, two or more
   `highlights`, a short `label` on each screenshot (gallery tab), and
   `width`/`height` on the logo; it omits `detail`. Copy an existing entry as a
   starting point. Put a demo in `links.live` and docs in
   `links.documentation` (featured) or `links.live` with
   `liveLabel: 'Documentation'` (More).
5. **Sizes.** Let the refresh read the real sizes and verify every file is
   publicly reachable at the pinned commit:

   ```bash
   npm run assets:refresh -- --project newproject --update-dimensions --allow-aspect-change --dry-run
   npm run assets:refresh -- --project newproject --update-dimensions --allow-aspect-change
   ```

6. **Logo derivative.** `npm run prepare:images` writes
   `src/assets/optimized/newproject-logo.webp` and prints its size; for a
   featured project, copy that size into `logo.width`/`logo.height`. Commit the
   WebP.
7. **Validate.** `npm test` (metadata, URLs, sizes, derivatives, alt text) and
   `npm run check:assets` (every remote image actually loads).
8. **Look at it.** `npm run dev`, then open
   http://localhost:5173/#project-newproject (featured) or the More projects
   section. Check every gallery tab, the image viewer, a narrow window, and
   dark mode.
9. **Curation test.** `src/data/projects.test.js` pins the curated order; add
   the slug there. This is the one test that changes when the lineup changes.
10. **Publish.** See [Validate and deploy](#validate-and-deploy).

### Private projects

Never link raw URLs from a private repository. Put the source image in
`src/assets`, add it to `localImages` in `scripts/prepare-site-images.mjs`, run
`npm run prepare:images`, and reference the derivative with
`{ local: '<name>', width, height, ... }`. Omit `links.github`. A project
without a suitable image simply omits `screenshots` (and `logo`); do not make a
placeholder.

## Changing projects

- **Copy.** Edit `summary`, `detail`, `tagline`, `takeaway`, `highlights`, or
  `technologies` in `projects.mjs`. Describe only what the repository actually
  implements; state maturity in the copy (for example Ordixa's "exercised on
  fictional demo data").
- **Reorder.** Move the entry within the array. Featured entries must stay
  above all others (the validator enforces it). Update the order in
  `src/data/projects.test.js`.
- **Promote or demote.** Flip `featured` and move the entry across the
  boundary. A featured project needs `label`, `takeaway`, `highlights`, gallery
  `label`s, and a sized logo; a More project needs `detail`, and its docs link
  moves from `links.documentation` to `links.live` + `liveLabel` (`video` and
  `links.release` are featured-only and must be removed). After flipping, run
  `npm run prepare:images`: featured logos are 780px derivatives, More logos
  132px, so record the new size on a featured logo and drop it on a demoted one.
  `npm test` lists anything missing.
- **Take off the page.** Set `hidden: true` to keep the entry (still validated,
  easy to restore) without rendering it (Repo Radar is kept this way). Older
  and archived work is reached through the GitHub link under More projects,
  not listed. Hidden entries are still in the
  JavaScript bundle; delete the entry instead if it must not be public, and
  remove its pin from `githubAssets.mjs` (`check:assets` reports unused pins).
  Never delete or archive the GitHub repository for this.
- **Rename.** Change `name` and alt text. Keep `slug` unless the old
  `#project-<slug>` link may break; if the repository was renamed, update
  `owner`/`repo` in `githubAssets.mjs` and `links.github`.
- **Replace a logo.** Push the new file to the project repository. If the path
  changed, update `logo.source`. Refresh the pin, run `npm run prepare:images`,
  and copy the printed size into `logo.width`/`logo.height` for featured
  projects.
- **Add, rename, or remove a screenshot.** Edit the `screenshots` array, then
  refresh with `--update-dimensions` (new files start with the
  `width: 1, height: 1` placeholders and need `--allow-aspect-change`).

## Claims that go out of date

Nothing checks these against the real world, so read them at every refresh:

| Claim | Where |
| --- | --- |
| Degree, graduation year, GPA, honors | `education.jsx`, `aboutPage.jsx` (chapter 02), `public/Quang_Huynh_Resume.pdf` |
| Open to internships and co-ops | `footer.jsx` |
| Recent work named in the opening | `header.jsx`, `src/seo/site.mjs`, `scripts/prepare-social-preview.mjs` |
| What I am building, shooting and making | `aboutPage.jsx` (`currently`) |
| Test counts, formats, "live" and "in production" | `src/data/projects.mjs` |

## Adding a project video

Featured projects only. The source video is a GitHub Release attachment of the
project repository; this site serves its own encode of it from
`src/assets/video` (never a hot-linked release URL, which redirects to
short-lived storage that answers `application/octet-stream`). Its poster is a
committed image.

1. Attach the video to a tagged release of the project repository, and commit a
   poster frame (JPEG, the video's shape) under `docs/media/` or
   `docs/images/`. Push.
2. Refresh the pin so the poster is reachable:
   `npm run assets:refresh -- --project <key> --dry-run`, then without
   `--dry-run`.
3. Add the entry, recording the tag-versioned download URL (never
   `releases/latest/`) as `source`:

   ```js
   video: {
     file: '<key>-launch', // src/assets/video/<file>.mp4 and its <file>-poster derivative
     source: 'https://github.com/quangshuynh/<repo>/releases/download/v1.0.0/launch.mp4',
     page: 'https://github.com/quangshuynh/<repo>/releases/tag/v1.0.0',
     poster: githubAsset('<key>', 'docs/media/thumbnail.jpg'),
     width: 1920,
     height: 1080,
     duration: 23, // whole seconds, shown on the play button
     title: '<Project> v1.0.0 launch video',
     caption: 'One line about what the video shows',
   },
   ```

4. `npm run prepare:videos -- --project <key>` (ffmpeg on PATH) writes the
   encode and refuses one that misses the rules in
   [project-assets.md](project-assets.md#project-videos);
   `npm run prepare:images` writes the poster derivative. Commit both.
5. `npm test` (checks the MP4 offline against `width`, `height`, and
   `duration`), `npm run check:assets`, and `npm run check:video`. Press play
   in `npm run dev`, with and without reduced motion, and on a real phone
   through the pull request's preview deployment.

For a new release, change the tag in `source` and `page` together (the
validator rejects a page for a different tag), delete the cached download in
`node_modules/.cache/project-videos`, and rerun `prepare:videos`.

## Verifying jsDelivr URLs

Every remote URL has the form
`https://cdn.jsdelivr.net/gh/OWNER/REPO@<40-character SHA>/path/to/file.png`.
`npm run check:assets` fetches each one, fails on a 4xx or non-image, and warns
on 5xx, timeouts, missing `immutable` caching, and files over 1 MB. To check
one by hand:

```bash
curl -sI https://cdn.jsdelivr.net/gh/quangshuynh/flipper@652b25cfbb73fa44d4d47a3dfcf2b228176526aa/docs/images/flipper-research.png
```

Expect `200`, `content-type: image/png`, and `cache-control` containing
`immutable`. Pinned URLs never change, so there is nothing to purge: a new image
gets a new URL through a new pin. Do not switch to `@main` URLs; the validator
rejects them.

## Validate and deploy

1. Work on a branch, never directly on `main`.
2. Run `npm test`, `npm run build`, and (with network) `npm run check:assets`.
3. Review `git diff`. A refresh normally changes one SHA per repository plus,
   with `--update-dimensions`, the size numbers it reported.
4. Push and open a pull request. CI (`.github/workflows/ci.yml`) runs the tests,
   `check:assets` (an unreachable CDN only warns), and the build.
5. Merging to `main` deploys GitHub Pages through
   `.github/workflows/deploy-pages.yml`, which reruns the tests first; Vercel
   builds `main` as well. A failing test on `main` blocks the Pages deploy.

`npm test` and `npm run build` never touch the network, so a GitHub or jsDelivr
outage cannot break them.

## File map

Important files across the repository, by area. `AGENTS.md` loads at the start of every
agent session, so it stays within 6,000 characters (about 1,500 tokens) and keeps only a
short map; add new rows here.

### Projects and site images

| Path | Role |
| --- | --- |
| `src/data/projects.mjs` | Single source of truth for homepage projects. Plain data, no asset imports (Node scripts read it). Array order is display order. |
| `src/data/githubAssets.mjs` | One commit pin per public project repository; `githubAsset(key, path)` builds pinned jsDelivr URLs. |
| `src/data/validateProjects.mjs` | Deterministic metadata checks, run by `npm test` and `check:assets`. |
| `src/components/sections/projectMedia.jsx` | Video/screenshot gallery (opens on the product, never the logo); the video player's error, retry, and slow-load handling; `homeLightbox.jsx` is the image trigger, fallback, and viewer. |
| `scripts/prepare-project-videos.mjs`, `mp4-inspect.mjs`, `check-project-video.mjs` | Project videos are served by the site (`src/assets/video`, never hot-linked releases): `npm run prepare:videos` encodes them, `mp4-inspect.mjs` checks them offline in `npm test`, `npm run check:video` plays them in real engines. Rules and rationale in `docs/project-assets.md` (Project videos). |
| `scripts/asset-refresh.mjs` | Logic for `npm run assets:refresh` (CLI: `refresh-project-assets.mjs`). |
| `scripts/check-project-assets.mjs` | `npm run check:assets`: validation plus network probe of every remote image. |
| `scripts/prepare-site-images.mjs` | `npm run prepare:images`: WebP derivatives in `src/assets/optimized`. |
| `scripts/prepare-social-preview.mjs` | `npm run prepare:social`: the card shown when the site is shared. |
| `docs/project-assets.md` | Data model, caching rationale, screenshot guidelines. |

### Photography

| Path | Role |
| --- | --- |
| `src/data/photography.catalog.json` | Photography catalog: every photograph, published or draft, in curated order. Schema and workflows in `docs/photography-catalog.md`; logic in `scripts/photography-catalog.mjs`. |
| `scripts/review-photography.mjs`, `photography-archive.mjs` | `npm run review:photography`: private, resumable review of the camera archive (index, contact sheets, ratings), kept outside the repository. Docs in `docs/photography-catalog.md` (Reviewing the archive). |
| `scripts/publish-photography.mjs`, `photography-plan.mjs`, `photography-apply.mjs`, `photography-develop.mjs`, `photography-watermark.mjs` | `npm run publish:photography`: renders and applies a private refresh plan with QuangEdit's own pipeline and watermark. Docs in `docs/photography-catalog.md` (Publishing a refresh). |
| `scripts/photography-responsive.mjs` | Build-time 1600 px photography derivative (from the viewer file, cached in `node_modules/.cache`); `npm run measure:photography` measures page, viewer and editor loading. |
| `scripts/photo-location.mjs` | Finds and clears coordinates in images; its test fails when any tracked image holds them. |
| `scripts/photo-fixtures.mjs` | Photographs used by editor checks and benchmarks, read from a fixed commit so gallery changes never move their measurements. |

### Photography CMS

| Path | Role |
| --- | --- |
| `cms/` | Local photography CMS (`npm run cms`): server, API, publication, dashboard. Docs in `docs/photography-cms.md`. |
| `cms/lib/treatments.mjs`, `editor-api.mjs`, `treatment-publish.mjs`, `cms/admin/editorHost.jsx` | QuangEdit in the CMS (Interval 15): private treatments (edit document v10), editing sources, staged renders, approval, approved images in publication; the editor's CMS host (`EditorApp` `host` prop, served only by the CMS). Docs in `docs/photography-cms.md` (Editing in QuangEdit). |
| `docs/photography-platform/` | Interval 0 audit and architecture for the photography CMS and editor (planning only). |

### QuangEdit (photo editor)

| Path | Role |
| --- | --- |
| `src/editor/raw/` | Editor RAW support (Interval 5, 12 formats since Interval 21): content sniffing (`rawFormat.mjs` lists validated formats), LibRaw wrapper, colour math, worker tasks, queue. Behaviour in `docs/photography-editor.md` (RAW); per-camera matrix and its checks (`check:raw:compat`, `check:editor:raw-formats`, `RAW_COMPAT_DIR`) in `docs/raw-compatibility.md`; notices in `public/photography/third-party-notices.txt`. Add a format only with genuine files passing both checks. |
| `src/editor/raw/rawProfiles.mjs`, `rawAutoExposure.mjs` | RAW rendering profiles (Intervals 22–22.1: Camera Natural v1/v2 with measured camera calibration, Linear, Legacy; doc v14–v15) and the corrective Auto Exposure suggestion. Behaviour and measurements in `docs/photography-editor.md` (RAW); per-camera results in `docs/raw-compatibility.md`. Add a calibration only with many genuine reference photos of that model. |
| `src/editor/model/rawConvert.mjs`, `src/editor/ui/RawConvertDialog.jsx`, `src/editor/io/jpegExif.mjs` | RAW to JPG (single or batch, through the batch export queue) and the camera EXIF written into JPEGs exported from RAW files (no GPS or serials). Behaviour, limits and measurements in `docs/photography-editor.md` (RAW to JPG); check `check:editor:raw-convert` with `RAW_CONVERT_DIR`. |
| `src/editor/hdr/` | Merge HDR (Interval 6): bracket validation, registration, radiance merge, exposure fusion, ghost masks, staged export. Behaviour, limits and measurements in `docs/photography-editor.md` (Merge HDR). Genuine-file tests need `HDR_FIXTURE_DIR`. |
| `src/editor/batch/` | Batch export (Interval 8): queue, collision-safe `-quangedit` names, ZIP parts with client-zip. Selection, sync and batch undo are in `src/editor/model/`; behaviour and limits in `docs/photography-editor.md` (Batch editing). |
| `src/editor/pipeline/geometry.mjs`, `warp.mjs` | Crop & Transform (Interval 10): geometry model and transform order, inverse-mapped resampling shared by preview (shader mirror) and export. Behaviour and limits in `docs/photography-editor.md` (Geometry). |
| `src/editor/pipeline/creative.mjs`, `src/editor/model/overlays.mjs`, `src/editor/text/` | Creative stage and looks (Interval 11), text overlays (schema, bundled OFL fonts, layout, export sprites). Behaviour and limits in `docs/photography-editor.md` (Creative and text). |
| `src/editor/pipeline/digital.mjs`, `src/editor/model/filters.mjs` | Digital effects and the Filter Library (Interval 11.5): capture, JPEG, channel shift, noise; original filters, filter record, thumbnails (`ui/filterThumbs.mjs`). Behaviour, resolution semantics and limits in `docs/photography-editor.md` (Creative and text). |
| `src/editor/model/layers.mjs`, `src/editor/pipeline/composite.mjs`, `blend.mjs`, `compositeShader.mjs` | Layers (Interval 12): stack schema and v8→v9 migration, W3C blend modes, CPU compositor and GLSL mirror; export in `src/editor/io/composeLayers.mjs`, UI `ui/LayersPanel.jsx`. Groups and clipping (Interval 24, doc v17): tree repair in `layers.mjs`, render program and unit edits in `model/layerTree.mjs`, begin/end passes in `composite.mjs`; tests `groups.test.js`, `layerTree.test.js`. Behaviour and limits in `docs/photography-editor.md` (Layers; Groups and clipping). |
| `src/editor/model/masks.mjs`, `src/editor/pipeline/mask.mjs` | Masks and local adjustments (Interval 13): mask schema (image, canvas or layer space; brush strokes, linear and radial gradients), doc v10, per-pixel coverage used by `composite.mjs` and the composite shader; UI `ui/MaskPanel.jsx`, `ui/MaskTool.jsx`. Behaviour and limits in `docs/photography-editor.md` (Masks and local adjustments). |
| `src/editor/model/recipes.mjs`, `recipeReference.mjs` | QuangEdit Recipes (Interval 14): portable recipe JSON (own version, v1), validation, replace/merge apply, saved library, generated authoring reference (`npm run recipe:reference`). UI `ui/RecipeDialog.jsx`, `ui/RecipePanel.jsx`. Behaviour and limits in `docs/photography-editor.md` (QuangEdit Recipes). |
| `src/editor/watermark/`, `cms/lib/watermark.mjs`, `cms/lib/watermark-rules.mjs`, `cms/admin/components/WatermarkView.jsx` | HUYNH Photography watermark (Interval 16.7): the one design spec, layout and renderer (`adjustments.watermark`, doc v11); CMS global preference, portfolio overview, bulk staging rules and review view. Behaviour in `docs/photography-editor.md` (Watermark) and `docs/photography-cms.md` (Watermark). |
| `src/editor/segment/`, `public/photography/editor-models/` | Intelligent selections (Interval 23): Select Sky (U²-Net sky model), Subject/Background (U²-Netp + MobileSAM), Object (MobileSAM taps) in a worker with onnxruntime-web; selection mask components (doc v16, coverage grid stored, never photo pixels). Models are self-hosted with SHA-256 checks; licences in `public/photography/third-party-notices.txt`. Behaviour and measurements in `docs/photography-editor.md` (Intelligent selections); Interval 23.1: candidate ranking and confidence in `subject.mjs`, sky spatial checks in `analysis.mjs`, fp16-stored weights, benchmark `scripts/selection-benchmark.json` (`selection:references`). Checks `check:editor:selection`, `bench:selection`. |
| `src/editor/segment/layerSource.mjs`, `pipeline/composite.mjs` (`adjustmentLayerPass`) | Interval 24.1 (doc v18): selections of an image layer's own source in its 'layer'-space mask; Detail on adjustment layers (one Detail pass, colour after, mixed once). Behaviour and measurements in `docs/photography-editor.md` (Image layer masks and Detail adjustment layers); checks `check:editor:layer-masks`, `scripts/bench-layer-detail.mjs`. |
| `src/editor/segment/recover.mjs` | Recover Detail (Interval 24.3, doc v20): strokes on a selection (`recover`) find thin missed parts in the original pixels inside the refinement pass; automatic recovery was measured and rejected. Behaviour and measurements in `docs/photography-editor.md` (Recover Detail); benchmark `scripts/refine-bench/recover.mjs`. |
| `src/editor/segment/refine.mjs`, `refineClient.mjs`, `scripts/refine-bench/` | Edge refinement (Interval 24.2, doc v19): a selection's grid refined against its owner's original pixels (up to 6144 px) into a sparse tile map, computed in a worker, registered by key (`selectionMask.mjs`) for preview and export (also on export render workers). Only `refine { version, radius }` is saved. Behaviour, measurements and the benchmark (`npm run bench:refine`) in `docs/photography-editor.md` (Edge refinement). |
| `experiments/raw-decode-poc/` | Isolated RAW decoding proof of concept with its own `package.json`; not part of the site build or root `npm test`. |
