// Published photographs used as fixtures by the editor's benchmarks and browser checks, read from
// the commit they were measured on. The gallery changes (photographs are withdrawn or cropped
// again); the recorded reference points and measurements must not move with it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from './photography-catalog-files.mjs';

export const FIXTURE_COMMIT = 'f33136009924bb6eda65f117011cc2c425a63757';

/** The path of a photograph's derivative ('viewer' or 'gallery') as it was at the fixture commit. */
export function photoFixture(id, { kind = 'viewer', commit = FIXTURE_COMMIT, root = projectRoot } = {}) {
  const name = `${id}-${kind}.jpg`;
  const file = path.join(root, 'node_modules/.cache/photo-fixtures', commit.slice(0, 12), name);
  if (existsSync(file)) return file;
  let bytes;
  try {
    bytes = execFileSync('git', ['cat-file', 'blob', `${commit}:src/assets/photography/generated/${name}`], { cwd: root, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    throw new Error(`Cannot read ${name} at ${commit.slice(0, 7)} (${String(error.stderr ?? error.message).trim()}). In a shallow clone, run: git fetch --unshallow`);
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}`, bytes);
  renameSync(`${file}.${process.pid}`, file);
  return file;
}
