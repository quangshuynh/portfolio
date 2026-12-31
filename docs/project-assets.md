# Project data and GitHub-hosted assets

Every project on the homepage comes from one file, `src/data/projects.mjs`.
Screenshots of public projects are served from each project's own GitHub
repository, pinned to a commit. This page explains how that works and how to add
or update a project.

## Data model

`src/data/projects.mjs` exports `projects`, plus `featuredProjects` and
`moreProjects` filtered from it. Array order is display order, curated by hand
(never sorted or discovered); featured entries come first, and entries with
`hidden: true` are left out of both sections.

| Field | Used by | Notes |
| --- | --- | --- |
| `slug`, `name` | both | `slug` gives the `#project-<slug>` deep link on featured cards |
| `featured` | both | `true` puts the project in "Featured projects" |
| `hidden` | neither | `true` keeps the entry (validated) but renders it nowhere |
| `label`, `takeaway`, `highlights[]` | Featured | type line, one-sentence takeaway, 2+ engineering highlights |
| `tagline`, `detail` | More | optional short positioning line; one supporting paragraph |
| `summary` | both | what it is and what it does |
| `technologies[]` | both | rendered as tags |
| `links` | both | `github`, `live`, `liveLabel` (More), `documentation` and `release` (Featured) |
| `logo` | both | `{ file, source?, width?, height?, alt, className?, trim? }` |
| `screenshots[]` | both | `{ src \| local, width, height, alt, caption, label? }` |
| `video` | Featured | `{ file, source, page, poster, width, height, duration, title, caption }`; see [Project videos](#project-videos) |
| `tallScreenshots` | Featured | caps portrait captures at 440px and frames them like a device |
| `facts` | Featured | two to four verifiable facts, at most 40 characters each, shown as chips |
| `category` | More | one of `PROJECT_CATEGORIES` in `projects.mjs`; drives the filter chips |
| `private` | both | private repository: no `github` link, local images only, links optional (a card with none says "Private repository") |

A featured project with a video or several screenshots gets a tabbed gallery
that opens on the product: the Video tab when there is one, otherwise the first
screenshot (one tab per screenshot, `label`). The logo is a small mark in the
card's head line, never a gallery slide. One screenshot is shown alone; a
project with no screenshots shows its logo. In More projects, the first
screenshot is the card preview (else the logo on a quiet panel), and clicking it
opens every screenshot in the image viewer. Every card, featured or not, keeps
the `#project-<slug>` anchor; a link to a More project hidden by the collapsed
view expands the list.

The file is plain data with no asset imports, so Node scripts
(`prepare:images`, `check:assets`) can read it too.

## Where images come from

| Image | Served from | Why |
| --- | --- | --- |
| Screenshots of public projects | `cdn.jsdelivr.net/gh/OWNER/REPO@SHA/path` | The repository is the source of truth; no copy lives here |
| Logos (all projects) | `src/assets/optimized/*.webp`, bundled | Shown at 44px or 260px. The originals are 250 KB to 1.4 MB |
| Private projects (585Dashcam585, 585photo585, DevPulse, Autos Explained) | `src/assets`, through `prepare:images` | Private repositories have no public raw URLs. DevPulse uses only its synthetic fixture captures; Autos Explained, frames of its public YouTube films and a capture of its local studio |
| Captures taken for the portfolio (QuangEdit, Homemade, the Hymical Forms diagram) | `src/assets/projects`, through `prepare:images` | QuangEdit lives in this repository (its captures use the author's own photographs, opened from the original files); Homemade has no screenshots in its repository, so these are captures of its live site; the diagram is drawn from the hymical/forms source. Move to `githubAsset()` once a repository commits its own screenshots |
| Video posters | `src/assets/optimized/<file>-poster.webp` (1280 px), bundled; derived from a commit-pinned repository image | Same origin as the page, and 45 KB instead of Ordixa's 221 KB original |
| Videos (Ordixa launch video) | `src/assets/video/<file>.mp4`, bundled under a content-hashed URL | Encoded from the project's release attachment by `prepare:videos`; served as `video/mp4` with byte ranges |

Logo derivatives are still *derived from GitHub*: `logo.source` records the
pinned original, and `npm run prepare:images` downloads it and writes the WebP.
An SVG original (Transcriber's favicon) is rasterized at high density first, so
a small mark stays sharp.

### Delivery provider and caching

Remote images use **jsDelivr's GitHub endpoint**, always pinned to a full
40-character commit SHA (`src/data/githubAssets.mjs`):

- A commit URL is immutable. jsDelivr serves it with
  `Cache-Control: public, max-age=31536000, s-maxage=31536000, immutable`, so
  browsers and the CDN can keep it for a year. The checked responses were
  `image/png` with `access-control-allow-origin: *`.
- `raw.githubusercontent.com` returns `max-age=300`. It is a file endpoint, not a
  CDN with an availability guarantee, and it rate-limits.
- `@main` (or a tag) on jsDelivr is cached for 7 days in browsers and 12 hours at
  the edge (measured: `max-age=604800, s-maxage=43200`). A deploy could show a
  mix of old and new images, and an image changes without any portfolio commit.
  `githubAsset()` refuses non-SHA refs.

jsDelivr is a free public CDN with no SLA. If it is unreachable, screenshots
show a "Preview unavailable" placeholder (keeping their alt text), and the
image viewer says the image could not be loaded. Nothing else on the page
depends on it.

## Asset path conventions in project repositories

Use the repository's existing layout. The current repositories use:

- `docs/images/<name>-logo.png` for logos (transparent PNG)
- `docs/images/<screen>.png` or `docs/images/screenshots/<screen>.png`
- `docs/images/studio/<screen>-<width>.png` for responsive captures (PuzzlePress)

For a new project, `docs/images/` beside the README is a good default. The
README can then embed the same files.

## Screenshot guidelines

- Real application captures only, using demo or fictional data. Never mock-ups,
  and never real customer or personal data.
- Landscape around 16:10 to 4:3 fits a gallery best. Phone captures work with
  `tallScreenshots: true`. Avoid full-page captures taller than about 2:1, which
  shrink to unreadable strips.
- 1440 to 2880px on the long edge (a 2x capture of a 1440px window is fine),
  PNG for UI. Keep each file under about 600 KB: `check:assets` and
  `assets:refresh` warn above 1 MB, and `assets:refresh` refuses files over
  5 MB. Run captures through an optimizer
  such as `oxipng -o 4` or `pngquant --quality 80-95` before committing them
  to the project repository.
- Alt text describes what the screen shows, not what the feature is called.
  Captions are a short title for the viewer.
- Record the image's real `width` and `height`. They reserve layout space before
  the lazy image loads. `npm run assets:refresh -- --project <key>
  --update-dimensions` reads and writes them for you.

## Adding, updating, and refreshing projects

Step-by-step workflows (adding a project, replacing screenshots, the
`assets:refresh` command and its flags, size changes, troubleshooting, and
deploying) are in [PROJECT_MAINTENANCE.md](PROJECT_MAINTENANCE.md).

### Private or unavailable assets

- Never link raw URLs from a private repository. They 404 publicly, and a token
  in the URL would publish the token.
- For a private project, place the source image in `src/assets`, add it to
  `localImages` in `scripts/prepare-site-images.mjs`, and reference the
  derivative with `{ local: '<name>' }`.
- A project with no suitable image simply omits `screenshots` (and `logo`). The
  card renders without a visual. Do not create a placeholder screenshot.

## Project videos

A featured project may have one `video`, shown as the first gallery tab.

**Hosting.** The site serves its own copy. `npm run prepare:videos` encodes
the release attachment recorded as `video.source` (a tag-versioned
`releases/download/<tag>/` URL from the project's own repository) into
`src/assets/video/<video.file>.mp4`, and the build ships it under a
content-hashed `/assets/` URL: Vercel answers `video/mp4` with byte ranges
(`206`) and a one-year immutable cache, GitHub Pages `video/mp4` with byte
ranges.

Ordixa's video used to be hot-linked from
`github.com/quangshuynh/ordixa/releases/download/v2.0.0/launch.mp4`. That URL
answers `302` to a signed URL on `release-assets.githubusercontent.com` that
expires within an hour, and the file comes back as
`application/octet-stream` with `Content-Disposition: attachment`. Desktop
Chrome, Firefox, and WebKit played it, but a declared media type and no
cross-origin redirect are what iPhone Safari can be relied on to accept, and a
page left open past the signature's expiry could no longer seek. The
validator now rejects a `video.src`.

**Encoding.** H.264 High@4.0 with at most 4 reference frames, 4:2:0 8-bit,
keyframes every 2 s, colour tagged, AAC-LC 144 kbps at 48 kHz stereo, and the
index before the media data (`+faststart`). That sits inside Apple's published
iPhone envelope (High@4.1, AAC-LC up to 160 kbps) and the Level 4.x limit of
many Android hardware decoders. The release file was High@5.0 with 5
reference frames, 196 kbps audio, untagged colour, and keyframes up to 5.2 s
apart. Colour is described, not converted: the Ordixa frames were converted
from RGB with ffmpeg's default BT.601 matrix, so that matrix is tagged
(converting to BT.709 measurably moved the colours further from the poster).
`npm test` inspects every bundled file offline with `scripts/mp4-inspect.mjs`:
faststart, codec, profile, level, chroma, colour tags, keyframe gap, audio, an
8 MB budget, and the `width`, `height`, and `duration` in `projects.mjs`.

**Poster.** `poster` is a commit-pinned jsDelivr image from the repository
(Ordixa: `docs/media/thumbnail.jpg`, 1920x1080, 221 KB). `prepare:images`
derives `<file>-poster.webp` (1280 px, 45 KB), which the page and the player
use; the validator requires it to have the video's shape. `assets:refresh`
checks that the original exists and says when it changed, as for a logo.
Ordixa's README GIF (`docs/media/ordixa-loop.gif`, 830 KB) is not used: it
repeats the video's content at a larger cost than the poster.

**Loading.** Only the poster (lazy, with intrinsic size) loads with the page.
The `<video>` element (with `controls`, `playsInline`, `preload="metadata"`)
is created when the visitor presses play, and playback with sound starts from
that press; nothing autoplays. With `prefers-reduced-motion: reduce` the player
loads paused and waits for its own controls. Poster, player, and fallback share
one frame with the video's aspect ratio, so nothing shifts.

**Errors.** A failed load says why (network, decoding, or a file the browser
cannot load) and offers **Try again** (a fresh element and request) and **Open
the video file** (the MP4 itself, which a phone's own player can open); the
frame grows to fit that message on a narrow phone instead of clipping it.
Waiting more than 12 s for data shows the same two actions under the player
without stopping it. If the browser refuses `play()`, a note asks for a press
on the player's own control. The caption always links the release page.

**Checks.** `npm test` runs the file checks above; `npm run check:assets`
prints each encode and confirms its release source still exists; `npm run
check:video` plays each video in real engines (see
[PROJECT_MAINTENANCE.md](PROJECT_MAINTENANCE.md#adding-a-project-video)).
Emulated phones are not phones: iPhone Safari and Android Chrome need a real
device check.

## Ordixa presentation

Ordixa (formerly Business Data Automation, same repository, renamed) has the
site's launch video (v2.0.0), a mark logo (`docs/images/ordixa-logo2.png`,
trimmed), and five real captures from its fictional demos: the reconciliation
Summary and Exceptions sheets, the comparison change report, the guided demo
run, and the results page of the local browser workspace. The copy covers what
v2.0.0 implements (reconcile, clean, and compare workflows, versioned TOML
profiles, check-profile preflight, exact Decimal parsing, held-back rows with
reasons, atomic runs, checksummed manifests, and `verify`) and labels the
workspace as merged after v2.0.0: a page served only on 127.0.0.1 that hands
runs to the unchanged CLI. It says the tool has been exercised on fictional
demo data, and claims no hosted app or customers (`docs/images/dashboard.png`,
from the old Business Data Automation dashboard, is not used). There is no
deployed demo, so none is linked. The launch video predates the workspace and
does not show it.

## Known limitations

- jsDelivr is a third-party CDN without an SLA; screenshots degrade to placeholders
  if it is down.
- jsDelivr serves files as committed and does not resize them. The gallery requests
  a screenshot only when its tab is opened, but that request is the full PNG
  (100 to 560 KB). Flipper's 2880x1800 recapture grew its four files from
  about 350 KB to 500 KB in total (108 to 131 KB each), within the guideline,
  so no resizing step was added.
- jsDelivr's GitHub endpoint has file-size limits. Screenshots should stay far below them anyway.
- A bundled video adds its size to the repository and every deploy (Ordixa:
  5.5 MB). Keep each under the 8 MB budget; a long video would need a
  streaming host instead.
- `prepare:videos` downloads a release attachment once into
  `node_modules/.cache/project-videos`. An attachment replaced under the same
  tag and name keeps its URL, so `check:assets` prints the source size to make
  such a swap visible; delete the cached copy to re-encode from it.
- `prepare:images`, `check:assets`, and `assets:refresh` need network access.
  `npm run build` and `npm test` do not.
- `assets:refresh` follows each repository's default branch only. To pin a
  commit from another branch, edit the SHA by hand and run `check:assets`.
