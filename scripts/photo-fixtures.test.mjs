// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { FIXTURE_COMMIT, photoFixture } from './photo-fixtures.mjs';

let root;
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
const generated = (name) => path.join(root, 'src/assets/photography/generated', name);

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'photo-fixtures-'));
  git('init', '--quiet');
  mkdirSync(path.dirname(generated('x')), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function publish(bytes) {
  writeFileSync(generated('a-viewer.jpg'), bytes);
  git('add', '--all');
  git('commit', '--quiet', '--message', 'photo');
  return git('rev-parse', 'HEAD');
}

test('a fixture keeps the bytes of its commit after the photograph changes or is withdrawn', () => {
  const measured = Buffer.from([0xff, 0xd8, 0x0d, 0x0a, 0x00, 0x0a, 0xff, 0xd9]);
  const commit = publish(measured);
  publish(Buffer.from('cropped again'));
  rmSync(generated('a-viewer.jpg'));

  const file = photoFixture('a', { root, commit });
  expect(readFileSync(file)).toEqual(measured);
  expect(path.relative(root, file).split(path.sep).slice(0, 2)).toEqual(['node_modules', '.cache']);

  rmSync(path.join(root, '.git'), { recursive: true, force: true });
  expect(readFileSync(photoFixture('a', { root, commit }))).toEqual(measured); // from the cache
});

test('a photograph the commit does not hold, or a clone without it, says what to do', () => {
  const commit = publish(Buffer.from('a'));
  expect(() => photoFixture('b', { root, commit })).toThrow(/b-viewer\.jpg.*git fetch --unshallow/s);
  expect(() => photoFixture('a', { root, commit: '0'.repeat(40) })).toThrow(/a-viewer\.jpg.*git fetch --unshallow/s);
});

test('the pinned commit is a full SHA', () => {
  expect(FIXTURE_COMMIT).toMatch(/^[0-9a-f]{40}$/);
});
