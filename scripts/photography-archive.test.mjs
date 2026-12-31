// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildFrames, colourDistance, fileKind, frameReview, frameStem, groupFrames, hamming, latestReviews,
  parseCellRatings, parseReviewLog, perceptualHash, ratingRank, reviewLines, reviewState, sheetCell,
} from './photography-archive.mjs';

const colours = Array(48).fill(100);
const file = (id, over = {}) => ({
  id, kind: 'image', camera: 'SONY ILCE-7M3', capturedAt: '2026-10-25 10:00:00', width: 6000, height: 4000,
  phash: 'ffffffff00000000', colours, sharpness: 10, ...over,
});

describe('archive files', () => {
  it('recognises photographs and skips stubs, importer state and other files', () => {
    expect(fileKind('sony/2026-10-25/DSC09713.JPG')).toBe('image');
    expect(fileKind('01-RAW/DSC09713.ARW')).toBe('raw');
    expect(fileKind('nikon/_DSC0009.NEF')).toBe('raw');
    expect(fileKind('phone/IMG_1.HEIC')).toBe('heif');
    expect(fileKind('sony/2026-10-25/._DSC09713.JPG')).toBeNull();
    expect(fileKind('.photo-import-state/DSC09713.JPG')).toBeNull();
    expect(fileKind('sony/C0001.MP4')).toBeNull();
  });

  it('reads the same stem from a file and its importer conflict copy', () => {
    expect(frameStem('nikon/2026-04-22/_DSC0012--3e197f2d.JPG')).toBe('_dsc0012');
    expect(frameStem('RAW/_DSC0012.NEF')).toBe('_dsc0012');
  });
});

describe('likeness', () => {
  it('hashes a picture the same after a brightness change and differently when it is another picture', () => {
    // Two soft light patches on a dark ground, at the given places in a 32×32 picture.
    const picture = (...patches) => Array.from({ length: 1024 }, (_, i) => 30 + patches.reduce((sum, [x, y]) => (
      sum + 150 * Math.exp(-(((i % 32) - x) ** 2 + (Math.floor(i / 32) - y) ** 2) / 40)), 0));
    const lake = picture([6, 5], [24, 20]);
    expect(perceptualHash(lake)).toMatch(/^[0-9a-f]{16}$/);
    expect(hamming(perceptualHash(lake), perceptualHash(lake.map((value) => value + 20)))).toBe(0);
    expect(hamming(perceptualHash(lake), perceptualHash(picture([26, 6], [9, 25])))).toBeGreaterThan(14);
  });

  it('treats missing or unequal signatures as unlike', () => {
    expect(hamming('ff', null)).toBe(Infinity);
    expect(hamming('ff', 'fff')).toBe(Infinity);
    expect(colourDistance([1, 2, 3], [1, 2])).toBe(Infinity);
    expect(colourDistance([0, 0, 0], [3, 6, 9])).toBe(6);
  });
});

describe('frames', () => {
  it('joins a JPEG, its RAW and exact copies, and reviews the developed file', () => {
    const frames = buildFrames({
      'sony/2026-10-25/DSC09713.JPG': file('jpeg'),
      'backup/DSC09713.JPG': file('jpeg'),
      'RAW/DSC09713.ARW': file('raw', { kind: 'raw', width: 1616, height: 1080 }),
    });
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ id: 'jpeg', raw: 'RAW/DSC09713.ARW', copies: ['sony/2026-10-25/DSC09713.JPG'] });
    expect(frames[0].members.map(({ id }) => id)).toEqual(['jpeg', 'raw']);
  });

  it('keeps same-named frames of different days, cameras or seconds apart', () => {
    const frames = buildFrames({
      'a/DSC00153.JPG': file('one'),
      'b/DSC00153.JPG': file('two', { capturedAt: '2026-11-02 10:00:00' }),
      'c/DSC00153.JPG': file('three', { camera: 'SONY ILCE-6400' }),
    });
    expect(frames.map(({ id }) => id).sort()).toEqual(['one', 'three', 'two']);
  });

  it('never joins files that record no capture time by their name alone, and leaves out unreadable files', () => {
    const frames = buildFrames({
      'x/DSC1.JPG': file('one', { capturedAt: null }),
      'y/DSC1.JPG': file('two', { capturedAt: null }),
      'y/broken.JPG': { id: null, kind: 'image', error: 'truncated' },
    });
    expect(frames).toHaveLength(2);
  });
});

describe('groups', () => {
  const frames = buildFrames({
    'a/1.JPG': file('soft', { sharpness: 4 }),
    'a/2.JPG': file('sharp', { capturedAt: '2026-10-25 10:00:08', phash: 'ffffffff00000fff', sharpness: 12 }),
    'a/3.JPG': file('later', { capturedAt: '2026-10-25 10:09:00', phash: 'ffffffff000fff00' }),
    'a/4.JPG': file('other', { capturedAt: '2026-10-25 10:00:09', phash: '00000000ffffffff' }),
    'export/final.JPG': file('export', { camera: null, capturedAt: null, phash: 'ffffffff00000001' }),
  });

  it('groups a burst and a re-export, sharpest first, but not a similar frame minutes later', () => {
    const groups = groupFrames(frames).map((group) => group.map(({ id }) => id));
    expect(groups).toContainEqual(['sharp', 'export', 'soft']);
    expect(groups).toContainEqual(['later']);
    expect(groups).toContainEqual(['other']);
  });

  it('keeps look-alikes apart when their colours differ', () => {
    const warm = buildFrames({
      'a.JPG': file('blue', { camera: null, capturedAt: null }),
      'b.JPG': file('red', { camera: null, capturedAt: null, colours: colours.map((value) => value + 60) }),
    });
    expect(groupFrames(warm)).toHaveLength(2);
  });
});

describe('reviews', () => {
  it('keeps the latest rating, the closest look and an earlier note', () => {
    const reviews = latestReviews([
      { id: 'a', rating: 'B', depth: 'full', note: 'soft corners', at: '2026-12-31T10:00:00Z' },
      { id: 'a', rating: 'A', depth: 'sheet', at: '2026-12-31T11:00:00Z' },
    ]);
    expect(reviews.get('a')).toMatchObject({ rating: 'A', depth: 'full', note: 'soft corners' });
  });

  it('finds a frame through any of its files, so a rating survives a new RAW or JPEG', () => {
    const [frame] = buildFrames({ 'a/1.JPG': file('jpeg'), 'raw/1.ARW': file('raw', { kind: 'raw' }) });
    const reviews = latestReviews([{ id: 'raw', rating: 'S', depth: 'large', at: '2026-12-31T10:00:00Z' }]);
    expect(frameReview(frame, reviews).rating).toBe('S');
  });

  it('asks again only for groups with something new', () => {
    const group = (...ids) => ids.map((id) => ({ id, members: [{ id }] }));
    const groups = [group('a'), group('b', 'c'), group('d')];
    const reviews = latestReviews(['a', 'b'].map((id) => ({ id, rating: 'C', depth: 'sheet', at: '2026-12-31T10:00:00Z' })));
    const state = reviewState(groups, reviews);
    expect(state.reviewed).toEqual([groups[0]]);
    expect(state.partial).toEqual([groups[1]]);
    expect(state.unreviewed).toEqual([groups[2]]);
  });

  it('orders ratings best first, with anything unknown last', () => {
    expect(['C', 'S+', '?', 'A'].sort((a, b) => ratingRank(a) - ratingRank(b))).toEqual(['S+', 'A', 'C', '?']);
  });
});

describe('cell ratings', () => {
  it('reads single cells, ranges and notes', () => {
    const ratings = parseCellRatings('3=S+ 5-6=D 9=B:soft-foreground', 12);
    expect([...ratings]).toEqual([
      [3, { rating: 'S+' }], [5, { rating: 'D' }], [6, { rating: 'D' }], [9, { rating: 'B', note: 'soft foreground' }],
    ]);
  });

  it('refuses typos, cells off the sheet and double ratings', () => {
    expect(() => parseCellRatings('3=E', 12)).toThrow('Cannot read');
    expect(() => parseCellRatings('13=A', 12)).toThrow('outside cells 1-12');
    expect(() => parseCellRatings('3=A 2-4=B', 12)).toThrow('rated twice');
  });
});

describe('the review log', () => {
  it('is read past a damaged line, which is named', () => {
    const { entries, damaged } = parseReviewLog('{"id":"a","rating":"A"}\n{"id":"b","rat\n{"id":"c","rating":"C"}\n');
    expect(entries.map(({ id }) => id)).toEqual(['a', 'c']);
    expect(damaged).toEqual([2]);
  });

  it('gives every other cell the remaining rating, and refuses one that does not exist', () => {
    expect(Object.fromEntries(parseCellRatings('2=A', 3, 'D'))).toEqual({ 1: { rating: 'D' }, 2: { rating: 'A' }, 3: { rating: 'D' } });
    expect(() => parseCellRatings('2=A', 3, 'd')).toThrow('--rest');
  });

  it('passes a rating on to look-alikes, but not over one given to any of their files before', () => {
    const later = { capturedAt: '2026-10-25 10:00:01' };
    const [lead, rated, unseen] = buildFrames({
      'a7iii/DSC1.JPG': file('lead'),
      // Rated while only its RAW was in the archive; the JPEG came later.
      'a7iii/DSC2.JPG': file('jpeg', later),
      'RAW/DSC2.ARW': file('raw', { kind: 'raw', ...later }),
      'a7iii/DSC3.JPG': file('unseen', later),
    });
    const before = [{ id: 'raw', rating: 'S', depth: 'large', at: '2026-12-01T10:00:00Z' }];
    const lines = reviewLines([sheetCell(lead, [rated, unseen], 1)], new Map([[1, { rating: 'D' }]]), latestReviews(before), { sheet: 'unseen-001', depth: 'sheet', at: '2026-12-31T10:00:00Z' });

    const after = latestReviews([...before, ...lines]);
    expect([lead, rated, unseen].map((frame) => frameReview(frame, after).rating)).toEqual(['D', 'S', 'D']);
    expect(frameReview(unseen, after).note).toBe('seen through DSC1.JPG');
  });
});
