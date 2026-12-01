// Reads what a browser needs to know from an MP4 file, without ffmpeg: box
// order (faststart), duration, and the codec of each track (H.264 profile,
// level and chroma format from avcC; AAC object type from esds), plus the
// longest gap between keyframes. Used by `npm test` through the project
// validator and by `npm run prepare:videos`. Plain ISO BMFF parsing; it reads
// the boxes it needs and skips everything else.

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf', 'udta']);
const PROFILES = { 66: 'Baseline', 77: 'Main', 88: 'Extended', 100: 'High', 110: 'High 10', 122: 'High 4:2:2', 244: 'High 4:4:4' };
const CHROMA = ['4:0:0', '4:2:0', '4:2:2', '4:4:4'];
const AAC_SAMPLE_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/**
 * lists the boxes in a byte range
 * :param buffer: file contents
 * :param start: first byte of the range
 * :param end: byte after the range
 * :returns: [{ type, start, end, body }] where body is the first byte after the header
 */
function boxes(buffer, start = 0, end = buffer.length) {
  const list = [];
  let offset = start;
  while (offset + 8 <= end) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) throw new Error(`malformed ${type} box at byte ${offset}`);
    list.push({ type, start: offset, end: offset + size, body: offset + header });
    offset += size;
  }
  return list;
}

const child = (buffer, box, type) => boxes(buffer, box.body, box.end).find((entry) => entry.type === type);
const path = (buffer, box, ...types) => types.reduce((found, type) => found && child(buffer, found, type), box);

/**
 * reads a full box's version and the fields that depend on it (mvhd, mdhd)
 * :returns: { timescale, duration }
 */
function timing(buffer, box) {
  const version = buffer[box.body];
  return version === 1
    ? { timescale: buffer.readUInt32BE(box.body + 20), duration: Number(buffer.readBigUInt64BE(box.body + 24)) }
    : { timescale: buffer.readUInt32BE(box.body + 12), duration: buffer.readUInt32BE(box.body + 16) };
}

/**
 * parses an AVCDecoderConfigurationRecord
 * :returns: { codec, profile, profileName, level, chroma, bitDepth }
 */
function avcConfig(buffer, box) {
  const at = box.body;
  const profile = buffer[at + 1];
  const level = buffer[at + 3];
  let chroma = '4:2:0';
  let bitDepth = 8;
  // High-family profiles append chroma format and bit depth after the parameter sets.
  if ([100, 110, 122, 144, 244].includes(profile)) {
    let offset = at + 5;
    const spsCount = buffer[offset] & 0x1f;
    offset += 1;
    for (let i = 0; i < spsCount; i += 1) offset += 2 + buffer.readUInt16BE(offset);
    const ppsCount = buffer[offset];
    offset += 1;
    for (let i = 0; i < ppsCount; i += 1) offset += 2 + buffer.readUInt16BE(offset);
    if (offset + 3 <= box.end) {
      chroma = CHROMA[buffer[offset] & 0x03];
      bitDepth = (buffer[offset + 1] & 0x07) + 8;
    }
  }
  const hex = (value) => value.toString(16).padStart(2, '0');
  return { codec: `avc1.${hex(profile)}${hex(buffer[at + 2])}${hex(level)}`, profile, profileName: PROFILES[profile] ?? `profile ${profile}`, level: level / 10, chroma, bitDepth };
}

/**
 * reads an MPEG-4 descriptor header (tag and variable-length size)
 * :returns: { tag, size, body }
 */
function descriptor(buffer, offset) {
  const tag = buffer[offset];
  let size = 0;
  let at = offset + 1;
  for (let i = 0; i < 4; i += 1) {
    const byte = buffer[at];
    at += 1;
    size = (size << 7) | (byte & 0x7f);
    if (!(byte & 0x80)) break;
  }
  return { tag, size, body: at };
}

/**
 * parses the AAC configuration in an esds box
 * :returns: { codec, objectType, sampleRate, channels, averageBitrate }
 */
function aacConfig(buffer, box) {
  const es = descriptor(buffer, box.body + 4);
  if (es.tag !== 0x03) throw new Error('esds has no ES descriptor');
  const flags = buffer[es.body + 2];
  let at = es.body + 3;
  if (flags & 0x80) at += 2;
  if (flags & 0x40) at += 1 + buffer[at];
  if (flags & 0x20) at += 2;
  const config = descriptor(buffer, at);
  if (config.tag !== 0x04) throw new Error('esds has no decoder configuration');
  const objectTypeIndication = buffer[config.body];
  const averageBitrate = buffer.readUInt32BE(config.body + 9);
  const specific = descriptor(buffer, config.body + 13);
  if (objectTypeIndication !== 0x40 || specific.tag !== 0x05) {
    return { codec: `mp4a.${objectTypeIndication.toString(16)}`, objectType: null, sampleRate: null, channels: null, averageBitrate };
  }
  const bits = buffer.readUInt16BE(specific.body);
  const objectType = bits >> 11;
  const rateIndex = (bits >> 7) & 0x0f;
  const channels = (bits >> 3) & 0x0f;
  return { codec: `mp4a.40.${objectType}`, objectType, sampleRate: AAC_SAMPLE_RATES[rateIndex] ?? null, channels, averageBitrate };
}

/**
 * longest stretch of a track without a keyframe, from stss and stts
 * :returns: seconds, or 0 when every sample is a keyframe
 */
function longestKeyframeGap(buffer, stbl, timescale) {
  const stts = child(buffer, stbl, 'stts');
  const stss = child(buffer, stbl, 'stss');
  if (!stts || !stss) return 0;
  const starts = [];
  let time = 0;
  const runs = buffer.readUInt32BE(stts.body + 4);
  for (let i = 0; i < runs; i += 1) {
    const count = buffer.readUInt32BE(stts.body + 8 + i * 8);
    const delta = buffer.readUInt32BE(stts.body + 12 + i * 8);
    for (let n = 0; n < count; n += 1) {
      starts.push(time);
      time += delta;
    }
  }
  const keyframes = Array.from({ length: buffer.readUInt32BE(stss.body + 4) }, (_, i) => starts[buffer.readUInt32BE(stss.body + 8 + i * 4) - 1]);
  const boundaries = [...keyframes, time];
  let gap = 0;
  for (let i = 1; i < boundaries.length; i += 1) gap = Math.max(gap, boundaries[i] - boundaries[i - 1]);
  return gap / timescale;
}

/**
 * describes one track of a moov box
 * :returns: video { kind, codec, profile, profileName, level, chroma, bitDepth, width, height, colour, keyframeGap } or audio { kind, codec, objectType, sampleRate, channels, averageBitrate }
 */
function track(buffer, trak) {
  const mdia = child(buffer, trak, 'mdia');
  const hdlr = child(buffer, mdia, 'hdlr');
  const handler = buffer.toString('latin1', hdlr.body + 8, hdlr.body + 12);
  const { timescale } = timing(buffer, child(buffer, mdia, 'mdhd'));
  const stbl = path(buffer, mdia, 'minf', 'stbl');
  const stsd = child(buffer, stbl, 'stsd');
  const [entry] = boxes(buffer, stsd.body + 8, stsd.end);
  if (handler === 'vide') {
    const children = boxes(buffer, entry.body + 78, entry.end);
    const avcC = children.find((box) => box.type === 'avcC');
    const colr = children.find((box) => box.type === 'colr' && buffer.toString('latin1', box.body, box.body + 4) === 'nclx');
    return {
      kind: 'video',
      sampleEntry: entry.type,
      ...(avcC ? avcConfig(buffer, avcC) : { codec: entry.type }),
      width: buffer.readUInt16BE(entry.body + 24),
      height: buffer.readUInt16BE(entry.body + 26),
      colour: colr ? { primaries: buffer.readUInt16BE(colr.body + 4), transfer: buffer.readUInt16BE(colr.body + 6), matrix: buffer.readUInt16BE(colr.body + 8), fullRange: Boolean(buffer[colr.body + 10] & 0x80) } : null,
      keyframeGap: longestKeyframeGap(buffer, stbl, timescale),
    };
  }
  if (handler === 'soun') {
    // QuickTime sound descriptions version 1 and 2 add 16 or 36 bytes before the child boxes.
    const version = buffer.readUInt16BE(entry.body + 8);
    const esds = boxes(buffer, entry.body + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0), entry.end).find((box) => box.type === 'esds');
    return { kind: 'audio', sampleEntry: entry.type, ...(esds ? aacConfig(buffer, esds) : { codec: entry.type }) };
  }
  return { kind: handler };
}

/**
 * describes an MP4 file
 * :param buffer: the whole file
 * :returns: { brand, faststart, duration, bytes, video, audio, tracks }
 */
export function inspectMp4(buffer) {
  const top = boxes(buffer);
  const ftyp = top.find((box) => box.type === 'ftyp');
  if (top[0]?.type !== 'ftyp' || !ftyp) throw new Error('not an MP4 file (no leading ftyp box)');
  const moovIndex = top.findIndex((box) => box.type === 'moov');
  const mdatIndex = top.findIndex((box) => box.type === 'mdat');
  if (moovIndex < 0) throw new Error('no moov box');
  const moov = top[moovIndex];
  const { timescale, duration } = timing(buffer, child(buffer, moov, 'mvhd'));
  const tracks = boxes(buffer, moov.body, moov.end).filter((box) => box.type === 'trak').map((trak) => track(buffer, trak));
  return {
    brand: buffer.toString('latin1', ftyp.body, ftyp.body + 4),
    // The index must come before the media data, or a browser has to fetch the end of the file before it can start.
    faststart: mdatIndex < 0 || moovIndex < mdatIndex,
    duration: duration / timescale,
    bytes: buffer.length,
    video: tracks.filter((entry) => entry.kind === 'video'),
    audio: tracks.filter((entry) => entry.kind === 'audio'),
    tracks,
  };
}

// Encoding the site accepts for a project video: what every current browser,
// including iPhone Safari and Android Chrome hardware decoders, plays inline.
// Apple's published iPhone envelope is H.264 High Profile level 4.1 with
// AAC-LC up to 160 kbps, 48 kHz, stereo.
export const VIDEO_RULES = {
  profiles: ['Baseline', 'Main', 'High'],
  maxLevel: 4.1,
  maxAudioBitrate: 160_000,
  maxKeyframeGap: 3,
  maxBytes: 8 * 1024 * 1024,
};

/**
 * lists the ways an inspected MP4 falls outside VIDEO_RULES or its metadata
 * :param info: inspectMp4() result
 * :param expected: { width, height, duration } recorded in projects.mjs
 * :returns: array of problem strings
 */
export function videoProblems(info, expected = {}) {
  const problems = [];
  if (!info.faststart) problems.push('the moov index comes after the media data; encode with -movflags +faststart');
  if (info.bytes > VIDEO_RULES.maxBytes) problems.push(`${(info.bytes / 1024 / 1024).toFixed(1)} MB is over the ${VIDEO_RULES.maxBytes / 1024 / 1024} MB budget`);
  if (info.video.length !== 1) problems.push(`needs exactly one video track, found ${info.video.length}`);
  const [video] = info.video;
  if (video) {
    if (!video.codec?.startsWith('avc1.')) problems.push(`video codec ${video.codec} is not H.264 (avc1)`);
    else {
      if (!VIDEO_RULES.profiles.includes(video.profileName)) problems.push(`H.264 ${video.profileName} profile is not one of ${VIDEO_RULES.profiles.join(', ')}`);
      if (video.level > VIDEO_RULES.maxLevel) problems.push(`H.264 level ${video.level} is above ${VIDEO_RULES.maxLevel}`);
      if (video.chroma !== '4:2:0' || video.bitDepth !== 8) problems.push(`video is ${video.chroma} ${video.bitDepth}-bit; browsers need 4:2:0 8-bit (yuv420p)`);
    }
    if (expected.width && (video.width !== expected.width || video.height !== expected.height)) problems.push(`video is ${video.width}x${video.height}, projects.mjs records ${expected.width}x${expected.height}`);
    // Untagged HD video is decoded as BT.709 by some browsers and BT.601 by others.
    const { colour } = video;
    if (!colour || [colour.primaries, colour.transfer, colour.matrix].some((value) => value === 2 || value === 0)) problems.push('video colour (primaries, transfer, matrix) is not fully tagged, so browsers may show different colours');
    if (video.keyframeGap > VIDEO_RULES.maxKeyframeGap) problems.push(`keyframes are up to ${video.keyframeGap.toFixed(1)} s apart (at most ${VIDEO_RULES.maxKeyframeGap} s keeps seeking quick on phones)`);
  }
  if (info.audio.length > 1) problems.push(`has ${info.audio.length} audio tracks`);
  const [audio] = info.audio;
  if (audio) {
    if (audio.codec !== 'mp4a.40.2') problems.push(`audio codec ${audio.codec} is not AAC-LC (mp4a.40.2)`);
    if (audio.sampleRate > 48000) problems.push(`audio sample rate ${audio.sampleRate} Hz is above 48 kHz`);
    if (audio.channels > 2) problems.push(`audio has ${audio.channels} channels; use stereo`);
    if (audio.averageBitrate > VIDEO_RULES.maxAudioBitrate) problems.push(`audio averages ${Math.round(audio.averageBitrate / 1000)} kbps, above ${VIDEO_RULES.maxAudioBitrate / 1000} kbps`);
  }
  if (expected.duration && Math.round(info.duration) !== expected.duration) problems.push(`runs ${info.duration.toFixed(2)} s, projects.mjs records ${expected.duration} s`);
  return problems;
}
