// Renders public/social-preview.png, the card shown when a page of the site is shared.
// Usage: npm run prepare:social
// It uses the site's own stylesheet, terrain and a product screenshot, so run it again after
// changing any of those or the wording below, and look at the result.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { createServer } from 'vite';
import { DEFAULT_SOCIAL_IMAGE } from '../src/seo/site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { width, height } = DEFAULT_SOCIAL_IMAGE;

const styles = `
  body { width: ${width}px; height: ${height}px; margin: 0; overflow: hidden; }
  .card { position: relative; isolation: isolate; width: 100%; height: 100%; overflow: hidden; background: radial-gradient(90% 120% at 78% 30%, var(--forest-800), var(--forest-900) 45%, var(--forest-950)); }
  .card .topo-field { z-index: -1; stroke: rgba(169, 192, 155, .16); }
  .card .ridgeline { z-index: 1; height: 150px; }
  .card__copy { position: absolute; top: 60px; left: 64px; z-index: 2; }
  .card .brand-lockup { gap: 18px; font-size: 32px; }
  .card .brand-cat { --logo: 88px; }
  .card h1 { margin: 52px 0 0; font-family: var(--font-display); font-size: 88px; line-height: 1; letter-spacing: -.045em; }
  .card__role { margin: 20px 0 0; color: var(--accent); font-family: var(--font-display); font-size: 40px; line-height: 1.1; letter-spacing: -.02em; }
  .card__line { max-width: 24ch; margin: 18px 0 0; color: var(--text-secondary); font-size: 25px; line-height: 1.4; }
  .card__shot { position: absolute; top: 96px; left: 636px; width: 760px; --vf-inset: -12px; }
  .card__shot img { display: block; width: 100%; border: 1px solid var(--border-strong); border-radius: 12px; box-shadow: 0 40px 90px -30px #000; }
`;

const vite = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
await vite.listen();
const browser = await chromium.launch();
try {
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const { TopoField, Ridgeline } = await vite.ssrLoadModule('/src/components/ui/terrain.jsx');
  const page = await browser.newPage({ viewport: { width, height } });
  await page.route(`${origin}/social-preview-card`, (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!DOCTYPE html><html lang="en" data-theme="dark"><head><link rel="stylesheet" href="/src/index.css"><link rel="stylesheet" href="/src/App.css"><style>${styles}</style></head>
      <body><div class="card">${renderToStaticMarkup(createElement(TopoField))}
        <div class="card__shot viewfinder"><img src="/src/assets/projects/quangedit-raw.png" alt=""></div>
        <div class="card__copy">
          <div class="brand brand-lockup"><span class="brand-cat"><img src="/src/assets/optimized/chi-the-cat.webp" alt=""></span><span class="brand-name"><span class="brand-domain">quanghuynh</span><span class="brand-tld">.com</span></span></div>
          <h1>Quang Huynh</h1>
          <p class="card__role">Software engineer</p>
          <p class="card__line">Reliable web, backend, and native software</p>
        </div>${renderToStaticMarkup(createElement(Ridgeline))}
      </div></body></html>`,
  }));
  await page.goto(`${origin}/social-preview-card`, { waitUntil: 'networkidle' });
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]));
  const file = path.join(root, 'public', 'social-preview.png');
  const { size } = await sharp(await page.screenshot()).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(file);
  console.log(`public/social-preview.png: ${width}x${height}, ${Math.round(size / 1024)} KB`);
} finally {
  await browser.close();
  await vite.close();
}
