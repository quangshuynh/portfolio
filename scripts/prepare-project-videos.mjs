// `npm run prepare:videos`: encodes each project video into
// src/assets/video/<video.file>.mp4, the copy the site serves from its own
// origin (as video/mp4, with byte ranges, under a content-hashed URL).
//
// The source is the tag-versioned release attachment recorded as
// `video.source` in src/data/projects.mjs, downloaded once into
// node_modules/.cache/project-videos, or a local file given with --input.
// Needs ffmpeg and ffprobe on PATH. The output must pass videoProblems():
// H.264 High@4.0 with at most 4 reference frames, keyframes every 2 s,
// 4:2:0 8-bit with its colour tagged, AAC-LC under 160 kbps at 48 kHz stereo,
// and the index (moov) before the media data.
//
//   npm run prepare:videos
//   npm run prepare:videos -- --project ordixa --input path/to/launch.mp4
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { projects } from '../src/data/projects.mjs';
import { inspectMp4, videoProblems } from './mp4-inspect.mjs';
import { VIDEO_DIR } from './project-videos.mjs';

const CACHE_DIR = 'node_modules/.cache/project-videos';

const { values: options } = parseArgs({ options: { project: { type: 'string', short: 'p' }, input: { type: 'string' } } });
const selected = projects.filter((project) => project.video && !project.hidden && (!options.project || project.slug === options.project));
if (!selected.length) {
  console.error(options.project ? `No visible project "${options.project}" has a video.` : 'No visible project has a video.');
  process.exit(2);
}
if (options.input && selected.length !== 1) {
  console.error('--input needs --project: it replaces the source of exactly one video.');
  process.exit(2);
}
for (const tool of ['ffmpeg', 'ffprobe']) {
  if (spawnSync(tool, ['-version'], { stdio: 'ignore' }).status !== 0) {
    console.error(`${tool} was not found on PATH; install FFmpeg first.`);
    process.exit(1);
  }
}

const run = (tool, args) => {
  const result = spawnSync(tool, ['-hide_banner', '-loglevel', 'error', ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${tool} failed: ${result.stderr.trim()}`);
  return result.stdout;
};

/**
 * returns a local copy of the video's source, downloading the release attachment once
 * :param video: project video entry
 * :returns: path of the source file
 */
async function sourceFile(video) {
  if (options.input) return options.input;
  const cached = path.join(CACHE_DIR, `${video.file}.source.mp4`);
  if (existsSync(cached)) return cached;
  console.log(`download ${video.source}`);
  const response = await fetch(video.source);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${video.source}`);
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cached, Buffer.from(await response.arrayBuffer()));
  return cached;
}

/**
 * keeps a source's colour description, or names what an untagged one almost
 * certainly is: frames ffmpeg converted from RGB use the BT.601 matrix by
 * default, with sRGB/BT.709 primaries and transfer
 * :param file: source video
 * :returns: setparams values
 */
function colourOf(file) {
  const [stream] = JSON.parse(run('ffprobe', ['-select_streams', 'v:0', '-show_entries', 'stream=color_space,color_primaries,color_transfer,color_range', '-of', 'json', file])).streams;
  const known = (value) => value && value !== 'unknown' && value !== 'unspecified';
  if (!known(stream.color_space)) console.log('  source colour is untagged: tagging the BT.601 matrix ffmpeg uses for RGB frames');
  return {
    colorspace: known(stream.color_space) ? stream.color_space : 'smpte170m',
    color_primaries: known(stream.color_primaries) ? stream.color_primaries : 'bt709',
    color_trc: known(stream.color_transfer) ? stream.color_transfer : 'bt709',
    range: stream.color_range === 'pc' ? 'pc' : 'tv',
  };
}

let failed = false;
await mkdir(VIDEO_DIR, { recursive: true });
for (const project of selected) {
  const { video } = project;
  const output = path.join(VIDEO_DIR, `${video.file}.mp4`);
  const partial = `${output}.partial.mp4`;
  try {
    const source = await sourceFile(video);
    const sourceBytes = await readFile(source);
    console.log(`${project.slug}: source ${source} (${(sourceBytes.length / 1024 / 1024).toFixed(2)} MB, sha256 ${createHash('sha256').update(sourceBytes).digest('hex').slice(0, 16)}…)`);
    const colour = colourOf(source);
    run('ffmpeg', [
      '-y', '-i', source,
      '-map', '0:v:0', '-map', '0:a:0?',
      // Colour is described, not converted: re-matrixing 4:2:0 video costs detail.
      '-vf', `setparams=${Object.entries(colour).map(([key, value]) => `${key}=${value}`).join(':')}`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-profile:v', 'high', '-level:v', '4.0', '-refs', '4',
      '-g', '60', '-keyint_min', '30', '-maxrate', '6M', '-bufsize', '12M',
      '-c:a', 'aac', '-b:a', '144k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart+write_colr', '-map_metadata', '-1', '-fflags', '+bitexact',
      partial,
    ]);
    const info = inspectMp4(await readFile(partial));
    const problems = videoProblems(info, video);
    if (problems.length) throw new Error(`encoded file fails the checks:\n    ${problems.join('\n    ')}`);
    await rename(partial, output);
    const [stream] = info.video;
    console.log(`  wrote ${output}: ${(info.bytes / 1024 / 1024).toFixed(2)} MB, ${stream.width}x${stream.height}, ${info.duration.toFixed(2)} s, ${stream.codec} (H.264 ${stream.profileName}@${stream.level}), ${info.audio[0]?.codec ?? 'no audio'}, keyframes ≤ ${stream.keyframeGap.toFixed(1)} s, faststart`);
  } catch (error) {
    failed = true;
    await rm(partial, { force: true });
    console.error(`  FAIL ${project.slug}: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
