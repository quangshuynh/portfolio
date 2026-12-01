# More projects: Transcriber and MediaGrab

Two projects join More projects, following
[PROJECT_MAINTENANCE.md](PROJECT_MAINTENANCE.md#adding-a-project).

- **Transcriber** leads the list: it has a live app
  (https://quangshuynh.github.io/transcriber/), real-model browser tests in
  CI, and measured benchmarks. Its detail states that Safari and mobile
  browsers have not been tested yet; its only mobile test checks layout, not
  transcription.
- **MediaGrab** follows PuzzlePress as a browser-extension example. It has no
  tagged release and is not in an extension store, so it links its repository
  only and says it is built from source and loaded unpacked.
- **ScribeKit** stays second, as the native macOS example. The featured
  hierarchy is unchanged.

Both pins were at each repository's latest commit (`npm run assets:refresh
-- --dry-run`), every screenshot loads (`npm run check:assets`), and the
screenshots show only synthesized recordings (Transcriber) and local test
fixtures (MediaGrab).

## Captures

Production build, reduced motion, Chromium. Desktop at 1440 px; phone at
390 px (Pixel-style emulation, 2× scale).

| Desktop | Phone |
| --- | --- |
| ![Transcriber card at 1440 px](more-projects-transcriber-mediagrab/desktop-transcriber.webp) | ![Transcriber card at 390 px](more-projects-transcriber-mediagrab/mobile-transcriber.webp) |
| ![MediaGrab card at 1440 px](more-projects-transcriber-mediagrab/desktop-mediagrab.webp) | ![MediaGrab card at 390 px](more-projects-transcriber-mediagrab/mobile-mediagrab.webp) |
