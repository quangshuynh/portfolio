# Photography catalog

Every photograph on `/photography`, published or draft, is one record in
[`src/data/photography.catalog.json`](../src/data/photography.catalog.json).
It is plain JSON, so a script or the future CMS can update it without
editing JavaScript. It replaced `src/data/photographs.overrides.mjs` in
Interval 1 (2026-10-22).

| File | Written by | Holds |
| --- | --- | --- |
| `src/data/photography.catalog.json` | People, or later the CMS | Copy, status, category, tags, curated and featured order, manual metadata corrections |
| `src/data/photographs.generated.json` | `npm run prepare:photography` | Derivative names and sizes and the public EXIF subset, for **published** photographs only |
| `src/assets/photography/generated/` | `npm run prepare:photography` | Gallery (900×1200 box) and viewer (2200×1800 box) JPEGs, for **published** photographs only |
| `node_modules/.cache/photography-medium/` | every build (`scripts/photography-responsive.mjs`) | 1600 px JPEG (q84) resized from the viewer file, for viewer files ≥ 1840 px (landscapes); cached by content hash, never committed |
| `scripts/photography-sources.mjs` | People | Build-only camera-library paths (never shipped) |

## Schema (version 1)

```json
{
  "schemaVersion": 1,
  "captureTimeZone": "America/New_York",
  "hero": "shoreline-gold-dusk",
  "categories": ["Automotive", "Places", "Landscape", "Nature"],
  "photographs": [
    {
      "id": "pier-light",
      "slug": "pier-light",
      "status": "published",
      "sourceFilename": "DSC09420.JPG",
      "caption": "Pier light",
      "alt": "A white pier light with a red band …",
      "shape": "portrait",
      "category": "Places",
      "tags": ["Water"],
      "featured": 6,
      "metadata": { "lens": "Corrected lens name" }
    }
  ]
}
```

### Top-level fields

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Always `1` for now. Any other value is rejected; a future change bumps it and ships a migration. |
| `captureTimeZone` | IANA zone used for EXIF times that carry no offset |
| `hero` | `id` of the opening frame. It also drives the hero preload and the page's social image, and must be published. |
| `categories` | Collection names in display order. Every photograph belongs to exactly one, through its `category`. |
| `photographs` | All records. **Array order is the curated order** of the full collection. |

### Record fields

| Field | Required | Rules |
| --- | --- | --- |
| `id` | yes | Stable identifier, `[A-Za-z0-9_-]`, unique. Derivative names are `<id>-gallery.jpg` and `<id>-viewer.jpg`. Never change it once published. |
| `slug` | yes | Deep link (`/photography/#<slug>`), same character set, unique. Never change it once published. |
| `status` | yes | `published` or `draft` |
| `sourceFilename` | yes | Original file name without folders, unique ignoring case; the library folder comes from `photography-sources.mjs` |
| `caption`, `alt` | yes | Non-empty, no surrounding spaces. Captions stay short and factual. |
| `shape` | yes | `landscape` or `portrait` |
| `category` | yes | One of `categories` |
| `collectionCover` | no | `true` on one published photograph per collection. Without an assignment, the first published photograph outside Featured is the cover, or the first published photograph when all are Featured. |
| `tags` | no | Non-empty list of distinct values; omit for none |
| `featured` | no | Position in the Featured selection. Published ordinals must be unique and run 1..n without gaps. Drafts cannot be featured. |
| `metadata` | no | Corrections to extracted EXIF: `capturedAt`, `camera`, `lens`, `focalLength`, `aperture`, `shutterSpeed`, `iso`, `location`. `null` hides the extracted value. |

Unknown fields are errors, so a typo fails instead of being ignored.

Lens display aliases live in `src/util/lensNames.js`. Imports and metadata
refreshes keep the camera-reported value in the generated manifest.

### Publication

- **Published** photographs appear in the gallery, lightbox, sitemap, JSON-LD
  and preloads. Each has a manifest entry and two derivatives.
- **Drafts** appear nowhere public. They have no manifest entry, no derivative,
  and contribute nothing to the bundle.
  - The build serves the browser a filtered view (`virtual:photography-catalog`),
    and browser code never imports the catalog file; a test enforces both.
  - The build fails if a draft has a manifest entry or a derivative, because
    every file in the derivatives folder ships.
  - `prepare:photography` skips drafts and refuses `--only <draft>`.
- `curatedOrder` (the "No. 01" labels) is the position among **published**
  photographs, so publishing a draft renumbers the photographs after it, as
  inserting one always has.

## Commands

| Command | What it does |
| --- | --- |
| `npm run check:photography` | Validates schema, canonical formatting, manifest and derivatives; lists orphaned derivatives without failing |
| `npm run check:photography -- --write` | Same, and rewrites the catalog in canonical form (fixed key order, two-space indent, trailing newline) |
| `npm run prepare:photography -- --library-dir E:/cameras --only <ids>` | Generates derivatives and manifest entries for published photographs. Always pass `--only`: a full run rewrites every record. |
| `npm run review:photography -- <command>` | Private review of the camera archive ([below](#reviewing-the-archive)) |
| `npm run publish:photography -- --plan <file>` | Publishes, withdraws and reorders many photographs at once ([below](#publishing-a-refresh)); a dry run unless told otherwise |
| `npm test`, `npm run build` | Both also validate the catalog; the build stops on any error |

Error messages name the record and field, for example
`photographs[12] ("pier-light"): "featured" must be a positive whole number.`

Two more commands measure and check the public gallery in real browsers:

| Command | Network | What it does |
| --- | --- | --- |
| `npm run measure:photography` | no | After `npm run build`: LCP, CLS, image bytes, full-scroll file choice, viewer open/step timings (first file and the sharp file), viewer bytes and blank frames, editor startup and first preview (`MEASURE_SCENARIOS=load,scroll,viewer,editor`), p50/p95 over `MEASURE_RUNS`, Chromium broadband and slow 4G, Firefox, WebKit. `MEASURE_PROFILES` (`desktop,desktop-2x,mobile`, also `mobile-2x`) and `MEASURE_NETWORKS` narrow a run; `--dist <dir>` compares another build; `--url` measures a deployment; `RAW_COMPAT_DIR` adds RAW previews. The viewer scenario also logs requests (gallery traffic while the viewer is open, cancellations, scroll restore); `MEASURE_VIEWER_SLOW_PAGE=1` throttles the whole visit, `MEASURE_THROTTLE=server` throttles in the server for every engine; `MEASURE_SCENARIOS=sessions` opens the viewer 30 times (`MEASURE_SESSIONS`) and samples heap, DOM nodes and listeners |
| `npm run check:photography:viewer` | no | Builds the site and checks the gallery viewer's fullscreen in Playwright WebKit (iPhone 13 emulation, desktop), Chromium (Pixel 7 emulation, desktop) and Firefox: stage fills the viewport, portrait/landscape/square/panoramic photos fit uncropped, a 4× pinch uses the whole viewport and stays anchored, pans stop at the edges, double tap, Reset zoom, rotation, previous/next, swipes (a zoomed drag only pans), no DOM changes during pinch and pan (cost per move printed), Esc, page never scrolls and closing restores its scroll; a history stress run (hundreds of rapid steps, immediate closes, Back/Forward, reload) asserts no refused writes and at most 60 per 10 s. `VIEWER_ENGINES=webkit-iphone,…` limits runs; `SHOTS_DIR` saves screenshots |

## Common changes

- **Add a photograph:**
  1. Add a record with `"status": "draft"` where it belongs in the sequence.
  2. When it is ready, set `"published"`.
  3. Add its library path if it comes from the camera library.
  4. Run `prepare:photography -- --only <id>`.
- **Reorder:** move the record within `photographs`.
- **Feature or unfeature:** set or remove `featured`, keeping the published
  ordinals 1..n.
- **Change the hero:** set `hero` to a published `id`.
- **Withdraw:**
  1. Set `"draft"`, or delete the record.
  2. Remove its manifest entry and its two derivatives; the build reports them
     until you do.
  3. The `PUBLISHED_PHOTOGRAPH_IDS` test in
     `src/data/photographyPipeline.test.js` protects older published links;
     changing it needs the owner's approval.

## Reviewing the archive

`npm run review:photography -- <command>` remembers what has been looked at, so an unchanged
archive is never reviewed twice. It only reads the archive. Its index, previews, contact sheets
and ratings live in `~/.photography-cms/archive` (or `PHOTOGRAPHY_REVIEW_DIR`), never in this
repository, and it refuses a folder inside the archive.

| Command | What it does |
| --- | --- |
| `scan --library <archive>` | Indexes new and changed files. Stop it whenever you like; the next run continues, and tries unreadable files again. Files are known by content, so a renamed or moved photograph keeps its rating. |
| `status` | Frames, near-identical groups, ratings, and what nobody has seen |
| `sheets` | Contact sheets of everything unrated, one cell per group. `--rated A,B`, `--only <text>` or `--published` pick others, such as frames rejected last time. |
| `rate <sheet> "3=A 7=B:note" --rest D` | Records ratings (S+ to D) and how closely they were looked at (`--depth sheet`, `large` or `full`). The log only grows; the latest rating counts. |
| `list --rated S,A` | The shortlist, best first, with notes |
| `view <file…>` | One large copy per file, RAW files included |

A RAW file and its JPEG count as one frame. Ratings are private opinions: keep them, and the
reasons for rejecting a photograph, out of commits and pull requests.

### Publishing a refresh

A refresh is one private JSON plan, kept beside the review data: `withdraw` (with reasons),
`publish` (source in the archive, edit, watermark, copy), `order`, `featured`, `hero` and
`covers`. The fields are described at the top of `scripts/photography-plan.mjs`, and the edit
settings at the top of `scripts/photography-develop.mjs`.

1. `publish:photography -- --plan <file>` checks the plan and prints what would change.
2. `--render` develops and watermarks its photographs beside the plan. Look at every one.
   RAW files go through QuangEdit's Camera Natural v2 and Auto Exposure; camera JPEGs go through
   the same adjustment stages. Unchanged photographs are not rendered again.
3. `--apply` writes the derivatives, manifest, library paths and catalog, and removes the
   derivatives of withdrawn photographs. Everything is checked before the first write; if it
   breaks off, run it again. Undo it with git.
4. Look at the real page at desktop and phone width: rows depend on photo shapes, not only on
   the order.

After a correction, edit the plan and repeat the steps; only what changed is touched. Withdrawing
a photograph deletes its record, so its link stops working; git keeps the old files.

- **Color:** some cameras save Adobe RGB JPEGs without a color profile (names starting with
  `_`), which browsers show washed out. Refresh plans convert them to sRGB.
- **People, plates, places:** publish no identifiable people, and blur number plates with the
  plan's `blur`. Derivatives carry no metadata; `scripts/photo-location.test.mjs` also fails when
  any image in the repository holds coordinates (clear a JPEG with
  `node scripts/photo-location.mjs --remove <file>`).

## How the CMS reads and updates it

The local CMS ([photography-cms.md](photography-cms.md), Interval 2) uses
`scripts/photography-catalog.mjs`, which has no file or network access:

1. `parseCatalog(text)` reads and validates. It throws a `CatalogError` whose
   `errors` array lists every problem.
2. The CMS edits the plain object: changes status, fields, array order,
   `featured`, `hero`.
3. `catalogErrors(catalog)` validates before saving; nothing invalid is ever
   written.
4. `serializeCatalog(catalog)` produces canonical text, so each save is a
   minimal, reviewable diff.
5. `publicPhotographs(catalog)` is the public view, and
   `assetReport(catalog, generated, files)` checks assets before a publish
   PR.

The working copy, with drafts, lives in a private workspace folder outside
the repository; R2 was not used. Publishing writes only the **published**
records into the repository catalog through a pull request, so drafts no
longer appear in this repository at all. It also runs the image pipeline
for newly published IDs.

## Migration from the overrides (Interval 1)

1. `scripts/migrate-photography-overrides.mjs` (commit `c1acf88`) converted the
   overrides:
   - every record became `"published"`,
   - array order was kept,
   - `taughannock-falls`'s manual `lens` moved under `metadata`,
   - `PHOTOGRAPHY_HERO_SLUG`, `PHOTOGRAPHY_CATEGORIES` and
     `EXIF_CAPTURE_TIMEZONE` became `hero`, `categories` and
     `captureTimeZone`.
   It refused to write unless the result reproduced the overrides exactly,
   and a test pinned the committed catalog to its output.
2. Commit `6925076` switched the site, SEO build and pipeline to the catalog
   and removed the overrides and the migration script.
3. Compared with the pre-migration build:
   - The rendered `/photography` DOM, all 53 merged records (fields, order,
     featured, hero, categories, time zone), `sitemap.xml` and the emitted
     photo asset names are identical.
   - Built HTML differs only in JavaScript chunk hashes, for both the root
     and the `/portfolio/` GitHub Pages builds.
4. No original or derivative was re-encoded, moved or deleted.

### Rollback

```bash
git revert 6925076 c1acf88
```

This restores `photographs.overrides.mjs` and the previous loaders. The
derivatives and `photographs.generated.json` were not changed by the
migration, so nothing needs regenerating. If the catalog has been edited
since, carry those edits back into the overrides by hand: drafts have no
equivalent there and must stay out.

## Orphaned derivatives

Fourteen viewer JPEGs in `src/assets/photography/generated/` belong to no
record. They are earlier removals, and they still ship because the folder is
globbed:

`bird-in-bare-branches`, `genesee-gorge-kodak-tower`, `gorge-cascade`,
`high-falls-rochester`, `impreza-through-the-fence`, `letchworth-gorge-wall`,
`letchworth-upper-falls`, `orange-domes`, `rochester-skyline-dusk`,
`rush-rhees-reading-room`, `shoreline-at-dusk`, `south-bristol-overlook`,
`steel-over-white-water`, `waterfall-spring-runoff` (each `-viewer.jpg`).

They are kept until the owner approves deleting them.
`scripts/photography-catalog.repo.test.mjs` pins this exact list, so any
change to it is deliberate.

## Fullscreen viewing

The gallery viewer (Featured, collections, the archive and `#slug` links) has **Enter
fullscreen** (or `F`). `src/components/utilities/useFullscreen.js` is the one implementation,
also used by the CMS comparison and the editor's workspace: the Fullscreen API where the
browser allows it for an element, otherwise (iPhone Safari, or a refused request) an
immersive view that fills the viewport inside the browser's own chrome. Fullscreen shows the
viewer derivative (2200 px, the largest public image) fitted without enlarging past its pixels;
details move to the information sheet; previous/next, arrows, zoom and pan keep working; `Esc`
leaves fullscreen before it closes the viewer; closing the viewer leaves fullscreen and returns
focus to the thumbnail.

In fullscreen the photograph and its gesture surface fill the whole screen (the toolbar and
previous/next float above it, inside the safe-area insets). The backdrop is sized to the
visual viewport (`--photography-viewport-height`, updated on resize, rotation and mobile
toolbar changes) and has `touch-action: none`, so the page behind never scrolls or zooms. The
gesture surface fills the stage in every mode: it is never sized to the fitted photograph, which
was the old mobile bug (a pinch enlarged the photo only inside its fitted box). Pans paint the
transform from a ref without re-rendering. `npm run check:photography:viewer` checks this in
real layout (see [Commands](#commands)). Zooming past 100% enlarges the 2200 px viewer image;
there is no larger public derivative.

**Loading** (Interval 23.2). Pages offer gallery, medium (1600 px, landscapes) and viewer files in
`srcset`; archive frames state their exact rendered width in `sizes`, the hero is preloaded with
the same `srcset`. The viewer picks the narrowest file covering the fitted size at the device
pixel ratio (`pickPhotographSource`), upgrades it when zooming, and shows an already-loaded file
underneath until it is decoded. Neighbours are prefetched at low priority only after the shown
photograph has arrived (at most four; obsolete ones and abandoned downloads are cancelled).
Archive `sizes` cap the density at 2× (`ARCHIVE_MAX_DENSITY`), so 3× phones keep the 900 px files
there. `npm run measure:photography` measures it (see [Commands](#commands)); against Interval
23.1, a full scroll fell from 35.1 to 14.1 MB on a 2× desktop, 12.2 to 10.8 MB on a 3× phone and
11.4 to 10.5 MB at 1×, and slow-4G hero LCP from 2.67 to 2.33 s (desktop) and 2.58 to 2.22 s (phone).

**Viewer loading** (Interval 23.3, `viewerLoading.js`). Where the fitted size needs the 2200 px
file (2× desktops, large 1× fullscreen) the viewer shows the 1600 px file first, or the full file
when the page or viewer already loaded it, and swaps the full file in, decoded off screen, once
the photograph stays shown: 0 ms on fast links, 250 ms by default, 700 ms on slow links, only on
zoom with Data Saver; zooming upgrades at once. The tier comes from `navigator.connection`
(`downlink`, `rtt`, `saveData`; Chromium's throttling sets those, not `effectiveType`) and
`deviceMemory`; Safari and Firefox expose none and get the default. Neighbours are prefetched
in the direction of travel first, at the first size (full size on fast links), two at once, one
at a time on slow links, only the next with Data Saver. The `img[data-full]` carries
`data-sharp`. Measured A/B against Interval 23.2 (Chromium p50/p95, 4 runs × 6 steps, two rounds):
step latency, blank frames and open times are unchanged within noise on every profile; 2×
viewer bytes fell (Chromium p95 0.7–1.8 → 0.6–0.9 MB; Firefox 6.3 → 5.5 MB, WebKit 2.3 → 1.5 MB
per session) with half as many 2200 px downloads in WebKit. The "2× slow 4G barely improved"
result of 23.2 was mostly the harness: `click()` scrolled back ~3900 px under throttling and woke
Featured lazy images (fixed). With the whole visit on slow 4G (`MEASURE_VIEWER_SLOW_PAGE=1`),
viewer requests compete with archive images still downloading behind the overlay; that, not the
viewer's choice of file, is the remaining delay (41–68% blank frames in both builds).

**Viewer priority** (Interval 23.4). Moving to another photograph cancels neighbour prefetches no
longer wanted at once (the new photograph's own file keeps downloading); the shown photograph's
sharper file loads at `fetchPriority="high"` and no further prefetch starts until it arrives.
Placeholders and "already loaded" also count files the browser finished without a load event
(Resource Timing), because Chromium and WebKit complete a cancelled download once its response
has started. Gallery images behind the viewer are **not** paused, by measurement:

| Removing `src`/`srcset` from a downloading `<img>` | Chromium | WebKit | Firefox |
| --- | --- | --- | --- |
| Request not yet answered | cancelled | not cancelled | cancelled |
| Response already streaming | finishes anyway | finishes anyway | cancelled |

Pausing them (tried and reverted) saved nothing in Chromium/WebKit and lost the placeholders those
files would have given: WebKit desktop blank frames went 3% → 34%. In Firefox it cut step p95
5.8 → 1.9 s but raised p50 48 → 186 ms. `measure:photography` now logs every request (CDP in
Chromium, or the server with `MEASURE_THROTTLE=server` in every engine). Whole-visit slow 4G,
p50/p95 over 4 sessions × 6 steps, main → this interval: server-throttled Chromium phone step
p95 7.2 → 0.3 s and blank frames 31.8 → 10.4%, WebKit phone 37.6 → 31.6%; WebKit desktop
(3.0%), Chromium desktop (5.6 → 6.4%) and CDP-throttled Chromium (phone 31.2 → 30.7%) unchanged
within noise; blank frames swing ±10 points between rounds of one build. The remaining contention
is gallery downloads already started before opening (2.6–3.1 MB arrive while the viewer is open
on a CDP-throttled desktop), which only fewer simultaneous gallery requests could reduce. Thirty
sessions (`MEASURE_SCENARIOS=sessions`): Chromium heap after GC 4–5.5 MB, flat after session 10,
DOM nodes and listeners flat; no viewer images left in any engine.

**History (Interval 23.5, `src/util/navigation.js`).** WebKit throws a `SecurityError` past 100
`pushState`/`replaceState` calls per 10 s (measured: the 101st). Every viewer step used to push, so
a held arrow key reached that limit in about a second. Chromium and Firefox cap session history at
50 entries, so one session also pushed out older ones. Now:

| Action | History |
| --- | --- |
| Open from the gallery | one pushed entry (its state has `returnTo`, the gallery URL) |
| Previous/next, keys, swipes | replace that entry; a step requested after closing is dropped |
| Close (button, Escape) | the browser's Back to the gallery, so Forward reopens the photo left; a direct link (nothing beneath) replaces its entry with the gallery |
| Browser Back/Forward | closes/reopens; discards any pending write |
| Refresh, share | the URL is the photo shown (at most 250 ms behind during a burst) |

The app shows the requested location at once. Writes follow a budget (20 at once, then 4 per
second: at most 60 in any 10 s), so a burst coalesces into one trailing write of the latest URL.
A refused write is retried each second (one `console.warn` in development). A write requested
during a close's Back waits for it. A page being hidden writes at once. Closing never waits for a
write. `check:photography:viewer` counts every write in all five runs (hundreds of held-key, click
and swipe steps, immediate closes, Back mid-burst, reload): busiest 10 s 51–59 writes, none
refused. A reload takes the URL of that instant, so a reload within 250 ms of a held key can
open a photo a few steps earlier.

**Physical iPhone (pending).** Not run: no device access. On the deployed commit, note iOS and
Safari versions and the network, then check: first gallery load and fast scrolling; open a frame
before the archive finishes loading; ten rapid swipes; pinch to 400% and pan; double tap;
portrait/landscape rotation while zoomed; toolbar collapse/expand; close returns to the same frame;
thirty open/close cycles; background Safari for a minute and resume; open after other heavy tabs
(memory pressure). History (Interval 23.5, iPhone 16e): hold a hardware-keyboard arrow or swipe
through 50+ photos, then Close: it closes at once and the address bar shows the gallery; Forward
reopens the last photo, Back closes it; Share right after swiping gives the photo shown; the
edge-swipe Back gesture closes the viewer; open a shared link in a new tab, step, close, then Back
leaves the site.

**Zoom gestures** (`photographyLightbox.jsx`, tested in `photographyGestures.test.jsx`): the
image area has `touch-action: none`, so the viewer handles them itself. Two fingers zoom
(100–500%) around their midpoint, which follows the fingers; lifting one continues as a pan;
one finger pans while zoomed, kept inside the photo's edges. A double tap zooms to 250% at the
tap, or back to the fit when zoomed (the `dblclick` a browser may send after it is ignored); a
mouse double-click and the wheel (both around the pointer), `+`/`-`, the zoom buttons and **Reset zoom** still work. A
new photograph starts at the fit, sized from its catalog dimensions before it is painted, and
fades in once decoded. At the fit one finger swipes to the previous or next photograph: the image
follows the finger and changes past a fifth of the stage (at most 96 px) or on a flick, and
springs back otherwise (past the first or last it only gives a little). Zoomed, the same drag
only pans; a pinch never navigates. Pinch, pan and swipe paint the image and the percentage
from refs, so nothing re-renders until the fingers lift (`check:photography:viewer` counts DOM
changes). Browser page zoom outside the image is unchanged.
