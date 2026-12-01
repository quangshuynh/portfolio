// Reads the project videos the site serves itself (src/assets/video/*.mp4)
// for validateProjects(): which files exist and how each is encoded, so
// `npm test` checks them offline, without ffmpeg.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { inspectMp4 } from './mp4-inspect.mjs';

export const VIDEO_DIR = 'src/assets/video';

/**
 * inspects every bundled project video
 * :param dir: directory holding the .mp4 files
 * :returns: Map<name, inspectMp4() result> keyed by file name without extension
 */
export function readVideos(dir = VIDEO_DIR) {
  if (!existsSync(dir)) return new Map();
  return new Map(readdirSync(dir).filter((file) => file.endsWith('.mp4')).map((file) => [file.replace(/\.mp4$/, ''), inspectMp4(readFileSync(`${dir}/${file}`))]));
}
