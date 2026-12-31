// Real-layout check of the photography viewer's fullscreen mode on a production build, in
// WebKit (iPhone 13 emulation and desktop), Chromium (Pixel 7 emulation and desktop) and Firefox.
// Regression for the mobile clipping bug: the gesture surface was sized to the fitted photograph
// with overflow hidden, so a pinch only enlarged the photo inside that box. Each run checks that
// in fullscreen the stage fills the viewport, the photo fits without cropping (portrait, landscape,
// square and panoramic), a pinch and pan use the whole viewport within bounds, double tap and reset
// work, rotation refits, previous/next and swipes work (a zoomed drag only pans), the page behind
// never scrolls and closing restores it; pinch and pan change nothing in the DOM but the image;
// opening while archive frames are still downloading leaves them alone and closing restores the scroll;
// hundreds of rapid steps stay within the history write budget and the viewer always closes.
// Gestures are synthesised pointer events; emulation is evidence, not a physical-device test.
// Usage: npm run check:photography:viewer  (VIEWER_ENGINES=webkit-iphone,... to narrow; SHOTS_DIR saves screenshots)
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { build, preview } from 'vite';

const { chromium, devices, firefox, webkit } = await import('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4183;
const ONLY = process.env.VIEWER_ENGINES?.split(',');
const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const RUNS = [
  { key: 'webkit-iphone', name: 'WebKit, iPhone 13 emulation', type: webkit, device: 'iPhone 13' },
  { key: 'chromium-pixel', name: 'Chromium, Pixel 7 emulation', type: chromium, device: 'Pixel 7' },
  { key: 'webkit-desktop', name: 'WebKit, desktop', type: webkit },
  { key: 'chromium-desktop', name: 'Chromium, desktop', type: chromium },
  { key: 'firefox-desktop', name: 'Firefox, desktop', type: firefox },
].filter(({ key }) => !ONLY || ONLY.includes(key));

// Real portrait and landscape photographs; square and panoramic are served in place of a real
// photograph's viewer file (the catalog has none), since the fit follows the decoded size.
const generated = JSON.parse(readFileSync(path.join(root, 'src/data/photographs.generated.json'), 'utf8'));
const catalog = JSON.parse(readFileSync(path.join(root, 'src/data/photography.catalog.json'), 'utf8'));
const published = new Map(catalog.photographs.filter(({ status }) => status === 'published').map((record) => [record.id, record]));
const records = (Array.isArray(generated) ? generated : generated.photographs).filter(({ id }) => published.has(id));
const byRatio = [...records].sort((a, b) => a.viewerWidth / a.viewerHeight - b.viewerWidth / b.viewerHeight);
const portrait = byRatio[0];
const landscape = byRatio[byRatio.length - 1];
// The swipe sequence needs a neighbour on each side, even if the widest image is at an end.
const gesturePhoto = byRatio.findLast((record) => record !== records[0] && record !== records.at(-1));
const substitute = byRatio[Math.floor(byRatio.length / 2)];
const synthetic = async (width, height) => sharp({ create: { width, height, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toBuffer();
const PHOTOS = [
  { label: 'portrait', record: portrait },
  { label: 'landscape', record: landscape },
  { label: 'square', record: substitute, size: [2000, 2000] },
  { label: 'panoramic', record: substitute, size: [2400, 800] },
];
const slug = (record) => published.get(record.id).slug;
const wideSlugs = new Set(records.filter((record) => record.viewerWidth > record.viewerHeight).map(slug));

const near = (a, b, tolerance = 2) => Math.abs(a - b) <= tolerance;
// Geometry is read once the image's CSS transitions (transform 80–200 ms) have finished: a fixed
// sleep sampled mid-transition on a loaded machine (seen in WebKit on main and this branch).
const settled = (page) => page.waitForFunction(() => !document.getAnimations().some((animation) => animation instanceof CSSTransition && animation.playState === 'running'), null, { timeout: 5_000, polling: 'raf' }).catch(() => {});
const measure = async (page) => { await settled(page); return readLayout(page); };
const readLayout = (page) => page.evaluate(() => {
  const rect = (element) => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height, right: left + width, bottom: top + height }; };
  const stage = document.querySelector('.photography-lightbox-image-wrap');
  const image = stage.querySelector('img');
  return {
    viewport: { width: window.visualViewport?.width ?? innerWidth, height: window.visualViewport?.height ?? innerHeight },
    backdrop: rect(document.querySelector('.photography-lightbox-backdrop')),
    stage: rect(stage),
    image: rect(image),
    natural: { width: image.naturalWidth, height: image.naturalHeight },
    scale: document.querySelector('[aria-label="Reset zoom"]').textContent,
    mode: document.querySelector('.photography-lightbox-backdrop').className,
    scrollY: window.scrollY,
    bodyPosition: document.body.style.position,
  };
});
// Synthesised touch pointers, dispatched on the stage as a browser would.
const touch = (page, steps) => page.evaluate((list) => {
  const stage = document.querySelector('.photography-lightbox-image-wrap');
  let time = performance.now();
  for (const [type, id, x, y, gap = 16] of list) {
    time += gap;
    stage.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  }
}, steps);

function assertFits(m, label) {
  const { stage, image, viewport } = m;
  assert.ok(near(stage.width, viewport.width) && near(stage.height, viewport.height), `${label}: stage ${stage.width}×${stage.height} fills the viewport ${viewport.width}×${viewport.height}`);
  assert.ok(near(m.backdrop.height, viewport.height) && near(m.backdrop.top, 0), `${label}: backdrop follows the visual viewport`);
  assert.ok(image.left >= stage.left - 1 && image.right <= stage.right + 1 && image.top >= stage.top - 1 && image.bottom <= stage.bottom + 1, `${label}: the whole photo is visible`);
  const fitsWidth = near(image.width, stage.width);
  const fitsHeight = near(image.height, stage.height);
  const natural = near(image.width, m.natural.width);
  assert.ok(fitsWidth || fitsHeight || natural, `${label}: the photo is fitted to the viewport (${image.width}×${image.height} in ${stage.width}×${stage.height})`);
  assert.ok(near(image.width / image.height, m.natural.width / m.natural.height, 0.02), `${label}: aspect ratio kept`);
}

async function runPhoto(page, run, photo) {
  const label = `${run.name} / ${photo.label}`;
  await page.goto('about:blank');
  await page.goto(`http://localhost:${PORT}/photography/#${encodeURIComponent(slug(photo.record))}`);
  await page.waitForSelector('.photography-lightbox img');
  await page.waitForFunction(() => { const image = document.querySelector('.photography-lightbox img'); return image.complete && image.naturalWidth > 0; });
  if (photo.size) await page.waitForFunction(([w, h]) => { const image = document.querySelector('.photography-lightbox img'); return image.naturalWidth === w && image.naturalHeight === h; }, photo.size);
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await page.waitForFunction(() => document.querySelector('.photography-lightbox-backdrop').classList.contains('is-fullscreen'));
  await page.waitForTimeout(300);
  let m = await measure(page);
  assertFits(m, `${label}, fullscreen`);
  const fitted = m.image;
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${run.key}-${photo.label}-fit.png`) });

  // Pinch around a point right of and below the centre to 4×: the image point under the fingers stays put.
  const cx = m.stage.left + m.stage.width / 2;
  const cy = m.stage.top + m.stage.height / 2;
  const mid = { x: cx + fitted.width * 0.2, y: cy + fitted.height * 0.15 };
  const before = { x: (mid.x - fitted.left) / fitted.width, y: (mid.y - fitted.top) / fitted.height };
  const steps = [['pointerdown', 1, mid.x - 20, mid.y], ['pointerdown', 2, mid.x + 20, mid.y]];
  for (let k = 1; k <= 6; k += 1) steps.push(['pointermove', 1, mid.x - 20 * (1 + 0.5 * k), mid.y], ['pointermove', 2, mid.x + 20 * (1 + 0.5 * k), mid.y]);
  steps.push(['pointerup', 1, mid.x - 80, mid.y], ['pointerup', 2, mid.x + 80, mid.y]);
  await touch(page, steps);
  await page.waitForTimeout(150);
  m = await measure(page);
  assert.equal(m.scale, '400%', `${label}: pinch zooms to 4×`);
  const visible = {
    width: Math.min(m.image.right, m.stage.right) - Math.max(m.image.left, m.stage.left),
    height: Math.min(m.image.bottom, m.stage.bottom) - Math.max(m.image.top, m.stage.top),
  };
  // The bug: the zoomed photo stayed clipped to its fitted box. Now it spreads across the viewport.
  assert.ok(visible.width >= Math.min(m.stage.width, fitted.width * 4) - 2 && visible.height >= Math.min(m.stage.height, fitted.height * 4) - 2, `${label}: zoomed photo uses the full viewport (visible ${visible.width}×${visible.height}, fitted ${fitted.width}×${fitted.height})`);
  const after = { x: (mid.x - m.image.left) / m.image.width, y: (mid.y - m.image.top) / m.image.height };
  const clampedX = m.image.left >= m.stage.left - 1 || m.image.right <= m.stage.right + 1;
  const clampedY = m.image.top >= m.stage.top - 1 || m.image.bottom <= m.stage.bottom + 1;
  if (!clampedX) assert.ok(near(after.x, before.x, 0.01), `${label}: pinch anchored at its midpoint (x ${before.x} → ${after.x})`);
  if (!clampedY) assert.ok(near(after.y, before.y, 0.01), `${label}: pinch anchored at its midpoint (y ${before.y} → ${after.y})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${run.key}-${photo.label}-zoom.png`) });

  // Zoom can switch to a sharper file. Pan after the new source has decoded and refitted.
  await page.waitForFunction(() => {
    const image = document.querySelector('.photography-lightbox img[data-full]');
    return image?.dataset.sharp === 'true' && image.complete && image.naturalWidth > 0;
  });
  await settled(page);
  // A long pan stops at the photo's edge: no gap between the photo and the viewport's edge.
  await touch(page, [['pointerdown', 3, cx, cy], ['pointermove', 3, cx + 5000, cy + 5000], ['pointerup', 3, cx + 5000, cy + 5000]]);
  await page.waitForFunction(() => {
    const stage = document.querySelector('.photography-lightbox-image-wrap');
    const box = stage.getBoundingClientRect();
    const image = stage.querySelector('img[data-full]').getBoundingClientRect();
    return (image.width <= box.width || Math.abs(image.left - box.left) <= 1.5)
      && (image.height <= box.height || Math.abs(image.top - box.top) <= 1.5);
  }, null, { timeout: 3000 });
  m = await measure(page);
  if (m.image.width > m.stage.width) assert.ok(near(m.image.left, m.stage.left, 1.5), `${label}: pan bounded on the left (${m.image.left})`);
  else assert.ok(near(m.image.left + m.image.width / 2, cx, 1.5), `${label}: narrow zoomed photo stays centred`);
  if (m.image.height > m.stage.height) assert.ok(near(m.image.top, m.stage.top, 1.5), `${label}: pan bounded at the top (${m.image.top})`);

  // Double tap resets; a second double tap zooms to 250 %; Reset zoom returns to the fit.
  const tap = (id, gap) => [['pointerdown', id, cx, cy, gap], ['pointerup', id, cx, cy, 40]];
  await touch(page, [...tap(4, 400), ...tap(5, 80)]);
  await page.waitForTimeout(150);
  assert.equal((await measure(page)).scale, '100%', `${label}: double tap resets`);
  await touch(page, [...tap(6, 900), ...tap(7, 80)]);
  assert.equal((await measure(page)).scale, '250%', `${label}: double tap zooms in`);
  await page.getByRole('button', { name: 'Reset zoom' }).click();
  await page.waitForTimeout(150);
  assertFits(await measure(page), `${label}, after reset`);
  assert.equal((await measure(page)).scrollY, 0, `${label}: the page behind did not scroll`);
}

// Firefox leaves native fullscreen when the window is resized; the viewer must follow and can re-enter.
async function refullscreen(page) {
  if (await page.evaluate(() => document.querySelector('.photography-lightbox-backdrop').classList.contains('is-fullscreen'))) return;
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await page.waitForFunction(() => document.querySelector('.photography-lightbox-backdrop').classList.contains('is-fullscreen'));
  await page.waitForTimeout(300);
}

// Opening the viewer while archive frames are still downloading (their responses held back):
// the photograph shows, the frames keep their files (the viewer never takes them away, see
// docs/photography-catalog.md), closing returns to the same scroll, and the frames load once
// their responses arrive.
async function checkOpenDuringGalleryLoad(browser, options, run) {
  // A fresh context: nothing cached, so the archive frames really download.
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const held = [];
  const gallery = /-gallery[-.][^/]*\.jpe?g$/;
  await page.route(gallery, (route) => { held.push(route); });
  try {
    await page.goto(`http://localhost:${PORT}/photography/`);
    // After the page's own scroll to the top on entering the route.
    await page.waitForSelector('#photography-gallery img');
    await page.waitForTimeout(300);
    // A landscape some way down: an upright photograph can open on its gallery file, which is held here.
    const frames = await page.locator('[data-photo-slug]').evaluateAll((elements) => elements.map((element) => element.dataset.photoSlug));
    const link = page.locator('[data-photo-slug] a').nth(frames.findIndex((key, index) => index >= 10 && wideSlugs.has(key)));
    await link.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(800);
    assert.ok(held.length >= 3, `${run.name}: archive frames were downloading when the viewer opened (${held.length})`);
    const scrolled = await page.evaluate(() => window.scrollY);
    const files = () => page.evaluate(() => [...document.querySelectorAll('#photography-gallery img')].map((image) => image.getAttribute('srcset')));
    const before = await files();
    await link.click();
    await page.waitForFunction(() => document.querySelector('.photography-lightbox img')?.naturalWidth > 0);
    assert.deepEqual(await files(), before, `${run.name}: the viewer leaves gallery frames alone`);
    await page.unroute(gallery);
    for (const route of held.splice(0)) await route.continue().catch(() => {});
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.photography-lightbox') && document.body.style.position !== 'fixed');
    assert.ok(near(await page.evaluate(() => window.scrollY), scrolled, 2), `${run.name}: closing during gallery downloads restores the scroll`);
    await page.waitForFunction(() => [...document.querySelectorAll('#photography-gallery img')].every((image) => {
      const { top, bottom } = image.getBoundingClientRect();
      return bottom <= 0 || top >= innerHeight || (image.complete && image.naturalWidth > 0);
    }), null, { timeout: 15_000 });
  } finally {
    for (const route of held) await route.continue().catch(() => {});
    await context.close();
  }
}

// History under rapid navigation (Interval 23.5). WebKit refuses more than 100 pushState/
// replaceState calls per 10 s; the viewer keeps one entry per viewing and writes within a budget.
// Every write is counted: none refused, at most 60 in any 10 s, the URL ends on the photograph
// shown, Back/Forward/reload/close behave, and closing always works.
const captionBySlug = new Map([...published.values()].map(({ slug: key, caption }) => [key, caption]));
async function checkHistoryStress(browser, options, run) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    // Synthesised pointers have no real pointer to capture.
    for (const name of ['setPointerCapture', 'releasePointerCapture']) {
      const original = Element.prototype[name];
      Element.prototype[name] = function capture(...args) { try { return original.apply(this, args); } catch { return undefined; } };
    }
    // Kept across reloads and direct-link visits, so the 10 s budget covers the whole run.
    const log = (key, value) => sessionStorage.setItem(key, JSON.stringify([...JSON.parse(sessionStorage.getItem(key) ?? '[]'), value]));
    for (const name of ['pushState', 'replaceState']) {
      const original = History.prototype[name];
      History.prototype[name] = function write(...args) {
        try {
          const result = original.apply(this, args);
          log('check:writes', Date.now());
          return result;
        } catch (error) {
          log('check:refused', `${error.name}: ${error.message}`);
          throw error;
        }
      };
    }
  });
  const viewer = '.photography-lightbox';
  const shownCaption = () => page.evaluate((selector) => document.querySelector(selector)?.getAttribute('aria-label')?.replace(/^Photography viewer: /, '') ?? null, viewer);
  // The address bar catches up with the photograph shown (a trailing write within the budget).
  const consistent = async (label) => {
    await page.waitForFunction(([selector, captions]) => {
      const shown = document.querySelector(selector)?.getAttribute('aria-label')?.replace(/^Photography viewer: /, '');
      const slugOf = decodeURIComponent(location.hash.slice(1));
      return shown ? new Map(captions).get(slugOf) === shown : !location.hash;
    }, [viewer, [...captionBySlug]], { timeout: 3_000 }).catch(async () => {
      throw new Error(`${run.name}: ${label}: URL ${await page.evaluate(() => location.hash)} does not match ${await shownCaption()}`);
    });
  };
  const closedAndUnlocked = async (label) => {
    await page.waitForFunction(() => !document.querySelector('.photography-lightbox') && document.body.style.position !== 'fixed' && !document.querySelector('.photography-page')?.hasAttribute('inert'), null, { timeout: 1_000 })
      .catch(() => { throw new Error(`${run.name}: ${label}: the viewer did not close within 1 s`); });
  };
  const swipe = async (dx) => {
    const box = await page.locator('.photography-lightbox-image-wrap').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await touch(page, [['pointerdown', 40, x, y], ['pointermove', 40, x + dx / 2, y + 2], ['pointermove', 40, x + dx, y + 2], ['pointerup', 40, x + dx, y + 2]]);
  };
  const hold = async (key, repeats) => {
    for (let k = 0; k < repeats; k += 1) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  let phase = 'open';
  try {
    await page.goto(`http://localhost:${PORT}/photography/`);
    await page.waitForSelector('[data-photo-slug] a');
    await page.waitForTimeout(300);
    const link = (n) => page.locator('[data-photo-slug] a').nth(n);
    await link(3).click();
    await page.waitForSelector(viewer);
    const entries = await page.evaluate(() => history.length);
    const started = Date.now();

    phase = 'rapid navigation';
    // Held keys both ways, rapid clicks and swipes: several hundred steps.
    await hold('ArrowRight', 150);
    await hold('ArrowLeft', 100);
    await hold('ArrowRight', 60);
    // Rapid clicks on whichever control is enabled (a held key may have reached either end).
    for (let k = 0; k < 25; k += 1) {
      const previous = page.locator('[aria-label="Previous photograph"]');
      await ((await previous.isEnabled()) ? previous : page.locator('[aria-label="Next photograph"]')).click();
    }
    for (let k = 0; k < 8; k += 1) { await swipe(k % 2 ? 220 : -220); await page.waitForTimeout(40); }
    await page.waitForTimeout(600); // the last swipe settles onto its photograph
    const elapsed = Date.now() - started;
    await consistent('after rapid navigation');
    assert.equal(await page.evaluate(() => history.length), entries, `${run.name}: rapid navigation adds no history entries`);
    const shown = await shownCaption();
    await page.getByRole('button', { name: 'Close photograph' }).click();
    await closedAndUnlocked('close after rapid navigation');
    await consistent('after close');
    phase = 'Forward/Back';
    // Forward reopens the photograph left; Back closes it again.
    await page.goForward();
    await page.waitForFunction((caption) => document.querySelector('.photography-lightbox')?.getAttribute('aria-label')?.endsWith(caption), shown, { timeout: 3_000 })
      .catch(async () => { throw new Error(`${run.name}: Forward reopens ${shown}, got ${await shownCaption()} at ${await page.evaluate(() => location.hash)}`); });
    await page.goBack();
    await closedAndUnlocked('Back');
    await consistent('after Back');

    phase = 'immediate closes';
    // Rapid navigation then an immediate close, ten times.
    for (let session = 0; session < 10; session += 1) {
      await link(5 + session).click();
      await page.waitForSelector(viewer);
      await hold('ArrowRight', 30);
      await page.keyboard.press('Escape');
      await closedAndUnlocked(`immediate close ${session + 1}`);
    }
    await page.waitForTimeout(1_500);
    assert.equal(await page.locator(viewer).count(), 0, `${run.name}: nothing pending reopens a closed viewer`);
    await consistent('after immediate closes');

    phase = 'Back during navigation';
    // Browser Back during active navigation closes the viewer for good.
    await link(4).click();
    await page.waitForSelector(viewer);
    await hold('ArrowRight', 40);
    await page.goBack();
    await closedAndUnlocked('Back during navigation');
    await page.waitForTimeout(1_500);
    assert.equal(await page.locator(viewer).count(), 0, `${run.name}: a pending write after Back does not reopen the viewer`);
    await consistent('after Back during navigation');

    phase = 'direct link and reload';
    // A direct link stepped quickly, then reloaded, opens on the photograph shown. A reload takes
    // the URL of that moment, so it waits for the trailing write (at most 250 ms behind).
    await page.goto(`http://localhost:${PORT}/photography/#${encodeURIComponent(slug(landscape))}`);
    await page.waitForSelector(viewer);
    await hold('ArrowLeft', 40);
    await consistent('before reload');
    const beforeReload = await shownCaption();
    const urlBefore = await page.evaluate(() => `${location.href} len=${history.length} state=${JSON.stringify(history.state)}`);
    await page.reload();
    await page.waitForSelector(viewer);
    const urlAfter = await page.evaluate(() => `${location.href} len=${history.length} state=${JSON.stringify(history.state)}`);
    assert.equal(await shownCaption(), beforeReload, `${run.name}: reload keeps the photograph shown (${urlBefore} -> ${urlAfter})`);
    await page.getByRole('button', { name: 'Close photograph' }).click();
    await closedAndUnlocked('direct-link close');
    await consistent('after direct-link close');

    const { writes, refused } = await page.evaluate(() => ({ writes: JSON.parse(sessionStorage.getItem('check:writes') ?? '[]'), refused: JSON.parse(sessionStorage.getItem('check:refused') ?? '[]') }));
    const busiest = Math.max(...writes.map((at) => writes.filter((other) => other >= at && other < at + 10_000).length));
    assert.deepEqual(refused, [], `${run.name}: no history write refused`);
    assert.ok(busiest <= 60, `${run.name}: at most 60 history writes in any 10 s (${busiest})`);
    assert.deepEqual(errors, [], `${run.name}: no page errors during history stress`);
    console.log(`    history stress: ${writes.length} writes (most in 10 s: ${busiest}), rapid phase ${elapsed} ms, 0 refused`);
  } catch (error) {
    throw new Error(`history stress, ${phase}: ${error.message.split(/\r?\n/)[0]}`);
  } finally {
    await context.close();
  }
}

async function runEngine(run, fixtures) {
  const browser = await run.type.launch();
  const options = run.device ? { ...devices[run.device] } : { viewport: { width: 1440, height: 900 } };
  if (run.type === firefox) delete options.isMobile;
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Synthesised pointers have no real pointer to capture.
  await page.addInitScript(() => {
    for (const name of ['setPointerCapture', 'releasePointerCapture']) {
      const original = Element.prototype[name];
      Element.prototype[name] = function capture(...args) { try { return original.apply(this, args); } catch { return undefined; } };
    }
  });
  // Every file of the photograph (the viewer picks gallery, medium or viewer by fitted size).
  await page.route(new RegExp(`/${substitute.id}-(gallery|medium|viewer)[-.]`), (route, request) => {
    const size = page.currentSize;
    if (!size || request.resourceType() !== 'image') return route.continue();
    return route.fulfill({ contentType: 'image/jpeg', body: fixtures[size.join('x')] });
  });
  try {
    for (const photo of PHOTOS) {
      page.currentSize = photo.size;
      await runPhoto(page, run, photo);
    }

    // Rotation and resizing while zoomed refit the photo to the new viewport.
    page.currentSize = undefined;
    await page.goto('about:blank');
    await page.goto(`http://localhost:${PORT}/photography/#${encodeURIComponent(slug(gesturePhoto))}`);
    await page.waitForFunction(() => document.querySelector('.photography-lightbox img')?.naturalWidth > 0);
    await page.getByRole('button', { name: 'Enter fullscreen' }).click();
    await page.waitForFunction(() => document.querySelector('.photography-lightbox-backdrop').classList.contains('is-fullscreen'));
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    await page.waitForTimeout(400);
    await refullscreen(page);
    assertFits(await measure(page), `${run.name}, rotated`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${run.key}-rotated.png`) });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await refullscreen(page);
    assertFits(await measure(page), `${run.name}, rotated back`);

    // Previous and next keep fullscreen; Escape leaves fullscreen, then closes the viewer.
    const caption = () => page.locator('.photography-lightbox').getAttribute('aria-label');
    const first = await caption();
    await page.getByRole('button', { name: 'Previous photograph' }).click();
    await page.waitForFunction((text) => document.querySelector('.photography-lightbox').getAttribute('aria-label') !== text, first);
    await page.waitForFunction(() => document.querySelector('.photography-lightbox img')?.naturalWidth > 0);
    await page.waitForTimeout(200);
    assertFits(await measure(page), `${run.name}, previous photograph`);
    await page.getByRole('button', { name: 'Next photograph' }).click();
    await page.waitForFunction((text) => document.querySelector('.photography-lightbox').getAttribute('aria-label') === text, first);

    // A swipe at the fit changes photograph and opens it at the fit; a zoomed drag only pans.
    const swipe = async (dx) => {
      const { stage } = await measure(page);
      const x = stage.left + stage.width / 2;
      const y = stage.top + stage.height / 2;
      await touch(page, [['pointerdown', 20, x, y], ['pointermove', 20, x + dx / 2, y + 3], ['pointermove', 20, x + dx, y + 3], ['pointerup', 20, x + dx, y + 3]]);
    };
    const settledOn = async (predicate, text) => {
      await page.waitForFunction(([wanted, same]) => (document.querySelector('.photography-lightbox').getAttribute('aria-label') === wanted) === same, [text, predicate]);
      await page.waitForFunction(() => document.querySelector('.photography-lightbox img')?.dataset.loaded === 'true');
      await page.waitForTimeout(300);
    };
    await swipe(-200);
    await settledOn(false, first);
    let m = await measure(page);
    assertFits(m, `${run.name}, after swipe to next`);
    assert.equal(m.scale, '100%', `${run.name}: swiped-to photograph opens at the fit`);
    await swipe(200);
    await settledOn(true, first);
    assertFits(await measure(page), `${run.name}, after swipe back`);
    m = await measure(page);
    const cx = m.stage.left + m.stage.width / 2;
    const cy = m.stage.top + m.stage.height / 2;
    await touch(page, [['pointerdown', 21, cx, cy, 900], ['pointerup', 21, cx, cy, 40], ['pointerdown', 22, cx, cy, 80], ['pointerup', 22, cx, cy, 40]]);
    assert.equal((await measure(page)).scale, '250%', `${run.name}: double tap zooms before the drag`);
    await swipe(-200);
    await page.waitForTimeout(400);
    assert.equal(await caption(), first, `${run.name}: a zoomed one-finger drag pans, never navigates`);
    assert.equal((await measure(page)).scale, '250%', `${run.name}: zoom kept while panning`);
    await page.getByRole('button', { name: 'Reset zoom' }).click();

    // Gesture cost: one pointermove per frame; nothing but the image transform, the stage's
    // gesture class and the percentage may change in the DOM while the fingers move.
    const cost = await page.evaluate(async () => {
      const stage = document.querySelector('.photography-lightbox-image-wrap');
      const label = document.querySelector('[aria-label="Reset zoom"] span');
      const r = stage.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const frame = () => new Promise(requestAnimationFrame);
      const fire = (type, id, px, py) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 30, clientX: px, clientY: py, buttons: type === 'pointerup' ? 0 : 1 }));
      let changes = 0;
      const observer = new MutationObserver((list) => {
        for (const m of list) {
          const ours = (m.target.tagName === 'IMG' && m.attributeName === 'style') || (m.target === stage && m.attributeName === 'class') || label.contains(m.target);
          if (!ours) changes += 1;
        }
      });
      observer.observe(document.querySelector('.photography-lightbox-backdrop'), { subtree: true, attributes: true, childList: true, characterData: true });
      const timed = (fn) => { const start = performance.now(); fn(); return performance.now() - start; };
      const summary = (samples) => { const sorted = [...samples].sort((a, b) => a - b); return { mean: sorted.reduce((a, b) => a + b, 0) / sorted.length, p95: sorted[Math.floor(sorted.length * 0.95)] }; };
      const pinch = [];
      fire('pointerdown', 30, x - 20, y);
      fire('pointerdown', 31, x + 20, y);
      for (let k = 1; k <= 60; k += 1) { pinch.push(timed(() => { fire('pointermove', 30, x - 20 - k, y); fire('pointermove', 31, x + 20 + k, y); })); await frame(); }
      const pinchChanges = changes;
      fire('pointerup', 31, x + 80, y);
      await frame();
      await frame();
      const pan = [];
      changes = 0;
      for (let k = 1; k <= 60; k += 1) { pan.push(timed(() => fire('pointermove', 30, x - 80 + Math.sin(k / 8) * 120, y + k))); await frame(); }
      const panChanges = changes;
      fire('pointerup', 30, x, y);
      observer.disconnect();
      return { pinch: summary(pinch), pan: summary(pan), pinchChanges, panChanges };
    });
    assert.equal(cost.pinchChanges, 0, `${run.name}: no re-render while pinching (${cost.pinchChanges} DOM changes)`);
    assert.equal(cost.panChanges, 0, `${run.name}: no re-render while panning (${cost.panChanges} DOM changes)`);
    console.log(`    gesture cost per move: pinch ${cost.pinch.mean.toFixed(3)} ms (p95 ${cost.pinch.p95.toFixed(3)}), pan ${cost.pan.mean.toFixed(3)} ms (p95 ${cost.pan.p95.toFixed(3)})`);
    await page.getByRole('button', { name: 'Reset zoom' }).click();

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.photography-lightbox-backdrop').classList.contains('is-fullscreen'));
    await page.getByRole('button', { name: 'Close photograph' }).click();
    await page.waitForFunction(() => !document.querySelector('.photography-lightbox'));
    assert.equal(await page.evaluate(() => document.body.style.position), '', `${run.name}: the page is unlocked after closing`);

    // Closing returns the gallery to where it was scrolled.
    const link = page.locator('[data-photo-slug] a').nth(12);
    await link.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(300);
    const scrolled = await page.evaluate(() => window.scrollY);
    await link.click();
    await page.waitForFunction(() => document.querySelector('.photography-lightbox img')?.naturalWidth > 0);
    await page.getByRole('button', { name: 'Close photograph' }).click();
    await page.waitForFunction(() => !document.querySelector('.photography-lightbox'));
    await page.waitForTimeout(200);
    assert.ok(scrolled > 0 && near(await page.evaluate(() => window.scrollY), scrolled, 2), `${run.name}: closing restores the gallery scroll (${scrolled})`);
    await checkOpenDuringGalleryLoad(browser, options, run);
    await checkHistoryStress(browser, options, run);
    assert.deepEqual(errors, [], `${run.name}: no page errors`);
    console.log(`ok  ${run.name}`);
  } finally {
    await browser.close();
  }
}

await build({ root, logLevel: 'silent', configFile: path.join(root, 'vite.config.mjs') });
const server = await preview({ root, configFile: path.join(root, 'vite.config.mjs'), preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const fixtures = { '2000x2000': await synthetic(2000, 2000), '2400x800': await synthetic(2400, 800) };
let failed = false;
try {
  for (const run of RUNS) {
    try { await runEngine(run, fixtures); } catch (error) { failed = true; console.error(`FAIL ${run.name}: ${error.message}`, error.stack?.split(/\r?\n/).find((line) => line.includes('check-photography-viewer')) ?? ''); }
  }
} finally {
  await server.close();
}
if (failed) process.exit(1);
