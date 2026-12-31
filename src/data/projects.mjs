// Single source of truth for every project on the homepage.
//
// - `featured: true` projects render as case files in "Featured projects", in
//   array order; the rest render in "More projects", also in array order. Keep
//   featured entries first. Order is curated by hand: move an entry to reorder,
//   flip `featured` to promote or demote, and set `hidden: true` to take a
//   project off the page while keeping its entry (it still ships in the bundle,
//   so delete entries that must not be public). See docs/PROJECT_MAINTENANCE.md.
// - Screenshots of public projects are commit-pinned jsDelivr URLs built by
//   githubAsset(); see docs/project-assets.md.
// - A `video` is served by this site itself: `npm run prepare:videos` encodes
//   the release attachment recorded as `video.source` into
//   src/assets/video/<video.file>.mp4, which the build ships same-origin under a
//   hashed URL. Its poster is a commit-pinned repository image, served as the
//   `<video.file>-poster` WebP derivative that `npm run prepare:images` writes.
// - Logos are tiny on the page, so they are served as display-sized WebP
//   derivatives (`logo.file` in src/assets/optimized). `logo.source` records the
//   pinned GitHub original that `npm run prepare:images` derives them from.
// - Private repositories (585dashcam585, 585photo585, devpulse, autos-explained)
//   have no public raw URLs, so their images stay local: `{ local: '<optimized file name>' }`.
//   Mark them `private: true`; a private card may have no links at all.
// - Captures the portfolio took itself (QuangEdit, which lives in this
//   repository; a live-site capture of Homemade; the Hymical Forms architecture
//   diagram) are local derivatives too.
//
// This file is plain data with no asset imports so Node scripts can read it.
import { githubAsset } from './githubAssets.mjs';

// Filter groups for More projects, in chip order. Featured cards ignore them.
export const PROJECT_CATEGORIES = ['Native Applications', 'Developer Tools & Automation', 'Web & Product Engineering', 'Games & Creative Engineering', 'Backend & Infrastructure'];

/** @typedef {{ src?: string, local?: string, width: number, height: number, alt: string, caption: string, label?: string }} ProjectImage */
/** @typedef {{ file: string, source?: string, width?: number, height?: number, alt: string, className?: string, trim?: boolean }} ProjectLogo */
/** @typedef {{ file: string, source: string, page: string, poster: string, width: number, height: number, duration: number, title: string, caption: string }} ProjectVideo */
/**
 * @typedef {object} Project
 * @property {string} slug lowercase id; `#project-<slug>` anchor and the usual githubAssets.mjs key
 * @property {string} name display name
 * @property {boolean} [featured] case file in "Featured projects" (needs label, takeaway, highlights)
 * @property {boolean} [hidden] keep the entry but render it nowhere
 * @property {string} [label] featured: type line
 * @property {string} [takeaway] featured: one-sentence engineering takeaway
 * @property {string[]} [highlights] featured: two or more details behind the disclosure
 * @property {string[]} [facts] featured: two to four short, verifiable facts shown on the card
 * @property {string} [category] more: one of PROJECT_CATEGORIES (drives the filter chips)
 * @property {boolean} [private] private repository: no github link, local images only, links optional
 * @property {string} [tagline] more: optional positioning line
 * @property {string} [detail] more: supporting paragraph
 * @property {string} summary what it is and does (both sections)
 * @property {string[]} technologies tags, in display order
 * @property {{ github?: string, live?: string, liveLabel?: string, documentation?: string, release?: string }} links
 * @property {ProjectLogo} [logo]
 * @property {ProjectVideo} [video] featured: first gallery tab, loaded only on play
 * @property {ProjectImage[]} [screenshots]
 * @property {boolean} [tallScreenshots] featured: cap portrait captures at 420px
 */


/** @type {Project[]} */
export const projects = [
  {
    slug: 'quangedit',
    name: 'QuangEdit',
    featured: true,
    label: 'Browser photo editor · RAW, layers & on-device ML',
    takeaway: 'Desktop-class photo editing with no upload: RAW decoding, compositing, and ML selections all run in the visitor’s browser.',
    summary: 'Local-first photo editor built into this site. It opens JPEG, PNG, WebP, and camera RAW files, edits them non-destructively with layers, masks, and intelligent selections, converts RAW files to JPEG in batches, and exports full-resolution results, without an account or a server.',
    facts: ['12 camera RAW formats', 'ML selections run on device', 'No account, no upload'],
    highlights: [
      'Decodes 12 camera RAW formats with LibRaw compiled to WebAssembly in worker threads, using measured per-camera color calibration and a corrective auto-exposure suggestion',
      'RAW to JPG converts one file or a batch from the sensor data, never the embedded camera preview, at full resolution by default, with per-file progress, retry, and ZIP or separate downloads; each JPEG keeps the camera, lens, exposure, and capture-time EXIF, without GPS',
      'A non-destructive pipeline with a WebGL preview mirrored by the CPU export renderer: tone curves, HSL, LUT looks, detail, geometry, text, and image, text, and adjustment layers with W3C blend modes, groups, and clipping',
      'Select Sky, Subject, and Object run on device with ONNX Runtime Web; models are self-hosted and checked by SHA-256, and only a coverage grid of each selection is saved, never photo pixels',
      'Three-exposure HDR merge with registration and ghost masks, edge refinement up to 6,144 px in a worker, batch export to ZIP, and portable edit recipes',
      'A versioned edit document (now v20) with tested migrations, mobile workspace layouts, and browser checks for RAW, HDR, layers, masks, selections, memory, and sustained editing',
    ],
    technologies: ['JavaScript', 'React', 'WebGL', 'WebAssembly', 'Web Workers', 'ONNX Runtime Web', 'LibRaw', 'Vitest', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/portfolio', live: 'https://quanghuynh.com/photography/editor', liveLabel: 'Open the editor' },
    // QuangEdit lives in this repository, so its captures are local derivatives.
    screenshots: [
      {
        local: 'quangedit-raw',
        width: 1600,
        height: 1000,
        label: 'RAW',
        alt: 'QuangEdit developing a Sony RAW file of red, purple, and blue building fronts, with a library of five photographs on the left and the camera profile, white balance, and Light sliders on the right',
        caption: 'A Sony RAW file developed in the browser',
      },
      {
        local: 'quangedit-subject',
        width: 1600,
        height: 1000,
        label: 'Select Subject',
        alt: 'QuangEdit highlighting an on-device Select Subject mask in red over a Radio Flyer go-kart, with the new local adjustment listed in the Masks panel',
        caption: 'On-device subject selection as a local adjustment',
      },
      {
        local: 'quangedit-mobile',
        width: 780,
        height: 1688,
        label: 'Mobile',
        alt: 'QuangEdit mobile workspace with a photograph of a car wheel above a tool picker for Light, Color, Detail, Crop, Masks, Layers, and more, and Photos, Adjust, and Export navigation',
        caption: 'QuangEdit on a phone',
      },
    ],
  },
  {
    slug: '585dashcam585',
    name: '585Dashcam585',
    featured: true,
    private: true,
    label: 'Production commerce platform',
    takeaway: 'Production checkout and order processing with reliable payment finalization.',
    summary: 'Built and deployed a full-stack commerce platform for a family-owned Rochester dashcam and installation business, replacing its hosted website with a custom production application.',
    // Live Stripe mode is set in the deployment's secrets, not the repository (owner-confirmed, 2026-11-30).
    facts: ['In production', 'Live Stripe payments', 'Built for a local business'],
    highlights: [
      'Runs guest and authenticated checkout through live Stripe Checkout with server-authoritative pricing, signed webhooks, and idempotent PostgreSQL order finalization',
      'Provides customer accounts, wishlists, order history, and a browser-saved cart, with a protected admin CRM for customers, fulfillment, catalog data, and analytics',
      'Sends transactional email through Resend with database-backed delivery state, retry handling, stale-claim recovery, and duplicate-delivery protection',
      'Deployed with Cloudflare Workers and Static Assets, Supabase authentication and RLS, least-privilege credentials, and privacy-conscious Cloudflare analytics',
    ],
    technologies: ['React', 'Vite', 'JavaScript', 'Cloudflare Workers', 'Supabase', 'PostgreSQL', 'Stripe', 'Resend', 'Vitest'],
    links: { live: 'https://www.585dashcam585.com' },
    // Private repository: the storefront capture is kept locally.
    screenshots: [
      {
        local: '585dashcam585-storefront',
        width: 1487,
        height: 1214,
        alt: '585Dashcam585 storefront showing dashcam products and local installation options',
        caption: '585Dashcam585 storefront',
      },
    ],
  },
  {
    slug: 'dashpilot',
    name: 'DashPilot',
    featured: true,
    label: 'Native iOS · Gig-work tracking & earnings',
    takeaway: 'A truthful, local-first record of gig work: every figure says how many shifts are behind it, and a missing amount is never counted as zero.',
    summary: 'Local-first iOS app for delivery drivers that records shifts, stacked deliveries, routes, earnings, mileage, and expenses on device, and reports only what that recorded history supports.',
    facts: ['2,700+ Swift tests', 'UI journeys run in macOS CI', 'No account, no backend'],
    highlights: [
      'Models stacked delivery lifecycles, pickup waits, Park & Resume, and corrections to shift and delivery times, including a running shift’s start, while preserving the recorded facts',
      'Work Patterns compares completed shifts by weekday and time of day; every rate states its coverage, and a best day is named only when enough shifts support it',
      'Money summarizes a week, month, or custom range with rates, working time, mileage, and a previous-period comparison; period boundaries are calendar days, so they hold across time zones and clock changes',
      'Nine App Shortcuts and the shift’s Live Activity call the same lifecycle services as the app; Core Location with When In Use authorization only, and no DoorDash or other platform integration',
      'Versioned SwiftData schemas with tested migrations; unsaved drafts live outside the database, so no figure or export can read them; JSON and CSV export for a shift, a period, or all history',
      'Domain tests run in CI on every change and simulator UI journeys on every pull request; built from source, not yet on the App Store or verified on a physical iPhone',
    ],
    technologies: ['Swift', 'SwiftUI', 'SwiftData', 'Swift Charts', 'Core Location', 'ActivityKit', 'App Intents', 'Swift Testing'],
    links: { github: 'https://github.com/quangshuynh/dashpilot', documentation: 'https://quangshuynh.github.io/dashpilot/' },
    logo: {
      file: 'dashpilot-logo',
      source: githubAsset('dashpilot', 'docs/images/dashpilot-logo.png'),
      width: 780,
      height: 771,
      alt: 'DashPilot app logo',
    },
    tallScreenshots: true,
    screenshots: [
      {
        src: githubAsset('dashpilot', 'docs/images/screenshots/work-patterns.png'),
        width: 1206,
        height: 2622,
        label: 'Patterns',
        alt: 'DashPilot Work Patterns screen for a month of completed shifts: a finding that Friday recorded the highest gross earnings per working hour, based on two of three shifts, above a bar chart by day of the week',
        caption: 'Work Patterns, with the evidence behind each finding',
      },
      {
        src: githubAsset('dashpilot', 'docs/images/screenshots/work-workspace.png'),
        width: 1206,
        height: 2622,
        label: 'Work',
        alt: 'DashPilot Work workspace during a running shift with worked time, two deliveries in progress, a Park Vehicle button, and the next delivery step',
        caption: 'A running shift with stacked deliveries',
      },
      {
        src: githubAsset('dashpilot', 'docs/images/screenshots/money-workspace.png'),
        width: 1206,
        height: 2622,
        label: 'Money',
        alt: 'DashPilot Money workspace for the selected week with recorded gross earnings and their coverage, recorded expenses, net after recorded expenses, gross per working hour, and working time',
        caption: 'Money workspace',
      },
      {
        src: githubAsset('dashpilot', 'docs/images/screenshots/insights-earnings.png'),
        width: 1206,
        height: 2622,
        label: 'Insights',
        alt: 'DashPilot Insights bar chart of recorded gross earnings across eight weeks, with a note explaining partial coverage',
        caption: 'Eight weeks of recorded earnings',
      },
    ],
  },
  {
    slug: 'transcriber',
    name: 'Transcriber',
    featured: true,
    label: 'Browser AI · Private speech to text',
    takeaway: 'Speech recognition without a server: memory stays flat however long the recording is, and nothing is uploaded.',
    summary: 'Web app that transcribes video and audio with OpenAI’s Whisper running entirely in the browser. It works through a queue of files or links, then lets you correct each transcript against the recording and export Markdown, subtitles, plain text, or JSON.',
    facts: ['Runs live in the browser', '940+ unit tests', 'Real Whisper model tested in CI'],
    highlights: [
      'Decodes audio with WebCodecs in a per-job worker and runs Whisper through Transformers.js and ONNX Runtime Web on WebGPU, falling back to WebAssembly',
      'Streams each recording through a fixed 9.6 MB buffer in 30-second windows that end at pauses, so a four-hour file needs no more memory than a short clip',
      'Explicit job and queue state machines save checkpoints, so an interrupted queue resumes after a reload; a failed link explains why and can be retried or replaced',
      'Benchmarked on an hour of synthesized speech with a known script: 4.9× real time on one desktop GPU at a 1.0% word error rate',
      'An optional local companion in Python, paired by code and listening only on 127.0.0.1, imports Internet Archive and Wikimedia Commons recordings that a browser cannot fetch itself',
      'Tested in CI with a real Whisper model in Chromium; Safari, Edge, and mobile browsers are not yet tested. Deployed from main, with no tagged release yet',
    ],
    technologies: ['TypeScript', 'React', 'Transformers.js', 'WebGPU', 'WebCodecs', 'Web Workers', 'IndexedDB', 'Python', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/transcriber', live: 'https://quangshuynh.github.io/transcriber/', liveLabel: 'Open the app' },
    logo: {
      file: 'transcriber-logo',
      source: githubAsset('transcriber', 'public/favicon.svg'),
      width: 780,
      height: 780,
      alt: 'Transcriber app logo',
    },
    screenshots: [
      {
        src: githubAsset('transcriber', 'docs/screenshots/queue-light.png'),
        width: 1008,
        height: 814,
        label: 'Queue',
        alt: 'Transcriber queue of three recordings: one completed with a Download Markdown button, one transcribing at 24% with its time left, and one waiting, below overall progress and pause, stop after current file, and cancel controls',
        caption: 'Batch queue with per-file and overall progress',
      },
      {
        src: githubAsset('transcriber', 'docs/screenshots/transcript-dark.png'),
        width: 1280,
        height: 1510,
        label: 'Transcript',
        alt: 'Transcriber after a ten-minute recording finished at 4.8 times real time with Whisper Small on the GPU and a 9.6 MB audio buffer, with the media player, find and replace, and timestamped transcript segments',
        caption: 'Finished transcript in the editor',
      },
      {
        src: githubAsset('transcriber', 'docs/screenshots/export-dark.png'),
        width: 1009,
        height: 813,
        label: 'Export',
        alt: 'Transcriber export options for a Markdown file in the timestamped layout, with a preview of the title, source details, and transcript',
        caption: 'Markdown export preview',
      },
    ],
  },
  {
    slug: 'hymical-forms',
    name: 'Hymical Forms',
    featured: true,
    label: 'Backend · Form ingestion & reliable webhook delivery',
    takeaway: 'A 202 means delivery is already promised: each submission and its delivery job commit in one PostgreSQL transaction.',
    summary: 'Self-hostable, open-source form backend: point a plain HTML form at it, and every submission is validated, stored, and delivered to the developer’s webhook with an HMAC signature, bounded retries, and an attempt history.',
    facts: ['PostgreSQL is the queue', 'Concurrency tests on real Postgres', 'Released v0.2.1'],
    highlights: [
      'Transactional outbox in PostgreSQL: the API stores the submission and its delivery job together and never makes an outbound request, so a crash cannot lose acknowledged work; PostgreSQL is the queue, with no broker or Redis',
      'Separate delivery worker that claims jobs with FOR UPDATE SKIP LOCKED leases, exponential backoff, and crash recovery; claim-token fencing stops a stale worker from overwriting a delivery another worker has reclaimed (delivery stays at-least-once, as documented)',
      'Idempotency-Key retries, HMAC-SHA256 signatures over the raw body, distributed per-source and per-endpoint rate limiting, and management API keys created by an operator CLI and stored only as digests',
      'Security hardening on main since v0.2.1 closed X-Forwarded-For and IPv6 /64 rate-limit bypasses and a worker poison-batch loop; operator tools cover replay, attempt history, JSON and CSV export, and safe retention cleanup',
      'Includes a non-root Dockerfile and an example Compose stack for the API, the worker, and one-shot migrations',
      'Tested against real PostgreSQL, including concurrency and stale-worker races, with Alembic migrations, a startup revision check, and model drift tests',
    ],
    technologies: ['Python', 'FastAPI', 'PostgreSQL', 'SQLAlchemy', 'Alembic', 'Docker', 'pytest'],
    links: { github: 'https://github.com/hymical/forms', documentation: 'https://hymical.github.io/forms/', release: 'https://github.com/hymical/forms/releases/tag/v0.2.1' },
    logo: {
      file: 'hymical-forms-logo',
      // The largest transparent mark in the repository is 214x190.
      source: githubAsset('hymical-forms', 'docs/images/logo_symbol_transparent.png'),
      width: 214,
      height: 190,
      alt: 'Hymical Forms project logo',
    },
    // A backend has no screens; this diagram is drawn from the source
    // (src/hymical_forms) and kept locally.
    screenshots: [
      {
        local: 'hymical-forms-architecture',
        width: 3200,
        height: 1800,
        label: 'Architecture',
        alt: 'Diagram: an HTML form posts to the FastAPI API, which writes the submission and its delivery job in one PostgreSQL transaction; a separate worker claims jobs with SKIP LOCKED leases and sends signed webhooks with retries',
        caption: 'Hymical Forms architecture (drawn from the source)',
      },
    ],
  },
  {
    slug: 'ordixa',
    name: 'Ordixa',
    featured: true,
    label: 'Python toolkit · Data cleaning, reconciliation & comparison',
    takeaway: 'Deterministic, auditable results: every held-back row has a reason, and every run can be re-verified.',
    summary: 'Python toolkit that cleans inconsistent CSV and Excel exports, reconciles orders against payments, and compares two versions of a dataset, driven by versioned TOML profiles and run from the command line or a local browser workspace. Released as v2.0.0, with the workspace merged since, and exercised so far on fictional demo data.',
    facts: ['Released v2.0.0', '640+ passing tests', 'Re-verifiable, checksummed runs'],
    highlights: [
      'Three workflows on one engine: reconcile orders and payments into paid, partial, unpaid, and overpaid ledgers; clean one inconsistent table into typed, standardized output; compare two exports by explicit business key into a change report',
      'Profile-driven automation: versioned TOML profiles map each business’s headers, IDs, dates, and refund signs once, and a read-only check-profile preflight shows the mapping without printing cell values',
      'Parses money with exact Decimal arithmetic, keeps identifiers as exact text, and holds back duplicate, conflicting, unparseable, or malformed rows with a stated reason instead of guessing',
      'Writes atomic run directories with checksummed manifests; verify re-checks a finished run, and the same inputs reproduce the same result fingerprints',
      'A local browser workspace, merged after v2.0.0, previews files, maps columns, and runs the read-only preflight before handing the run to the unchanged CLI; it listens only on 127.0.0.1 and re-checks each download against the run manifest',
      'Blocks card, bank, government-ID, and credential-looking columns and protects workbook output against formula injection; CI runs release checks, a clean-install validation, and both end-to-end demos',
    ],
    technologies: ['Python', 'pandas', 'openpyxl', 'FastAPI', 'TOML', 'CSV & Excel', 'pytest', 'GitHub Actions'],
    links: { github: 'https://github.com/quangshuynh/ordixa', release: 'https://github.com/quangshuynh/ordixa/releases/tag/v2.0.0' },
    // Encoded from the v2.0.0 release attachment and served from this site:
    // the release URL redirects to short-lived storage that answers
    // application/octet-stream, which phones cannot be relied on to play.
    video: {
      file: 'ordixa-launch',
      source: 'https://github.com/quangshuynh/ordixa/releases/download/v2.0.0/launch.mp4',
      page: 'https://github.com/quangshuynh/ordixa/releases/tag/v2.0.0',
      poster: githubAsset('ordixa', 'docs/media/thumbnail.jpg'),
      width: 1920,
      height: 1080,
      duration: 23,
      title: 'Ordixa v2.0.0 launch video',
      caption: 'v2.0.0 launch video: messy spreadsheet exports turned into validated results (fictional demo data)',
    },
    logo: {
      file: 'ordixa-logo',
      source: githubAsset('ordixa', 'docs/images/ordixa-logo2.png'),
      trim: true,
      width: 709,
      height: 780,
      alt: 'Ordixa logo',
    },
    screenshots: [
      {
        src: githubAsset('ordixa', 'docs/images/workbook-summary.png'),
        width: 1601,
        height: 1929,
        label: 'Summary',
        alt: 'Ordixa workbook Summary sheet with financial totals, exception counts, a reading guide, data quality counts, and input checksums',
        caption: 'Reconciliation summary (fictional demo data)',
      },
      {
        src: githubAsset('ordixa', 'docs/images/workbook-exceptions.png'),
        width: 1601,
        height: 501,
        label: 'Exceptions',
        alt: 'Ordixa Exceptions sheet listing unpaid, partially paid, and overpaid orders, each with a note on what to check',
        caption: 'Exceptions sheet (fictional demo data)',
      },
      {
        src: githubAsset('ordixa', 'docs/images/workbook-change-summary.png'),
        width: 817,
        height: 1057,
        label: 'Compare',
        alt: 'Ordixa change report Summary showing an Incomplete comparison result with its findings, then added, removed, modified, unchanged, ambiguous, and invalid record counts',
        caption: 'Comparison change report (fictional demo data)',
      },
      {
        src: githubAsset('ordixa', 'docs/images/cli-demo-run.png'),
        width: 1600,
        height: 2330,
        label: 'CLI',
        alt: 'Terminal output of the seven-step Ordixa demo, from source exports to nine passing manifest verification checks',
        caption: 'Guided demo run ending in manifest verification',
      },
      {
        src: githubAsset('ordixa', 'docs/images/workspace-results-reconcile.png'),
        width: 1366,
        height: 900,
        label: 'Workspace',
        alt: 'Ordixa local workspace results for a fictional reconciliation: 15 orders checked, 9 paid in full, 3 part-paid, 2 unpaid, and 1 overpaid, all 9 file checks verified, exact money totals, and held-back rows grouped by reason',
        caption: 'Local workspace results, merged after v2.0.0 (fictional demo data)',
      },
    ],
  },
  {
    slug: 'autos-explained',
    name: 'Autos Explained',
    private: true,
    category: 'Games & Creative Engineering',
    tagline: 'Blender, Three.js & Python · Video production studio',
    summary: 'The studio behind the @AutosExplained YouTube channel: one repository that takes a car video from researched script and recorded narration to animation, synthesized sound, and an editable CapCut project.',
    detail: 'Cuts, captions, and marks land on word times measured in the recorded voice, and the tools write the CapCut project themselves, with clips, keyframes, text, and sound kept as separate, editable pieces. Mechanisms are computed instead of drawn: one crank angle places every rod and piston, and in the New Year film a single event list plays 2,027 car horns and switches their headlights. Most new work is Blender; a TypeScript engine on Remotion and Three.js renders exact mechanisms as pure functions of the frame number. A check stops any scheduled or published video from being rendered again. Private repository; the films are public on YouTube.',
    technologies: ['Python', 'Blender', 'TypeScript', 'Three.js', 'Remotion', 'FFmpeg', 'React', 'Vitest'],
    links: { live: 'https://www.youtube.com/@AutosExplained', liveLabel: 'YouTube channel' },
    // Private repository: frames from its public films and a capture of its local studio are kept locally.
    screenshots: [
      {
        local: 'autos-explained-toy-works',
        width: 960,
        height: 540,
        alt: 'Rendered toy factory from an Autos Explained film: a white and a blue model car on a conveyor belt between a mold press and a paint station',
        caption: 'Frame from “My Subaru Cost $3,000. This One Sold for $560,000.”',
      },
      {
        local: 'autos-explained-new-year',
        width: 960,
        height: 540,
        alt: 'Rendered night scene from an Autos Explained film: 2,027 cars on a waterfront lot spell 2027 with their headlights, below a lit skyline, fireworks, and their reflections in the water',
        caption: 'Frame from “I Made 2,027 Cars Play Auld Lang Syne”',
      },
      {
        local: 'autos-explained-engine-sound',
        width: 1440,
        height: 900,
        alt: 'Autos Explained engine sound tool setting up a cross-plane and a flat-plane V8 side by side for the same rev sweep, with a library of original opening sounds below',
        caption: 'Synthesized engine sound, compared side by side in the local studio',
      },
    ],
  },
  {
    slug: 'feedlens',
    name: 'FeedLens',
    category: 'Web & Product Engineering',
    tagline: 'React · Thumbnails and titles, previewed in context',
    summary: 'Browser workspace for video creators that puts a thumbnail and title into a simulated YouTube feed, among the videos they would compete with, and compares variations side by side before anything is published.',
    detail: 'Home, search, suggested, channel, and subscription layouts at desktop and phone sizes, in light and dark, built from measured spacing and filled with original fictional videos or the user’s own images. A blind test, grayscale, blur, and color-vision lenses, a contrast measurement, and a check of where each title is cut off show how a design holds up. Projects and images stay in the browser, with undo, export, and no account. 510+ unit tests, with Playwright in Chromium, Firefox, and WebKit. It simulates a feed; it does not predict clicks.',
    technologies: ['TypeScript', 'React', 'Zustand', 'Radix UI', 'IndexedDB', 'Vitest', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/feedlens', live: 'https://quangshuynh.github.io/feedlens/', liveLabel: 'Live app' },
    logo: {
      file: 'feedlens-logo',
      source: githubAsset('feedlens', 'public/apple-touch-icon.png'),
      alt: 'FeedLens app logo',
    },
    // Every channel and video in these captures is fictional.
    screenshots: [
      {
        src: githubAsset('feedlens', 'docs/screenshots/workspace-dark.webp'),
        width: 2160,
        height: 1350,
        alt: 'FeedLens workspace with a camera-lens thumbnail second in a simulated home feed of thirteen fictional videos, its title fitting on every page type, and three thumbnail variations below',
        caption: 'A thumbnail among its competition (fictional videos)',
      },
      {
        src: githubAsset('feedlens', 'docs/screenshots/compare-feed.webp'),
        width: 2160,
        height: 1350,
        alt: 'FeedLens comparing three variations of one video, A, B, and C, each in the same simulated feed with its thumbnail and title outlined',
        caption: 'Three variations compared in the same feed',
      },
      {
        src: githubAsset('feedlens', 'docs/screenshots/lens.webp'),
        width: 2160,
        height: 1350,
        alt: 'FeedLens two-tone lens reducing the simulated feed to black and white shapes, with a menu of grayscale, five-tone, and color-vision lenses and a blur control',
        caption: 'A two-tone lens shows which shapes survive',
      },
    ],
  },
  {
    slug: 'chessed',
    name: 'Chessed',
    category: 'Web & Product Engineering',
    tagline: 'Next.js · In-browser Stockfish review and practice',
    summary: 'Chess game reviewer that analyzes recent Chess.com games, pasted PGN, or PGN files with Stockfish running in the browser, explains each move, and turns the mistakes into positions to practice.',
    detail: 'Cancellable Stockfish analysis in a Web Worker with targeted MultiPV checks, mover-relative evaluation, a documented accuracy score for each player, and deterministic move explanations. Reviews are saved to a searchable library on the device and reopen without running the engine again. Practice replays each mistake, judges the new move against the engine’s choice, and compares the lines. 1,120+ tests, including curated positions. Not affiliated with Chess.com.',
    technologies: ['Next.js', 'TypeScript', 'Stockfish', 'Web Workers', 'IndexedDB', 'Vitest', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/chessed', live: 'https://chessed.vercel.app/' },
    logo: {
      file: 'chessed-logo',
      source: githubAsset('chessed', 'docs/images/chessed-logo.png'),
      alt: 'Chessed project logo',
    },
    screenshots: [
      {
        src: githubAsset('chessed', 'docs/images/review-desktop.png'),
        width: 1440,
        height: 900,
        alt: 'Chessed reviewing Anderssen against Dufresne, 1852: the board with an arrow for the best move, accuracy for each player, an evaluation graph with key moments, a blunder explained as allowing a forced mate, and the classified move list',
        caption: 'Game review',
      },
      {
        src: githubAsset('chessed', 'docs/images/practice-desktop.png'),
        width: 1440,
        height: 900,
        alt: 'Chessed practice on one player’s mistakes: castling is rated just as good as the engine’s first choice, with the lines for the new move, the engine’s choice, and the game compared',
        caption: 'Practicing a mistake from the review',
      },
      {
        src: githubAsset('chessed', 'docs/images/library-desktop.png'),
        width: 1440,
        height: 900,
        alt: 'Chessed library of seven saved historic games with filters, accuracy for both players, evaluation strips that mark mistakes, and links to practice them',
        caption: 'Library of saved reviews',
      },
    ],
  },
  {
    slug: 'flipper',
    name: 'Flipper',
    category: 'Web & Product Engineering',
    tagline: 'Python web app · Resale costs, pricing & profit',
    summary: 'Local-first app for people who resell PC parts and electronics. It follows an item from possible purchase to final sale and shows what each price would really leave after tax, fees, shipping, and refunds.',
    detail: 'Money is exact Decimal arithmetic, and a cost that has not been entered is unknown, never zero: a sale stays provisional until every cost is known. Values come only from sold prices the user enters or imports, shown with their range, age, and confidence. It prices an item from break-even to a target profit, drafts listing text for five marketplaces, tracks offers and returns, and can reconcile sales through eBay’s read-only APIs. 5,700+ tests, verified backup and restore, and a demo with invented records. Runs locally; the purchase-to-profit workflow was merged after the latest release, v0.2.1.',
    technologies: ['Python', 'FastAPI', 'SQLite', 'Jinja', 'eBay APIs', 'pytest'],
    links: { github: 'https://github.com/quangshuynh/flipper', live: 'https://quangshuynh.github.io/flipper/', liveLabel: 'Documentation' },
    logo: {
      file: 'flipper-logo',
      source: githubAsset('flipper', 'docs/images/flipper-logo2.png'),
      alt: 'Flipper project logo',
    },
    // Captured by the repository from its demo; the records are invented.
    screenshots: [
      {
        src: githubAsset('flipper', 'docs/images/flipper-research.png'),
        width: 2880,
        height: 1800,
        alt: 'Flipper possible purchase of an open-box drive: similar ones sold for a median of 365 dollars at medium confidence, the most worth paying is 261.56, and at the asking price it would lose 16.11',
        caption: 'Deciding whether a purchase is worth it (example records)',
      },
      {
        src: githubAsset('flipper', 'docs/images/flipper-pricing.png'),
        width: 2880,
        height: 1800,
        alt: 'Flipper pricing table for a processor listing what the seller would receive, the profit, and the return at each price, from a current offer and break-even to the asking price',
        caption: 'What each price would leave (example records)',
      },
      {
        src: githubAsset('flipper', 'docs/images/flipper-dashboard.png'),
        width: 2880,
        height: 1800,
        alt: 'Flipper dashboard listing what needs doing, such as an offer waiting for an answer and sales with unknown costs, above what the stock cost and is worth',
        caption: 'Dashboard of open tasks (example records)',
      },
      {
        src: githubAsset('flipper', 'docs/images/flipper-sale.png'),
        width: 2880,
        height: 1800,
        alt: 'Flipper sale marked provisional: marketplace fees, refunds, and other costs are unknown, so the profit reads at most 60.68 dollars',
        caption: 'A sale that stays provisional until its costs are known (example records)',
      },
    ],
  },
  {
    slug: 'mediagrab',
    name: 'MediaGrab',
    category: 'Web & Product Engineering',
    tagline: 'Browser extension · Manifest V3 media detection & downloads',
    summary: 'Privacy-first Manifest V3 extension for Chrome, Edge, and Brave that finds the video, audio, images, subtitles, and unencrypted HLS and DASH streams on a page and downloads the ones the user picks through the browser’s own download manager.',
    detail: 'Detects media from the page, its later changes, and read-only response headers, classifies it deterministically, and lists each video once with its formats and qualities. HLS and DASH segments are assembled on disk (OPFS) in an offscreen document instead of in memory, and MPEG-TS or fragmented MP4 streams are saved as one standard MP4 without re-encoding. Encrypted, DRM-protected, and live streams are recognized and explained, never downloaded. It installs with no website access, sends nothing anywhere, and validates every internal message with Zod. End-to-end tests load the real extension in Chromium and verify downloads byte for byte. Released as v1.1.0 with packages to load unpacked; not in an extension store.',
    technologies: ['TypeScript', 'React', 'WXT', 'Manifest V3', 'Zod', 'Tailwind CSS', 'Vitest', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/mediagrab' },
    logo: {
      file: 'mediagrab-logo',
      source: githubAsset('mediagrab', 'docs/assets/logo-256.png'),
      alt: 'MediaGrab extension logo',
    },
    // Captured by the repository from the real extension on its local test fixtures.
    screenshots: [
      {
        src: githubAsset('mediagrab', 'docs/screenshots/manager-library.png'),
        width: 1280,
        height: 900,
        alt: 'MediaGrab manager page listing media detected on a local test page, grouped into video and audio, with a preview and the format, resolution, size, and detection details of the selected MP4',
        caption: 'Detected media library (test fixtures)',
      },
      {
        src: githubAsset('mediagrab', 'docs/screenshots/popup-stream-quality.png'),
        width: 420,
        height: 580,
        alt: 'MediaGrab popup listing two HLS streams and one DASH stream, each with a quality picker and, where offered, an audio track picker, and a note that the DASH video and audio are joined into one MP4 when their formats allow it',
        caption: 'Stream quality and audio track selection',
      },
      {
        src: githubAsset('mediagrab', 'docs/screenshots/manager-downloads.png'),
        width: 1280,
        height: 900,
        alt: 'MediaGrab download queue with two downloads in progress showing speed and time left, one waiting, a download refused with a 403 error and a Retry button, and three saved files',
        caption: 'Download queue with pause, retry, and explained errors',
      },
    ],
  },
  {
    slug: 'carebridge',
    name: 'CareBridge',
    category: 'Native Applications',
    tagline: 'Flutter · Picture communication in English & Vietnamese',
    summary: 'Local-first communication app that lets nonverbal people say what they want or need by tapping large pictures, spoken aloud in English, Vietnamese, or both.',
    detail: 'Caregivers build boards and folders from 84 ready-made choices, their own photographs, and recorded familiar voices, with a few answers such as Yes, No, and Help always in reach. Keyboard and switch operation, high contrast, adjustable text, hold, and repeat timing, undo, and offline backup; CI fails a release build that asks for network access. 1,490+ tests. Early-stage and not a medical device: physical-device testing and a fluent review of the Vietnamese are still to come.',
    technologies: ['Dart', 'Flutter', 'Text-to-speech', 'flutter_test', 'GitHub Actions'],
    links: { github: 'https://github.com/quangshuynh/carebridge', live: 'https://quangshuynh.github.io/carebridge/', liveLabel: 'Documentation' },
    logo: {
      file: 'carebridge-logo',
      source: githubAsset('carebridge', 'docs/images/carebridge-logo.png'),
      alt: 'CareBridge project logo',
    },
    // Rendered by the repository's Flutter tests, not captured on a device.
    screenshots: [
      {
        src: githubAsset('carebridge', 'docs/images/screenshots/everyday-tablet.png'),
        width: 2360,
        height: 1640,
        alt: 'Rendered tablet layout of CareBridge with More selected and the phrase I want more in English and Vietnamese, above picture choices, folders such as Food and Feelings, and Yes, No, Stop, and Help',
        caption: 'Everyday board on a tablet (rendered)',
      },
      {
        src: githubAsset('carebridge', 'docs/images/screenshots/everyday-phone-vietnamese.png'),
        width: 780,
        height: 1688,
        alt: 'Rendered phone layout of CareBridge with Vietnamese first and English below on every choice, and the answer No selected',
        caption: 'Vietnamese first, phone layout (rendered)',
      },
      {
        src: githubAsset('carebridge', 'docs/images/screenshots/phone-portrait-high-contrast.png'),
        width: 780,
        height: 1688,
        alt: 'Rendered phone layout of CareBridge in high-contrast mode with six large choices and Drink selected',
        caption: 'High-contrast mode, phone layout (rendered)',
      },
    ],
  },
  {
    slug: 'puzzlepress',
    name: 'PuzzlePress',
    category: 'Developer Tools & Automation',
    tagline: 'Print publishing pipeline · Python engine & React studio',
    summary: 'Deterministic Python engine and local web studio that takes a themed word-search book from an approved plan, or a coloring book from imported line art, to verified pages, a print-ready interior and full-wrap cover PDF, preflight checks, and a package for manual KDP upload.',
    detail: 'Seeded word-search generation with independent solution verification, ReportLab interiors preflighted against print and KDP structural rules, and covers whose spine width is derived from the interior and checked for bleed, safe areas, and effective DPI. A read-only book audit turns an existing book into prioritized, evidence-backed recommendations. A strictly typed core, CLI, and FastAPI-served React studio, with CI on Ubuntu and Windows across three Python versions. In active development; this describes the software, not published titles.',
    technologies: ['Python', 'ReportLab', 'pypdf', 'FastAPI', 'React', 'TypeScript', 'pytest', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/puzzlepress' },
    logo: {
      file: 'puzzlepress-logo',
      source: githubAsset('puzzlepress', 'docs/images/puzzlepress-logo.png'),
      alt: 'PuzzlePress project logo',
    },
    screenshots: [
      {
        src: githubAsset('puzzlepress', 'docs/images/studio/cover-1440.png'),
        width: 1440,
        height: 900,
        alt: 'PuzzlePress cover editor previewing a full-wrap paperback cover built from a harbour photograph, with crop controls and a 320 DPI print-quality check',
        caption: 'PuzzlePress cover editor',
      },
      {
        src: githubAsset('puzzlepress', 'docs/images/authoring/print-1440.png'),
        width: 1440,
        height: 900,
        alt: 'PuzzlePress print proof of a coloring book interior, with page thumbnails and a list of blocking and warning preflight findings',
        caption: 'Print proof with preflight findings',
      },
      {
        src: githubAsset('puzzlepress', 'docs/images/studio/print-spread.png'),
        width: 912,
        height: 940,
        alt: 'PuzzlePress print proof showing a rendered two-page spread, a puzzle page and a solutions page, with live-area and KDP margin overlays',
        caption: 'Print proof of rendered interior pages',
      },
      {
        src: githubAsset('puzzlepress', 'docs/images/studio/desktop.png'),
        width: 1440,
        height: 1471,
        alt: 'PuzzlePress solution view of a generated word search with highlighted placements, its seed, and an independently verified badge',
        caption: 'Generated puzzle with verified solution',
      },
    ],
  },
  {
    slug: 'scribekit',
    name: 'ScribeKit',
    category: 'Native Applications',
    tagline: 'Native macOS · On-device meeting transcription',
    summary: 'Native macOS app that captures selected application audio or a chosen microphone, transcribes it on device with Apple’s speech frameworks, and durably writes timestamped Markdown.',
    detail: 'ScreenCaptureKit app-audio capture, the SpeechAnalyzer stack with no network fallback, pause and resume, crash recovery, history search, uncertainty review, export to Markdown, plain text, JSON, and subtitles, and a SHA-256 seal that shows whether a transcript changed after the meeting closed. Released as v0.2.0 (built from source); export and the seal are on main and not yet released. Tested with fault injection and long-duration captures.',
    technologies: ['Swift', 'SwiftUI', 'ScreenCaptureKit', 'Speech', 'AVFoundation', 'Swift Testing'],
    links: { github: 'https://github.com/quangshuynh/scribekit', live: 'https://quangshuynh.github.io/scribekit/', liveLabel: 'Documentation' },
    logo: {
      file: 'scribekit-logo',
      source: githubAsset('scribekit', 'docs/images/scribekit-logo2.png'),
      alt: 'ScribeKit app logo',
    },
    screenshots: [
      {
        src: githubAsset('scribekit', 'docs/images/meeting-live.png'),
        width: 2120,
        height: 1782,
        alt: 'ScribeKit capturing a meeting with pause and stop controls and a timestamped live transcript',
        caption: 'ScribeKit live transcription',
      },
      {
        src: githubAsset('scribekit', 'docs/images/history-find.png'),
        width: 2120,
        height: 1784,
        alt: 'ScribeKit history searching past meetings for a word, with matches highlighted in the list and transcript',
        caption: 'ScribeKit history search and find',
      },
      {
        src: githubAsset('scribekit', 'docs/images/history-review.png'),
        width: 2120,
        height: 1782,
        alt: 'ScribeKit meeting details listing low-confidence passages to review, with play audio and mark reviewed actions',
        caption: 'ScribeKit uncertainty review',
      },
    ],
  },
  {
    slug: 'gitprofilelens',
    name: 'GitProfileLens',
    category: 'Developer Tools & Automation',
    tagline: 'JavaScript · Explainable GitHub profile audits',
    summary: 'Web tool that turns a GitHub profile into a transparent 0–100 presentation score with ranked, actionable recommendations, without claiming to measure developer ability.',
    detail: 'Every point traces back to a check with a stated reason and fix: README quality, descriptions, discoverability, maintenance, and portfolio focus, scored deterministically from GitHub’s REST and GraphQL APIs. It also ranks which repositories to pin, detects forks, audits organizations, and offers read-only GitHub App sign-in for private audits, whose names and data never reach public output. A framework-free front end on Vercel functions; an evaluation corpus with expected outcomes keeps scoring changes deliberate. 510+ tests.',
    technologies: ['JavaScript', 'Node.js', 'GitHub REST/GraphQL APIs', 'GitHub Apps', 'Vercel', 'Playwright'],
    links: { github: 'https://github.com/quangshuynh/gitprofilelens', live: 'https://gitprofilelens.vercel.app/' },
    logo: {
      file: 'gitprofilelens-logo',
      source: githubAsset('gitprofilelens', 'docs/images/logo.png'),
      alt: 'GitProfileLens project logo',
    },
    // Captured by the repository from a fictional demo profile.
    screenshots: [
      {
        src: githubAsset('gitprofilelens', 'docs/images/screenshots/overview.png'),
        width: 1440,
        height: 900,
        alt: 'GitProfileLens overview for a fictional demo profile: a GitHub Profile Score of 80 out of 100, six category scores, and the highest-impact improvements ranked from the profile’s data',
        caption: 'Profile score and ranked improvements (demo profile)',
      },
      {
        src: githubAsset('gitprofilelens', 'docs/images/screenshots/audit.png'),
        width: 1440,
        height: 900,
        alt: 'GitProfileLens repository audit listing the lowest-scoring repository first, with its missing description, README, topics, and license, a portfolio-candidacy verdict, and a factual check with its next step',
        caption: 'Repository audit, lowest scores first (demo profile)',
      },
    ],
  },
  {
    slug: 'homemade',
    name: 'Homemade',
    category: 'Games & Creative Engineering',
    tagline: 'Browser game · Offline-first PWA',
    summary: 'Cozy baking game about combining ingredients to discover recipes, decorating a kitchen, and following story arcs, playable offline in the browser.',
    detail: 'React 19 and TypeScript with no game engine: IndexedDB saves through a small wrapper with versioned, tested migrations (save format v7), a hand-written service worker for offline play, and sound effects synthesized by a build script. 650+ tests.',
    technologies: ['React', 'TypeScript', 'Vite', 'IndexedDB', 'Service Worker', 'Vitest'],
    links: { github: 'https://github.com/quangshuynh/homemade', live: 'https://homemade-bake.vercel.app/', liveLabel: 'Play' },
    logo: {
      file: 'homemade-logo',
      source: githubAsset('homemade', 'docs/images/homemade-logo.png'),
      alt: 'Homemade game logo',
    },
    // Captured from the live game; the repository has no screenshots yet.
    screenshots: [
      {
        local: 'homemade-kitchen',
        width: 1440,
        height: 900,
        alt: 'Homemade kitchen named Sunny Kitchen with the baker level, Marmalade the cat, a mixing bowl on the counter, and Bake, Recipe Book, and Pantry tabs',
        caption: 'Homemade (live game)',
      },
    ],
  },
  {
    slug: 'devpulse',
    name: 'DevPulse',
    // Off the page since the December 2026 curation: private, with nothing a visitor can open or check. Kept so it can be restored.
    hidden: true,
    private: true,
    category: 'Developer Tools & Automation',
    tagline: 'Engineering observatory · Scheduled snapshots & dashboard',
    summary: 'Automated dashboard that records the state of a set of GitHub repositories twice a day, CI health, releases, open issues and pull requests, and turns those snapshots into daily summaries, trends, weekly and monthly history, an attention list, and suggested next actions.',
    detail: 'Immutable JSON snapshots per check, an attention rules engine, explainable next-action suggestions, and a React dashboard that labels every figure as an observation with its coverage rather than an estimate. Public exports are built from an allowlist and fail if a withheld repository name appears. Private repository; screenshots use its synthetic fixture data.',
    technologies: ['Python', 'GitHub REST API', 'GitHub Actions', 'React', 'TypeScript', 'pytest'],
    links: {},
    screenshots: [
      {
        local: 'devpulse-overview',
        width: 1440,
        height: 900,
        alt: 'DevPulse overview of nine fixture repositories with a fixture-data banner, freshness status, summary counts, and a Next up list of suggested actions',
        caption: 'DevPulse overview (synthetic fixture data)',
      },
      {
        local: 'devpulse-priorities',
        width: 1440,
        height: 900,
        alt: 'DevPulse priorities view with suggestion counts, tier, category, repository, and group filters, and suggested next actions with their reasons',
        caption: 'DevPulse priorities (synthetic fixture data)',
      },
      {
        local: 'devpulse-trends',
        width: 1440,
        height: 900,
        alt: 'DevPulse historical trends with checks per day, open issues and pull requests charts, and a per-repository coverage table',
        caption: 'DevPulse trends (synthetic fixture data)',
      },
      {
        local: 'devpulse-repo-detail',
        width: 1440,
        height: 900,
        alt: 'DevPulse repository detail for a fixture repository with CI status, open issues, commits, and a thirty-day observation timeline',
        caption: 'DevPulse repository detail (synthetic fixture data)',
      },
    ],
  },
  {
    slug: 'inboxsweep',
    name: 'InboxSweep',
    // Off the page since the November 2026 curation: a second macOS app beside ScribeKit, built in three days and unchanged since September. Kept so it can be restored.
    hidden: true,
    category: 'Native Applications',
    tagline: 'Native macOS · Metadata-only Gmail cleanup',
    summary: 'Privacy-conscious native macOS Gmail cleanup assistant that groups mail by sender, explains each cleanup recommendation, and previews changes before anything happens.',
    detail: 'Reads only message metadata, using Gmail’s modify scope solely to archive and undo; a deterministic recommendation engine that states its evidence, dry-run previews, archive and undo that only move the Inbox label, safe List-Unsubscribe handling, exact-address sender rules, and a synthetic mailbox for offline UI tests. Released as v1.0.0 (source only, no notarized build).',
    technologies: ['Swift', 'SwiftUI', 'Gmail API', 'OAuth 2.0', 'Keychain', 'Swift Testing', 'XCTest'],
    links: { github: 'https://github.com/quangshuynh/inboxsweep', live: 'https://quangshuynh.github.io/inboxsweep/', liveLabel: 'Documentation' },
    logo: {
      file: 'inboxsweep-logo',
      source: githubAsset('inboxsweep', 'docs/images/inboxsweep-logo.png'),
      alt: 'InboxSweep project logo',
    },
  },
  {
    slug: 'casenotes',
    name: 'CaseNotes',
    // Off the page since the November 2026 curation: the same SwiftUI and SwiftData stack as DashPilot, on a generic notes app. Kept so it can be restored.
    hidden: true,
    category: 'Native Applications',
    tagline: 'Native iOS · Local-first Markdown notes',
    summary: 'Local-first native iOS notes app built with SwiftUI and SwiftData for Markdown writing, nested folders, drawings, file attachments, version history, and export.',
    detail: 'Reading, Live Preview, and Source Markdown modes with draft-based Save and Cancel, local file attachments placed inline and opened with Quick Look, SwiftData persistence with migration coverage, safe nested-folder deletion, PencilKit drawings, real-text PDF export, a Face ID or passcode lock with privacy shielding, and accessibility support. Released as v1.1.0; not on the App Store.',
    technologies: ['Swift', 'SwiftUI', 'SwiftData', 'PencilKit', 'Swift Testing'],
    links: { github: 'https://github.com/quangshuynh/casenotes', live: 'https://quangshuynh.github.io/casenotes/', liveLabel: 'Documentation' },
    logo: {
      file: 'casenotes-logo',
      source: githubAsset('casenotes', 'docs/images/casenotes-logo.png'),
      alt: 'CaseNotes project logo',
    },
    screenshots: [
      {
        src: githubAsset('casenotes', 'docs/screenshots/library-dark.png'),
        width: 1206,
        height: 2622,
        alt: 'CaseNotes library in dark mode with All Notes, folders, and recent notes',
        caption: 'CaseNotes library',
      },
      {
        src: githubAsset('casenotes', 'docs/screenshots/note-markdown-dark.png'),
        width: 1206,
        height: 2622,
        alt: 'CaseNotes rendering a Markdown note with headings, bold text, and a bulleted list',
        caption: 'Rendered Markdown note',
      },
      {
        src: githubAsset('casenotes', 'docs/screenshots/drawing-dark.png'),
        width: 1206,
        height: 2622,
        alt: 'CaseNotes PencilKit drawing canvas with a sketch and the tool palette',
        caption: 'PencilKit drawing',
      },
    ],
  },
  {
    slug: 'mover-git',
    name: 'Mover-Git',
    // Off the page since the November 2026 curation: the simplest entry; Ordixa, PuzzlePress, and Flipper already show Python tooling. Kept so it can be restored.
    hidden: true,
    category: 'Developer Tools & Automation',
    tagline: 'Python desktop utility · Verified file transfers into Git',
    summary: 'Tkinter desktop tool that previews files, moves them into a Git repository, and commits and pushes them in size-limited batches.',
    detail: 'Built for data safety: hash verification, sources removed only after a verified push, per-file and per-batch size limits, and durable pause, resume, cancel, and crash recovery, all merged after the v1.0.0 release and not yet in a new one.',
    technologies: ['Python', 'Tkinter', 'Git', 'pytest'],
    links: { github: 'https://github.com/quangshuynh/mover-git' },
    logo: {
      file: 'mover-git-logo',
      source: githubAsset('mover-git', 'docs/images/logo.png'),
      alt: 'Mover-Git project logo',
    },
  },
  {
    slug: '585photo585',
    name: '585photo585',
    // Off the page since the November 2026 curation: its live galleries are down (its Supabase project no longer resolves), and 585Dashcam585 shows the same client-site stack. Kept so it can be restored.
    hidden: true,
    private: true,
    category: 'Web & Product Engineering',
    tagline: 'Photography portfolio & lightweight CMS',
    summary: 'Custom photography portfolio and lightweight CMS built and deployed for a family-owned Rochester photography business.',
    detail: 'Responsive editorial galleries for photographs and video clips, lazy loading, and full-screen lightbox navigation, with a protected admin workflow for direct uploads to private storage, metadata and alt text, publishing, and drag-to-reorder gallery management, secured by Supabase row-level security.',
    technologies: ['React', 'Vite', 'Supabase', 'PostgreSQL', 'Storage', 'Auth & RLS'],
    links: { live: 'https://www.585photo585.com', liveLabel: 'Live Site' },
    // Private repository: logo and capture are kept locally.
    logo: { file: '585photo585-logo', alt: '585photo585 project logo' },
    screenshots: [
      {
        local: '585photo585-portfolio',
        width: 1440,
        height: 1050,
        alt: '585photo585 editorial photography portfolio homepage with Featured, Portraits, and Clips collections',
        caption: '585photo585 project preview',
      },
    ],
  },
  {
    slug: 'repo-radar',
    name: 'Repo Radar',
    // Off the page: overlaps GitProfileLens as GitHub tooling. Kept so it can be restored.
    hidden: true,
    category: 'Developer Tools & Automation',
    summary: 'Personalized GitHub discovery tool for finding relevant repositories and open-source contribution opportunities from developer interests, feedback, and discovery history.',
    detail: 'Uses deterministic, explainable ranking to balance relevance, quality, activity, novelty, and diversity, with bounded GitHub issue discovery and reproducible offline evaluation.',
    technologies: ['Python', 'FastAPI', 'GitHub API', 'Recommendation Systems'],
    links: { github: 'https://github.com/quangshuynh/repo-radar' },
    logo: {
      file: 'repo-radar-logo',
      source: githubAsset('repo-radar', 'docs/repo-radar-logo.png'),
      alt: 'Repo Radar project logo',
      className: 'repo-radar-logo',
    },
  },
];

export const featuredProjects = projects.filter((project) => project.featured && !project.hidden);
export const moreProjects = projects.filter((project) => !project.featured && !project.hidden);
