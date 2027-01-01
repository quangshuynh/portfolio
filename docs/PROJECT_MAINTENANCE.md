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
| `npm run check:photography` | no | Validates the photography catalog and its derivatives ([photography-catalog.md](photography-catalog.md)) |
| `npm run review:photography -- <command>` | no | Private, resumable review of the camera archive: scan, contact sheets, ratings, shortlist ([photography-catalog.md](photography-catalog.md#reviewing-the-archive)) |
| `npm run publish:photography -- --plan <file>` | no | Dry run, `--render` and `--apply` of a private gallery refresh ([photography-catalog.md](photography-catalog.md#publishing-a-refresh)) |
| `npm run cms` | yes (publishing) | Local photography CMS: drafts, uploads, ordering, preview, QuangEdit treatments, publication pull requests ([photography-cms.md](photography-cms.md)). `--library-dir` (or `PHOTOGRAPHY_LIBRARY_DIR`) lets QuangEdit read camera-library originals in place |

Checks and benchmarks for the photo editor, RAW files and QuangEdit in the CMS are listed in
[photography-editor.md](photography-editor.md#commands), those for the gallery's speed and
fullscreen viewer in [photography-catalog.md](photography-catalog.md#commands). Add new ones
there.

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
| My PC, monitors and other gear | `aboutPage.jsx` (`currentSetup`; the Technology card also names the CPU and GPU) |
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
| `src/editor/raw/rawProfiles.mjs`, `rawAutoExposure.mjs` | RAW rendering profiles (Camera Natural v1–v3 with measured camera calibration, v3 with night scenes and strong reds as cameras render them; Linear, Legacy; doc v14, v15, v21) and the corrective Auto Exposure suggestion. Behaviour and measurements in `docs/photography-editor.md` (RAW); per-camera results in `docs/raw-compatibility.md`. Add a calibration only with many genuine reference photos of that model. |
| `src/editor/io/adobeRgb.mjs` | Adobe RGB camera JPEGs without a profile (names starting with `_`): the one conversion to sRGB, used by the editor and every gallery derivative. Behaviour in `docs/photography-editor.md` (Rendering, preview and export). |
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
