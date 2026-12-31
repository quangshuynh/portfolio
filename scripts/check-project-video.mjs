// `npm run check:video`: plays every project video on a production build of
// the homepage in real browser engines, as a visitor would, and fails unless
// playback actually works. A poster that renders or a URL that answers 200 is
// not enough: each run presses the play button, then requires playback to
// start, the clock to advance, a seek to land, and pause and resume to hold.
//
// Runs (`VIDEO_RUNS=name,…` limits them; `--list` prints them):
// - Google Chrome (the installed channel: Playwright's own Chromium has no
//   H.264), Firefox, and WebKit at desktop size;
// - phone widths from 320 to 430 px: Chrome with Android emulation (mobile
//   viewport, touch, Android user agent), WebKit with iPhone emulation, Firefox;
// - slow networks, throttled in the server for every engine: 1.6 Mbit/s with
//   150 ms latency, and 400 kbit/s with 400 ms, where the player's slow-load
//   note must appear while playback still gets going;
// - a missing file (the server answers 404), where the player must explain the
//   failure, offer the file and a retry, and play once the file is back.
//
// Emulation is not a phone: real iPhone Safari and Android Chrome use other
// media stacks. Real-device results are reported separately (PR notes).
//
//   npm run check:video                          build, serve dist, run everything
//   VIDEO_SKIP_BUILD=1 npm run check:video       reuse dist
//   npm run check:video -- --url https://quanghuynh.com   a deployment (no throttling or 404 runs)
//   VIDEO_SHOTS_DIR=out npm run check:video      save a screenshot of each run
import { execSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, devices, firefox, webkit } from 'playwright';
import { projects } from '../src/data/projects.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: options } = parseArgs({ options: { url: { type: 'string' }, list: { type: 'boolean' } } });
const shotsDir = process.env.VIDEO_SHOTS_DIR;
const subjects = projects.filter((project) => project.video && project.featured && !project.hidden);

// ---------- runs ----------
// SLOW_VIDEO_MS in src/components/sections/projectMedia.jsx.
const SLOW_NOTICE_MS = 12_000;
const SLOW = { label: '1.6 Mbit/s, 150 ms', bytesPerSecond: 200_000, latencyMs: 150 };
const VERY_SLOW = { label: '400 kbit/s, 400 ms', bytesPerSecond: 50_000, latencyMs: 400 };
const android = (width, height) => ({ ...devices['Pixel 7'], viewport: { width, height }, screen: { width, height } });
const iphone = (width, height) => ({ ...devices['iPhone 13'], viewport: { width, height }, screen: { width, height } });
const desktop = { viewport: { width: 1280, height: 800 } };
const RUNS = [
  { name: 'chrome-desktop', engine: 'chrome', context: desktop, fullscreen: true },
  { name: 'firefox-desktop', engine: 'firefox', context: desktop, fullscreen: true },
  { name: 'webkit-desktop', engine: 'webkit', context: desktop, fullscreen: true },
  { name: 'chrome-android-320', engine: 'chrome', context: android(320, 658) },
  { name: 'chrome-android-360', engine: 'chrome', context: android(360, 780) },
  { name: 'chrome-android-412', engine: 'chrome', context: devices['Pixel 7'], fullscreen: true },
  { name: 'chrome-android-430', engine: 'chrome', context: android(430, 932) },
  { name: 'webkit-iphone-320', engine: 'webkit', context: iphone(320, 568) },
  { name: 'webkit-iphone-375', engine: 'webkit', context: iphone(375, 667) },
  { name: 'webkit-iphone-390', engine: 'webkit', context: devices['iPhone 13'], fullscreen: true },
  { name: 'webkit-iphone-430', engine: 'webkit', context: iphone(430, 932) },
  { name: 'firefox-320', engine: 'firefox', context: { viewport: { width: 320, height: 640 } } },
  { name: 'firefox-430', engine: 'firefox', context: { viewport: { width: 430, height: 932 } } },
  { name: 'chrome-android-412-slow', engine: 'chrome', context: devices['Pixel 7'], network: SLOW },
  { name: 'webkit-iphone-390-slow', engine: 'webkit', context: devices['iPhone 13'], network: SLOW },
  { name: 'firefox-375-slow', engine: 'firefox', context: { viewport: { width: 375, height: 812 } }, network: SLOW },
  { name: 'chrome-android-360-3g', engine: 'chrome', context: android(360, 780), network: VERY_SLOW, expectSlowNotice: true },
  { name: 'webkit-iphone-375-3g', engine: 'webkit', context: iphone(375, 667), network: VERY_SLOW, expectSlowNotice: true },
  { name: 'chrome-android-320-missing', engine: 'chrome', context: android(320, 658), missing: true },
  { name: 'chrome-android-412-missing', engine: 'chrome', context: devices['Pixel 7'], missing: true },
  { name: 'webkit-iphone-390-missing', engine: 'webkit', context: devices['iPhone 13'], missing: true },
  { name: 'firefox-desktop-missing', engine: 'firefox', context: desktop, missing: true },
];
if (options.list) {
  RUNS.forEach((run) => console.log(run.name));
  process.exit(0);
}
const only = process.env.VIDEO_RUNS?.split(',').map((name) => name.trim()).filter(Boolean);
const selected = RUNS.filter((run) => (!only || only.includes(run.name)) && !(options.url && (run.network || run.missing)));

// ---------- a static server like the hosts: video/mp4, byte ranges, optional throttling ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.txt': 'text/plain', '.xml': 'application/xml',
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function startServer(dist, network = null) {
  const state = { missing: false, requests: [] };
  let linkFreeAt = 0;
  const server = createServer(async (request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.join(dist, pathname);
    const isVideo = pathname.endsWith('.mp4');
    if (isVideo) state.requests.push({ range: request.headers.range ?? null, at: Date.now() });
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile() || (isVideo && state.missing)) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    const size = statSync(file).size;
    let start = 0;
    let end = size - 1;
    const headers = {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'accept-ranges': 'bytes',
      'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    };
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
    if (range) {
      if (range[1] === '') start = Math.max(0, size - Number(range[2]));
      else {
        start = Number(range[1]);
        if (range[2] !== '') end = Math.min(Number(range[2]), size - 1);
      }
      if (start > end) {
        response.writeHead(416, { 'content-range': `bytes */${size}` }).end();
        return;
      }
      headers['content-range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['content-length'] = end - start + 1;
    if (network) await sleep(network.latencyMs);
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === 'HEAD') return void response.end();
    const stream = createReadStream(file, { start, end, highWaterMark: 16 * 1024 });
    response.on('close', () => stream.destroy());
    if (!network) return void stream.pipe(response);
    // One link shared by every response, like a phone's connection. Strictly in order: ending on
    // a timer of its own could overtake the last chunk and cut the file short.
    try {
      for await (const chunk of stream) {
        const now = Date.now();
        linkFreeAt = Math.max(linkFreeAt, now) + (chunk.length / network.bytesPerSecond) * 1000;
        await sleep(linkFreeAt - now);
        if (response.destroyed) return;
        response.write(chunk);
      }
      response.end();
    } catch {
      // The browser dropped the request, which closed the file.
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, state, base: `http://127.0.0.1:${server.address().port}` })));
}

// ---------- browsers ----------
const launchers = {
  chrome: () => chromium.launch({ channel: 'chrome' }),
  firefox: () => firefox.launch(),
  webkit: () => webkit.launch(),
};
const browsers = new Map();
async function browserFor(engine) {
  if (!browsers.has(engine)) browsers.set(engine, await launchers[engine]().catch((error) => ({ error })));
  return browsers.get(engine);
}

// ---------- one run ----------
const round = (value, digits = 2) => Number(value.toFixed(digits));

async function checkRun(run, base, server, project) {
  const browser = await browserFor(run.engine);
  if (browser.error) return { run: run.name, result: 'NOT RUN', notes: [`${run.engine} unavailable: ${browser.error.message.split('\n')[0]}`] };
  const context = await browser.newContext({ ...run.context, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  const failures = [];
  const notes = [];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const timeoutScale = run.network === VERY_SLOW ? 4 : run.network ? 2 : 1;
  const card = page.locator(`#project-${project.slug}`);
  const frame = card.locator('.project-video__frame');
  const measures = {};
  try {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 90_000 * timeoutScale });
    await card.waitFor({ timeout: 60_000 * timeoutScale });
    await frame.scrollIntoViewIfNeeded();
    // On a throttled link the section's stylesheet can arrive after its markup:
    // measure the settled layout, not the unstyled one.
    await page.waitForFunction(([slug, ratio]) => {
      const box = document.querySelector(`#project-${slug} .project-video__frame`)?.getBoundingClientRect();
      return box && box.width > 0 && Math.abs(box.height - box.width / ratio) <= 2 && document.documentElement.scrollWidth <= innerWidth + 1;
    }, [project.slug, project.video.width / project.video.height], { timeout: 60_000 * timeoutScale, polling: 250 }).catch(() => {});
    await frame.scrollIntoViewIfNeeded();

    // Layout: the frame is on screen, the shape of the video, and not clipped; the page does not scroll sideways.
    const layout = await page.evaluate((slug) => {
      const box = document.querySelector(`#project-${slug} .project-video__frame`).getBoundingClientRect();
      return { x: box.x, right: box.right, width: box.width, height: box.height, viewport: innerWidth, pageWidth: document.documentElement.scrollWidth };
    }, project.slug);
    const expectedHeight = (layout.width * project.video.height) / project.video.width;
    if (layout.width < 200) failures.push(`video frame is only ${round(layout.width)} px wide`);
    if (Math.abs(layout.height - expectedHeight) > 2) failures.push(`video frame is ${round(layout.width)}x${round(layout.height)}, not ${project.video.width}:${project.video.height}`);
    if (layout.x < -0.5 || layout.right > layout.viewport + 0.5) failures.push(`video frame spills out of the ${layout.viewport} px viewport (${round(layout.x)}–${round(layout.right)})`);
    if (layout.pageWidth > layout.viewport + 1) failures.push(`page scrolls sideways (${layout.pageWidth} px content in a ${layout.viewport} px viewport)`);
    measures.frame = `${Math.round(layout.width)}x${Math.round(layout.height)}`;

    // The poster arrives, from this site.
    await page.waitForFunction((slug) => {
      const img = document.querySelector(`#project-${slug} .project-video__poster img`);
      return img?.complete && img.naturalWidth > 0;
    }, project.slug, { timeout: 30_000 * timeoutScale });
    const poster = await card.locator('.project-video__poster img').evaluate((img) => img.currentSrc);
    if (new URL(poster).origin !== new URL(base).origin) failures.push(`poster comes from ${new URL(poster).origin}`);

    // Record the press, the longest time the clock stood still while the video
    // was meant to be playing (engines do not all signal that with 'waiting'),
    // and when the slow-load note first appears (playback clears it again).
    await page.evaluate((slug) => {
      const card = document.querySelector(`#project-${slug}`);
      card.addEventListener('click', () => { window.__pressedAt ??= performance.now(); }, true);
      window.__longestStall = 0;
      let last = null;
      setInterval(() => {
        const element = card.querySelector('video');
        if (!window.__pressedAt || !element || element.paused || element.ended) return void (last = null);
        const now = performance.now();
        if (!last || element.currentTime !== last.time) last = { time: element.currentTime, at: now };
        else window.__longestStall = Math.max(window.__longestStall, now - last.at);
      }, 250);
      new MutationObserver((_, observer) => {
        if (card.querySelector('.project-video__notice')) {
          window.__videoNotice = { at: performance.now() - window.__pressedAt };
          observer.disconnect();
        }
      }).observe(card, { childList: true, subtree: true });
    }, project.slug);
    if (run.missing) server.state.missing = true;
    const pressed = Date.now();
    await card.getByRole('button', { name: /^Play / }).click();

    if (run.missing) {
      const status = card.getByRole('status');
      await status.waitFor({ timeout: 30_000 });
      measures.message = (await status.locator('p').textContent()).trim();
      const retry = status.getByRole('button', { name: 'Try again' });
      const file = status.getByRole('link', { name: /Open the video file/ });
      for (const [what, locator] of [['retry', retry], ['file link', file]]) {
        const box = await locator.boundingBox();
        const frameBox = await frame.boundingBox();
        if (!box || box.width === 0) failures.push(`${what} is not visible`);
        else if (box.x < frameBox.x - 0.5 || box.x + box.width > frameBox.x + frameBox.width + 0.5 || box.y < frameBox.y - 0.5 || box.y + box.height > frameBox.y + frameBox.height + 0.5) failures.push(`${what} is clipped by the video frame`);
        // What a finger or pointer at its centre would actually hit.
        else if (!(await locator.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }))) failures.push(`${what} is covered by another element`);
      }
      const href = await file.getAttribute('href');
      if (!/\.mp4$/.test(href)) failures.push(`file link points to ${href}`);
      // The message may make the frame taller on a narrow phone, never wider than the screen.
      const failedLayout = await frame.evaluate((element) => ({ right: element.getBoundingClientRect().right, viewport: innerWidth, pageWidth: document.documentElement.scrollWidth }));
      if (failedLayout.right > failedLayout.viewport + 0.5 || failedLayout.pageWidth > failedLayout.viewport + 1) failures.push(`the failure message pushes the frame past the ${failedLayout.viewport} px viewport (right edge ${round(failedLayout.right)} px)`);
      server.state.missing = false;
      await retry.click();
    }

    const video = card.locator('video');
    await video.waitFor({ timeout: 10_000 });
    await page.waitForFunction((slug) => {
      const element = document.querySelector(`#project-${slug} video`);
      return element && !element.paused && element.currentTime > 0.25;
    }, project.slug, { timeout: 45_000 * timeoutScale, polling: 100 });
    measures.firstPlayMs = Date.now() - pressed;

    const state = () => video.evaluate((element) => ({
      time: element.currentTime, paused: element.paused, error: element.error?.code ?? null, src: element.currentSrc,
      audioBytes: element.webkitAudioDecodedByteCount, videoBytes: element.webkitVideoDecodedByteCount, mozAudio: element.mozHasAudio,
      frames: element.getVideoPlaybackQuality?.().totalVideoFrames, width: element.videoWidth, height: element.videoHeight,
    }));
    const before = await state();
    measures.src = before.src;
    if (new URL(before.src).origin !== new URL(base).origin) failures.push(`video plays from ${new URL(before.src).origin}`);
    await page.waitForTimeout(2000);
    let after = await state();
    // On a throttled link playback may pause to buffer; give it time to move on.
    for (let waited = 0; after.time - before.time < 0.5 && waited < 20_000 * timeoutScale; waited += 1000) {
      await page.waitForTimeout(1000);
      after = await state();
    }
    measures.advanced = round(after.time - before.time);
    if (after.time - before.time < 0.5) failures.push(`playback time did not advance (${round(before.time)} → ${round(after.time)} s)`);
    // Playwright's WebKit build on Windows reports the element's box as videoWidth; the file's size is checked offline.
    measures.decoded = `${after.width}x${after.height}`;
    // Chromium and WebKit count decoded bytes; Playwright's Windows WebKit build counts nothing (video included).
    if (after.audioBytes > 0) measures.audio = 'decoded';
    else if (after.mozAudio) measures.audio = 'present';
    else if (after.audioBytes === 0 && after.videoBytes > 0) {
      measures.audio = 'none decoded';
      failures.push('video decoded but no audio');
    } else if (after.mozAudio === false) {
      measures.audio = 'missing';
      failures.push('no audio track');
    } else measures.audio = 'not measurable in this engine';
    measures.frames = after.frames;

    if (run.network) {
      const { longest, seen } = await page.evaluate(() => ({ longest: window.__longestStall, seen: window.__videoNotice ?? null }));
      measures.longestStall = `${(longest / 1000).toFixed(1)} s`;
      measures.slowNotice = seen ? `shown ${(seen.at / 1000).toFixed(1)} s after the press` : 'not shown';
      // The player looks once a second, so allow it a second (and the sampler a quarter) past the threshold.
      if (!seen && longest > SLOW_NOTICE_MS + 1500) failures.push(`the clock stood still for ${(longest / 1000).toFixed(1)} s but the slow-load note never appeared`);
      if (run.expectSlowNotice && longest < SLOW_NOTICE_MS) notes.push(`the clock never stood still for ${SLOW_NOTICE_MS / 1000} s on this run, so the slow-load note was not exercised`);
    }

    // Seek into a part of the file that has not been fetched yet.
    const target = Math.min(15, project.video.duration - 4);
    const seeked = Date.now();
    await video.evaluate((element, time) => { element.currentTime = time; }, target);
    await page.waitForFunction(([slug, time]) => {
      const element = document.querySelector(`#project-${slug} video`);
      return !element.seeking && element.currentTime >= time - 0.2 && element.currentTime > time + 0.25;
    }, [project.slug, target], { timeout: 45_000 * timeoutScale, polling: 100 });
    measures.seekMs = Date.now() - seeked;

    // Pause holds the frame; resume moves on.
    await video.evaluate((element) => element.pause());
    const paused = (await state()).time;
    await page.waitForTimeout(1200);
    const still = await state();
    if (!still.paused || Math.abs(still.time - paused) > 0.05) failures.push(`pause did not hold (${round(paused)} → ${round(still.time)} s)`);
    await video.evaluate((element) => element.play());
    await page.waitForFunction(([slug, time]) => document.querySelector(`#project-${slug} video`).currentTime > time + 0.3, [project.slug, still.time], { timeout: 30_000 * timeoutScale, polling: 100 });
    measures.pauseResume = 'ok';

    if (run.fullscreen) {
      // A click is a user gesture, which fullscreen requires.
      await page.evaluate((slug) => {
        document.addEventListener('click', () => {
          const element = document.querySelector(`#project-${slug} video`);
          try {
            const request = element.requestFullscreen ?? element.webkitRequestFullscreen ?? element.webkitEnterFullscreen;
            window.__fullscreen = Promise.resolve(request?.call(element)).then(() => (request ? 'requested' : 'no API'), (error) => `refused: ${error.name}`);
          } catch (error) {
            window.__fullscreen = Promise.resolve(`threw: ${error.name}`);
          }
        }, { once: true, capture: true });
      }, project.slug);
      await card.locator('.project-video__caption > span').click();
      await page.waitForTimeout(800);
      const fullscreen = await page.evaluate(async (slug) => {
        const element = document.querySelector(`#project-${slug} video`);
        const outcome = await window.__fullscreen;
        const active = document.fullscreenElement === element || document.webkitFullscreenElement === element || element.webkitDisplayingFullscreen === true;
        await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.())?.catch?.(() => {});
        return { active, outcome, enabled: document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false };
      }, project.slug);
      measures.fullscreen = fullscreen.active ? 'entered' : fullscreen.enabled ? `failed (${fullscreen.outcome})` : 'not available in this engine';
      if (fullscreen.enabled && !fullscreen.active) failures.push(`fullscreen did not start (${fullscreen.outcome})`);
    }

    const final = await state();
    if (final.error) failures.push(`media error ${final.error}`);
    if (pageErrors.length) failures.push(`page errors: ${pageErrors.join(' | ')}`);
    if (run.network) measures.videoRequests = server.state.requests.length;
  } catch (error) {
    failures.push(error.message.split('\n')[0]);
  }
  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await frame.screenshot({ path: path.join(shotsDir, `${run.name}.png`) }).catch(() => {});
  }
  await context.close();
  return { run: run.name, result: failures.length ? 'FAIL' : 'pass', measures, notes: [...notes, ...failures] };
}

// ---------- the host's answer for the file the browser played ----------
async function checkHeaders(src) {
  const url = new URL(src);
  const problems = [];
  // No redirect allowed: the file must be served where the page asked for it.
  const response = await fetch(url, { headers: { Range: 'bytes=0-1' }, redirect: 'manual' });
  const type = response.headers.get('content-type') ?? '';
  console.log(`headers ${url.pathname}: HTTP ${response.status}, ${type}, ${response.headers.get('content-range')}, accept-ranges ${response.headers.get('accept-ranges')}, cache-control ${response.headers.get('cache-control')}`);
  if (response.status !== 206) problems.push(`a byte-range request got HTTP ${response.status}, not 206`);
  if (!type.startsWith('video/mp4')) problems.push(`content-type is "${type}", not video/mp4`);
  if (!/^bytes 0-1\/\d+$/.test(response.headers.get('content-range') ?? '')) problems.push(`content-range is "${response.headers.get('content-range')}"`);
  return problems;
}

// ---------- main ----------
if (!subjects.length) {
  console.log('No featured project has a video; nothing to check.');
  process.exit(0);
}
let base = options.url?.replace(/\/$/, '');
const servers = {};
if (!base) {
  if (!process.env.VIDEO_SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
  const dist = path.join(root, 'dist');
  servers.plain = await startServer(dist);
  servers.slow = await startServer(dist, SLOW);
  servers.verySlow = await startServer(dist, VERY_SLOW);
  base = servers.plain.base;
}

const results = [];
let failed = false;
for (const project of subjects) {
  let headersChecked = false;
  for (const run of selected) {
    const server = options.url ? { state: { requests: [], missing: false } } : run.network === SLOW ? servers.slow : run.network === VERY_SLOW ? servers.verySlow : servers.plain;
    server.state.requests = [];
    const result = await checkRun(run, server.base ?? base, server, project);
    results.push({ project: project.slug, ...result });
    const { src, ...shown } = result.measures ?? {};
    if (src && !headersChecked) {
      headersChecked = true;
      const problems = await checkHeaders(src);
      problems.forEach((problem) => console.error(`FAIL    ${project.slug} headers: ${problem}`));
      failed ||= problems.length > 0;
    }
    const measures = Object.entries(shown).map(([key, value]) => `${key} ${value}`).join(', ');
    console.log(`${result.result.padEnd(7)} ${project.slug} ${run.name}${run.network ? ` [${run.network.label}]` : ''}: ${measures}${result.notes.length ? `\n          ${result.notes.join('\n          ')}` : ''}`);
    if (result.result === 'FAIL') failed = true;
  }
}
for (const browser of browsers.values()) await browser.close?.();
for (const { server } of Object.values(servers)) server.close();
const counts = results.reduce((total, { result }) => ({ ...total, [result]: (total[result] ?? 0) + 1 }), {});
console.log(`\n${results.length} runs: ${Object.entries(counts).map(([result, count]) => `${count} ${result}`).join(', ')}. Emulated phones only; real devices are not covered here.`);
process.exit(failed ? 1 : 0);
