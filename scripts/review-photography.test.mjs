// @vitest-environment node
// Runs the real commands on a small made-up archive.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const run = (script, args, env = {}) => spawnSync(process.execPath, [path.join(import.meta.dirname, script), ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });
const picture = (x, y) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#123"/><circle cx="${x}" cy="${y}" r="22" fill="#fc5"/></svg>`)).jpeg().toBuffer();
const listing = (directory) => readdirSync(directory, { recursive: true }).sort();
const time = new Date('2026-10-25T10:00:00Z');

let work;
let archive;
let review;

beforeEach(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'review-photography-'));
  archive = path.join(work, 'archive');
  mkdirSync(path.join(archive, 'cam'), { recursive: true });
  writeFileSync(path.join(archive, 'cam/1.JPG'), await picture(25, 25));
  writeFileSync(path.join(archive, 'cam/2.JPG'), await picture(95, 55));
  review = (...args) => run('review-photography.mjs', args, { PHOTOGRAPHY_REVIEW_DIR: path.join(work, 'review') });
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

test('nothing is ever kept inside the archive: neither the review nor a plan', () => {
  mkdirSync(path.join(archive, 'plans'));
  writeFileSync(path.join(archive, 'plans/refresh.json'), '{}');
  const before = listing(archive);

  const scanned = run('review-photography.mjs', ['scan', '--library', archive], { PHOTOGRAPHY_REVIEW_DIR: path.join(archive, 'review') });
  const planned = run('publish-photography.mjs', ['--plan', path.join(archive, 'plans/refresh.json'), '--library-dir', archive]);

  for (const { status, stderr } of [scanned, planned]) {
    expect(stderr).toMatch(/inside the archive/);
    expect(status).toBe(1);
  }
  expect(listing(archive)).toEqual(before);
}, 60_000);

test('a file that could not be read is tried again, though it looks unchanged', async () => {
  const file = path.join(archive, 'cam/2.JPG');
  const good = await picture(95, 55);
  const write = (bytes) => { writeFileSync(file, bytes); utimesSync(file, time, time); };

  write(Buffer.alloc(good.length));
  expect(review('scan', '--library', archive).stdout).toMatch(/1 could not be read/);
  expect(review('status').stdout).toMatch(/Unreadable 1/);

  write(good);
  expect(review('scan').stdout).toMatch(/1 new or changed/);
  expect(review('status').stdout).not.toMatch(/Unreadable/);
}, 60_000);

test('a rating cut off by a crash is named and skipped, and the next one is kept', () => {
  review('scan', '--library', archive);
  review('sheets');
  writeFileSync(path.join(work, 'review/reviews.jsonl'), '{"id":"0123","file":"cam/0.JPG","rat');

  const rated = review('rate', 'unseen-001', '1=A', '--rest', 'D');
  expect(rated.status).toBe(0);
  expect(rated.stderr).toMatch(/reviews\.jsonl.*line 1\b/);
  expect(review('list', '--rated', 'A').stdout).toMatch(/^A .*cam\/\d\.JPG\n1 frames/);
}, 60_000);
