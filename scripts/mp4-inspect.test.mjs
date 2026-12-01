// @vitest-environment node
import { readFileSync } from 'node:fs';
import { inspectMp4, VIDEO_RULES, videoProblems } from './mp4-inspect.mjs';

const ordixa = readFileSync('src/assets/video/ordixa-launch.mp4');

/**
 * rebuilds a file with its top-level boxes in another order (sample offsets
 * become wrong, which inspectMp4 does not read)
 */
function reorder(buffer, order) {
  const boxes = [];
  for (let offset = 0; offset < buffer.length;) {
    const size = buffer.readUInt32BE(offset);
    boxes.push({ type: buffer.toString('latin1', offset + 4, offset + 8), bytes: buffer.subarray(offset, offset + size) });
    offset += size;
  }
  return Buffer.concat(order.flatMap((type) => boxes.filter((box) => box.type === type).map((box) => box.bytes)));
}

const good = () => structuredClone(inspectMp4(ordixa));

describe('inspectMp4', () => {
  test('reads what a browser needs from the bundled Ordixa encode', () => {
    const info = inspectMp4(ordixa);
    expect(info).toMatchObject({ brand: 'isom', faststart: true, bytes: ordixa.length });
    expect(info.duration).toBeCloseTo(23, 0);
    expect(info.video).toEqual([expect.objectContaining({
      codec: 'avc1.640028', profileName: 'High', level: 4, chroma: '4:2:0', bitDepth: 8, width: 1920, height: 1080,
      // BT.709 primaries and transfer with the BT.601 matrix the frames were converted with.
      colour: { primaries: 1, transfer: 1, matrix: 6, fullRange: false },
    })]);
    expect(info.video[0].keyframeGap).toBeLessThanOrEqual(2);
    expect(info.audio).toEqual([expect.objectContaining({ codec: 'mp4a.40.2', objectType: 2, sampleRate: 48000, channels: 2 })]);
    expect(info.audio[0].averageBitrate).toBeLessThanOrEqual(VIDEO_RULES.maxAudioBitrate);
    expect(videoProblems(info, { width: 1920, height: 1080, duration: 23 })).toEqual([]);
  });

  test('notices an index stored after the media data', () => {
    const late = reorder(ordixa, ['ftyp', 'free', 'mdat', 'moov']);
    expect(inspectMp4(late).faststart).toBe(false);
    expect(videoProblems(inspectMp4(late)).join('\n')).toMatch(/moov index comes after the media data; encode with -movflags \+faststart/);
  });

  test('refuses files that are not MP4', () => {
    expect(() => inspectMp4(Buffer.from('<!doctype html><title>Not Found</title>'))).toThrow(/not an MP4 file|malformed/);
    expect(() => inspectMp4(Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom'), Buffer.alloc(4), Buffer.from([0, 0, 1, 0]), Buffer.from('moov')]))).toThrow(/malformed moov box/);
  });
});

describe('videoProblems', () => {
  test.each([
    ['a level above what phones decode', (info) => { info.video[0].level = 5; }, /H\.264 level 5 is above 4\.1/],
    ['a profile phones cannot decode', (info) => { info.video[0].profileName = 'High 4:4:4'; }, /High 4:4:4 profile is not one of Baseline, Main, High/],
    ['HEVC', (info) => { info.video[0].codec = 'hvc1'; }, /video codec hvc1 is not H\.264/],
    ['untagged colour', (info) => { info.video[0].colour = null; }, /colour .* is not fully tagged/],
    ['unspecified primaries', (info) => { info.video[0].colour.primaries = 2; }, /colour .* is not fully tagged/],
    ['keyframes far apart', (info) => { info.video[0].keyframeGap = 8.5; }, /keyframes are up to 8\.5 s apart/],
    ['audio above Apple\'s published rate', (info) => { info.audio[0].averageBitrate = 196_000; }, /audio averages 196 kbps, above 160 kbps/],
    ['HE-AAC instead of AAC-LC', (info) => { info.audio[0].codec = 'mp4a.40.5'; }, /audio codec mp4a\.40\.5 is not AAC-LC/],
    ['surround audio', (info) => { info.audio[0].channels = 6; }, /audio has 6 channels; use stereo/],
    ['a file over the size budget', (info) => { info.bytes = VIDEO_RULES.maxBytes + 1; }, /is over the 8 MB budget/],
    ['two video tracks', (info) => { info.video.push(info.video[0]); }, /needs exactly one video track, found 2/],
  ])('reports %s', (_, change, message) => {
    const info = good();
    change(info);
    expect(videoProblems(info, { width: 1920, height: 1080, duration: 23 }).join('\n')).toMatch(message);
  });

  test('accepts a video with no audio track', () => {
    const info = good();
    info.audio = [];
    expect(videoProblems(info)).toEqual([]);
  });
});
