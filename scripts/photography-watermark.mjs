// The HUYNH Photography watermark on finished photographs outside the browser editor. Placement,
// colour and layout come from watermark.mjs and the mark is drawn by watermarkRender.mjs in a
// headless Chromium, so it is the same mark, in the same fonts, as every other export.
import sharp from 'sharp';
import {
  DESIGN, WATERMARK_DEFAULTS, layoutWatermark, normalizeWatermark, placementReport, regionLuminance, resolveWatermarkColor, sampleBox,
} from '../src/editor/watermark/watermark.mjs';
import { projectRoot } from './photography-catalog-files.mjs';

const REPORT_EDGE = 1400;

/**
 * Where and in which colour the mark goes on one finished photograph.
 * :param choice: { position, color } from the plan. Without a position the mark goes bottom right,
 *   or to the calmest corner when the placement check flags that one.
 * :returns: { settings, layout, variant, flags } (`flags` for the corner that was chosen)
 */
export async function planMark(file, { position, color = 'auto' } = {}) {
  const frame = await sharp(file).metadata();
  const { data, info } = await sharp(file).resize(REPORT_EDGE, REPORT_EDGE, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const image = { width: info.width, height: info.height, data };
  const report = (settings) => placementReport(image, settings, { frame: { width: frame.width, height: frame.height } });
  let settings = normalizeWatermark({ ...WATERMARK_DEFAULTS, color, ...(position ? { position } : {}) });
  let checked = report(settings);
  if (!position && checked.suggestion) {
    settings = { ...settings, position: checked.suggestion };
    checked = report(settings);
  }
  const layout = layoutWatermark(settings, frame.width, frame.height);
  const box = sampleBox(layout);
  const [left, top] = [Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y))];
  const region = await sharp(file)
    .extract({ left, top, width: Math.min(frame.width, Math.ceil(box.x + box.width)) - left, height: Math.min(frame.height, Math.ceil(box.y + box.height)) - top })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const variant = resolveWatermarkColor(settings, regionLuminance({ width: region.info.width, height: region.info.height, data: region.data }).mean);
  return { settings, layout, variant, flags: checked.flags };
}

/** Draws each mark, opaque, on a transparent PNG of its painted area. */
export async function drawMarks(marks) {
  if (!marks.length) return [];
  const [{ createServer }, { chromium }] = await Promise.all([import('vite'), import('playwright')]);
  const server = await createServer({ root: projectRoot, configFile: false, logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`${server.resolvedUrls.local[0]}robots.txt`);
    const sprites = await page.evaluate(async (jobs) => {
      const { loadWatermarkFonts, renderMarkSprite } = await import('/src/editor/watermark/watermarkRender.mjs');
      await loadWatermarkFonts();
      return jobs.map(({ layout, color }) => renderMarkSprite(layout, color).toDataURL('image/png'));
    }, marks.map(({ layout, variant }) => ({ layout, color: DESIGN.colors[variant] })));
    return sprites.map((url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  } finally {
    await browser?.close();
    await server.close();
  }
}

/** Composites a drawn mark onto a photograph, at its opacity, and saves a new full-size JPEG. */
export async function applyMark(file, { settings, layout }, sprite, output) {
  const input = await sharp(sprite).ensureAlpha().linear([1, 1, 1, settings.opacity], [0, 0, 0, 0]).png().toBuffer();
  await sharp(file).composite([{ input, left: Math.round(layout.bounds.x), top: Math.round(layout.bounds.y) }])
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toFile(output);
}
