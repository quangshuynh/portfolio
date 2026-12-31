# AGENTS.md

A personal portfolio (React 19 + Vite, plain CSS) on GitHub Pages and Vercel. Read the human-facing [maintenance guide](docs/PROJECT_MAINTENANCE.md) before changing projects or project assets.

## Map

Important files: [file map](docs/PROJECT_MAINTENANCE.md#file-map). Add new ones there, not here.

- `src/data/projects.mjs`, `githubAssets.mjs`: homepage projects, [image pins](docs/project-assets.md)
- `src/data/photography.catalog.json`: [photographs](docs/photography-catalog.md)
- `cms/`: [photography CMS](docs/photography-cms.md)
- `src/editor/`: [QuangEdit photo editor](docs/photography-editor.md) (long: read by section), [RAW](docs/raw-compatibility.md)
- `scripts/`: [commands](docs/PROJECT_MAINTENANCE.md#quick-reference)

## Projects

- Edit projects only in `projects.mjs`: plain data, no asset imports. Array order is display order, curated by hand, featured first, never sorted or derived from GitHub.
- Change the lineup only with the user's explicit approval. Rank by verified evidence, describe only implemented capabilities, state maturity honestly (Ordixa: fictional demo data, never its old name "Business Data Automation"). Keep "DashPilot" until its repository ships the Worklane rebrand.
- Featured `facts` must be verifiable from the repository (tests, releases, CI, deployment). More entries need a `category`.
- Private projects (`private: true`) never link or name a private repository URL; their images are local, never remote.
- Never delete, archive or modify the project repositories.
- Screenshots need real `width`/`height`, specific `alt`, a `caption` and, in featured galleries, a short unique `label`.

## Project assets

- Public project images use `githubAsset(key, path)`: commit-pinned jsDelivr URLs, never `@main`, tags, `raw.githubusercontent.com` or hand-typed URLs. Never purge jsDelivr. Videos come from `src/assets/video`, never hot-linked.
- Move pins only with `npm run assets:refresh` (`-- --dry-run` first). Its `-- --project <key> --update-dimensions` also writes a capture's new size; a new aspect ratio needs `--allow-aspect-change` too, and a visual check of the card. Hand-edit a SHA only for a non-default branch, then verify with `--update-dimensions --dry-run` and `check:assets`.
- `GITHUB_TOKEN` is optional; never print it, commit it or put it in a URL.

## Tests

- Before every commit run `npm test` and `npm run build` (offline). `npm run check:assets` needs network; CI runs it too.
- The curated-order test in `projects.test.js` lists projects by name; change it only for an approved lineup change.
- Component tests use fixtures (`projectMedia.test.jsx`), not real project data, where possible. Mock all network access (`asset-refresh.test.mjs`).
- Never edit sizes or expected values just to make a test pass; find the cause.

## Accessibility

- Images: meaningful `alt`, intrinsic `width`/`height`, `loading="lazy"` below the fold, a labelled placeholder on failure.
- Controls: native buttons and links, visible focus, `aria-pressed`/`aria-expanded`, keyboard support. The image viewer is a modal dialog that returns focus on close. Respect reduced motion.
- Check 375px and desktop, light and dark. Tests pin the breakpoints (760px, 620px), featured card order and gallery tab wrap.

## Scope and git

- Make focused changes. Unless asked, no redesigned layouts, restyled sections, renamed tokens, new dependencies, CMS, database or image pipeline.
- Work on a feature branch from an up-to-date `main`, never on `main`, in small, reviewable commits.
- Do not merge, open pull requests, tag, release or deploy without the owner's approval. Merging to `main` deploys.
- Keep docs in step with behaviour: the guide when a command, flag or workflow changes, the README only for setup-level changes.

## Photography

- Public photos show no identifiable people; no tracked image may hold coordinates. Captions: short, factual (no invented places, dates or EXIF).
- Edit photographs only in `photography.catalog.json`, then run `npm run check:photography`. Never change a published `id` or `slug`.
- Never rerun `prepare:photography` over existing records; use `-- --only <ids>`.
- Drafts never get a manifest entry or derivative (the build fails).
- Never write to the camera archive. Keep ratings, contact sheets, refresh plans and rejection reasons out of commits and pull requests.
- Keep the 14 orphaned derivatives until the owner approves removing them.
- The CMS is local-only (loopback, sign-in link, session cookie): no hosted admin route, API or CMS code in the public build. Never commit, build from or serve its workspace (drafts, private originals; outside the repository). Never run a live publication or open pull requests from it without the owner's approval; tests mock GitHub.
- New RAW formats and camera calibrations need genuine camera files (see the file map).

## Docs and handoff

- Spend tokens on working, maintainable code, debugging, tests and verification, not narration. Never cut functionality, quality, security, correctness, accessibility or test coverage to save them.
- Docs: concise, practical, proportional. Prefer existing files to new ones, links to repetition, short tables and bullets to prose. No long reports or diaries; no files that only summarize the handoff. Record key architecture decisions, security considerations and non-obvious behavior, not straightforward code. README updates: brief, on installation, usage, configuration and essential limitations.
- Code: clear names; no excessive comments, unnecessary abstractions, dependencies or speculative architecture.
- Report only significant milestones, blockers or decisions; do not repeat summaries. Print large files, full logs or long test output only to debug; prefer targeted searches, diffs and test runs to rereading whole files.
- Final handoff (300–500 words, preferably fewer): what changed (3–6 bullets); branch and commits; test and build results; limitations or blockers; recommended next interval.
