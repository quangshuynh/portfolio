// Network check for every remote project image: `npm run check:assets`.
//
// Runs the deterministic validator first (including the offline checks of
// each bundled video in src/assets/video), then requests each commit-pinned
// jsDelivr URL. A definite answer that the asset is broken (4xx, a non-image
// content type) fails the run. Being unable to reach the CDN at all (offline,
// timeout, 5xx) only warns, so a CDN hiccup never blocks local work or CI.
// Videos are served by the site itself; their recorded release source is
// probed with a 1 KB range request only to show it still exists (a missing
// source warns: the site keeps playing its own encode).
import { projects } from '../src/data/projects.mjs';
import { unusedPins, validateProjects } from '../src/data/validateProjects.mjs';
import { readDerivatives } from './optimized-images.mjs';
import { readVideos } from './project-videos.mjs';

const LARGE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 20_000;

const bundledVideos = readVideos();
const problems = validateProjects(projects, { ...(await readDerivatives()), videos: bundledVideos });
unusedPins(projects).forEach((key) => problems.push(`githubAssets.mjs: ${key} is pinned but no project uses it; remove the pin`));
if (problems.length) {
  console.error(`Project data is invalid:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

// Hidden projects are not on the page, so their images are not probed.
const urls = projects.filter((project) => !project.hidden).flatMap((project) => [
  ...(project.logo?.source ? [[project.slug, 'logo source', project.logo.source]] : []),
  ...(project.video ? [[project.slug, 'video poster', project.video.poster]] : []),
  ...(project.screenshots ?? []).filter((shot) => shot.src).map((shot) => [project.slug, shot.caption, shot.src]),
]);

async function probe(url) {
  // GET rather than HEAD: some edges answer HEAD without a content type.
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const bytes = Number(response.headers.get('content-length')) || (await response.arrayBuffer()).byteLength;
  return { status: response.status, type: response.headers.get('content-type') ?? '', bytes, cache: response.headers.get('cache-control') ?? '' };
}

const videos = projects.filter((project) => !project.hidden && project.video).map((project) => [project.slug, project.video.source, project.video.file]);

/**
 * requests the first kilobyte of a video's release source, following GitHub's
 * redirect to its signed storage URL
 * :param url: release download URL
 * :returns: { status, total, signature } where signature names the container the bytes start with
 */
async function probeVideo(url) {
  const response = await fetch(url, { headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const head = Buffer.from(await response.arrayBuffer());
  const total = Number(response.headers.get('content-range')?.split('/')[1]) || Number(response.headers.get('content-length')) || head.length;
  const signature = head.subarray(4, 8).toString('latin1') === 'ftyp' ? 'mp4' : head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ? 'webm' : 'unknown';
  return { status: response.status, total, signature };
}

const failures = [];
const warnings = [];
let totalBytes = 0;
await Promise.all(urls.map(async ([slug, what, url]) => {
  try {
    const { status, type, bytes, cache } = await probe(url);
    if (status >= 500) return void warnings.push(`${slug} ${what}: HTTP ${status} (CDN error, not checked) ${url}`);
    if (status !== 200) return void failures.push(`${slug} ${what}: HTTP ${status} ${url}`);
    if (!type.startsWith('image/')) return void failures.push(`${slug} ${what}: content-type "${type}" is not an image ${url}`);
    if (!/immutable/.test(cache)) warnings.push(`${slug} ${what}: response is not marked immutable (${cache || 'no cache-control'})`);
    // Logo sources only feed prepare:images; visitors download screenshots.
    if (what === 'logo source') return;
    if (bytes > LARGE_BYTES) warnings.push(`${slug} ${what}: ${(bytes / 1024).toFixed(0)} KB is large for the web`);
    totalBytes += bytes;
  } catch (error) {
    warnings.push(`${slug} ${what}: unreachable (${error.cause?.code ?? error.name}) ${url}`);
  }
}));

await Promise.all(videos.map(async ([slug, url, file]) => {
  const encoded = bundledVideos.get(file);
  if (encoded) {
    const [video] = encoded.video;
    console.log(`video ${slug}: served by the site as ${file}.mp4, ${(encoded.bytes / 1024 / 1024).toFixed(1)} MB, ${video.codec} + ${encoded.audio[0]?.codec ?? 'no audio'}, faststart (loaded only when played)`);
  }
  try {
    const { status, total, signature } = await probeVideo(url);
    if (status >= 400 && status < 500) return void warnings.push(`${slug} video source: HTTP ${status}; the release attachment is gone, so prepare:videos needs --input next time ${url}`);
    if (status !== 206 && status !== 200) return void warnings.push(`${slug} video source: HTTP ${status} (not checked) ${url}`);
    if (signature === 'unknown') return void warnings.push(`${slug} video source: does not start like a video file ${url}`);
    console.log(`video ${slug}: release source ${(total / 1024 / 1024).toFixed(1)} MB still available`);
  } catch (error) {
    warnings.push(`${slug} video source: unreachable (${error.cause?.code ?? error.name}) ${url}`);
  }
}));

warnings.forEach((warning) => console.warn(`warn  ${warning}`));
failures.forEach((failure) => console.error(`FAIL  ${failure}`));
console.log(`${urls.length + videos.length} remote assets: ${failures.length} broken, ${warnings.length} warnings; screenshots total ${(totalBytes / 1024).toFixed(0)} KB if every one were opened.`);
process.exit(failures.length ? 1 : 0);
