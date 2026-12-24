/**
 * MP3 length headers (Xing/Info or VBRI), checked and added in the browser before uploading.
 *
 * Without one, players reckon the length from the file size and bitrate: Sound Forge exports come out 0.23%
 * short, so seeking, and with it the ayah highlight, drifts from the audio. The server refuses such files when
 * the upload finishes (`mp3_length_header_missing`; same parsing as the backend's
 * `apps/content/services/mp3_length_header.py`). Here a constant-bitrate file gets the header added before it is
 * uploaded, the way the fix tool and Raqim 1.2.0 ("length header only") do it, byte for byte: one Info frame
 * (frame count, byte count, seek table, no LAME fields) goes before the first audio frame, and every audio frame
 * and tag stays as it was, so playback starts on the same sample and the ayah timings stay exact.
 */

/** Raqim adds the missing header without re-encoding ("length header only"). */
export const MP3_LENGTH_HEADER_FIX_URL = 'https://github.com/ashamsITQAN/raqim/releases/latest';

export type Mp3LengthHeader = 'present' | 'missing' | 'not_mp3';

const FIRST_FRAME_SCAN_BYTES = 128 * 1024;
const AUDIO_HEAD_BYTES = FIRST_FRAME_SCAN_BYTES + 8 * 1024;
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES = [44100, 48000, 32000];
/** Tags that may follow the last audio frame (ID3v1, APEv2, Lyrics3): a one-frame file ends in one of these. */
const TRAILER_TAGS = ['TAG', 'APETAGEX', 'LYRICSBEGIN'];
const ascii = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

/** The bytes an ID3v2 tag at the start takes (0 if there is none): the audio starts after them. */
export function id3v2Size(head: Uint8Array): number {
  if (head.length < 10 || ascii(head, 0).slice(0, 3) !== 'ID3') return 0;
  const size =
    ((head[6] & 127) << 21) | ((head[7] & 127) << 14) | ((head[8] & 127) << 7) | (head[9] & 127);
  return 10 + size + (head[5] & 0x10 ? 10 : 0);
}

interface Frame {
  length: number;
  /** Where the side info ends: a Xing/Info tag starts here. */
  sideEnd: number;
  crc: number;
  kbps: number;
  rate: number;
  samples: number;
}

/** The MPEG Layer III frame header at `offset`, or null. */
function frameAt(data: Uint8Array, offset: number): Frame | null {
  if (offset + 4 > data.length || data[offset] !== 0xff || (data[offset + 1] & 0xe0) !== 0xe0) {
    return null;
  }
  const version = (data[offset + 1] >> 3) & 3;
  const layer = (data[offset + 1] >> 1) & 3;
  const bitrateIndex = (data[offset + 2] >> 4) & 15;
  const rateIndex = (data[offset + 2] >> 2) & 3;
  if (
    version === 1 ||
    layer !== 1 ||
    bitrateIndex === 0 ||
    bitrateIndex === 15 ||
    rateIndex === 3
  ) {
    return null;
  }
  const mpeg1 = version === 3;
  const kbps = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex];
  const rate = Math.floor(SAMPLE_RATES[rateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4));
  const mono = ((data[offset + 3] >> 6) & 3) === 3;
  const crc = data[offset + 1] & 1 ? 0 : 2;
  const sideEnd = 4 + crc + (mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17);
  const padding = (data[offset + 2] >> 1) & 1;
  const length = Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / rate) + padding;
  return { length, sideEnd, crc, kbps, rate, samples: mpeg1 ? 1152 : 576 };
}

const readUint32 = (data: Uint8Array, at: number): number =>
  ((data[at] << 24) | (data[at + 1] << 16) | (data[at + 2] << 8) | data[at + 3]) >>> 0;

/** Whether the Xing/Info or VBRI tag at `tagAt` holds a frame count; a marker alone says no length. */
function countsFrames(data: Uint8Array, tagAt: number, frameEnd: number): boolean {
  const tag = ascii(data, tagAt);
  if (tag === 'Xing' || tag === 'Info') {
    // Flags, then the fields they announce in order; bit 0 is the frame count.
    return (
      tagAt + 12 <= frameEnd &&
      (readUint32(data, tagAt + 4) & 1) === 1 &&
      readUint32(data, tagAt + 8) > 0
    );
  }
  // VBRI: version, delay, quality (2 bytes each), byte count, then the frame count.
  return tag === 'VBRI' && tagAt + 18 <= frameEnd && readUint32(data, tagAt + 14) > 0;
}

/**
 * The length tag of the frame at `offset`: one that counts the frames, a marker with no count, or none.
 * Writers disagree on whether a CRC moves the Xing/Info tag, so both places count; VBRI sits at byte 36.
 */
function lengthTag(data: Uint8Array, offset: number, frame: Frame): 'counts' | 'marker' | 'none' {
  const places = [frame.sideEnd, frame.sideEnd - frame.crc, 36].map((at) => offset + at);
  const frameEnd = offset + frame.length;
  if (places.some((at) => countsFrames(data, at, frameEnd))) return 'counts';
  const marker = places.some((at) => ['Xing', 'Info', 'VBRI'].includes(ascii(data, at)));
  return marker ? 'marker' : 'none';
}

/** Whether the first audio frame of `audioHead` (the file from the end of its ID3 tag) is a length header. */
export function lengthHeader(audioHead: Uint8Array): Mp3LengthHeader {
  const scanEnd = Math.min(audioHead.length, FIRST_FRAME_SCAN_BYTES + 4) - 3;
  for (let offset = 0; offset < scanEnd; offset++) {
    const frame = frameAt(audioHead, offset);
    if (!frame) continue;
    // A whole frame followed by another frame header, a trailing tag or the last few bytes read: not a cut-off
    // candidate at the end of a short file, nor stray sync bytes in leftover tag data.
    const frameEnd = offset + frame.length;
    if (frameEnd > audioHead.length) continue;
    if (frameEnd + 4 <= audioHead.length && !frameAt(audioHead, frameEnd)) {
      const after = String.fromCharCode(...audioHead.subarray(frameEnd, frameEnd + 11));
      if (!TRAILER_TAGS.some((tag) => after.startsWith(tag))) continue;
    }
    return lengthTag(audioHead, offset, frame) === 'counts' ? 'present' : 'missing';
  }
  return 'not_mp3';
}

/** Reads only the start of `file` (past any ID3 tag, such as a cover picture) and checks it. */
export async function readMp3LengthHeader(
  file: Blob,
  signal?: AbortSignal
): Promise<Mp3LengthHeader> {
  const tag = id3v2Size(await bytesOf(file, 0, 10, signal));
  return lengthHeader(await bytesOf(file, tag, tag + AUDIO_HEAD_BYTES, signal));
}

/** Bytes `start`–`end` of `file`; throws an AbortError if `signal` aborts before or during the read. */
async function bytesOf(
  file: Blob,
  start: number,
  end: number,
  signal?: AbortSignal
): Promise<Uint8Array<ArrayBuffer>> {
  signal?.throwIfAborted();
  const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
  signal?.throwIfAborted();
  return bytes;
}

/** What to upload: the file as it is, the file with a length header added, or nothing (it can't get one). */
export type PreparedMp3 =
  | { status: 'as_is'; file: Blob }
  | { status: 'header_added'; file: Blob; durationMs: number }
  | { status: 'unfixable' };

const COUNT_CHUNK_BYTES = 8 * 1024 * 1024;

/**
 * The file to upload, with a length header added when it has none. A file with a header, or that is not MP3
 * audio, goes as it is (the server judges the rest). Without a header, a constant-bitrate file gets one; a
 * variable-bitrate one (or one whose sample rate changes), one whose bitrate is too low to hold the header, or one
 * with a length marker that holds no frame count, is `unfixable`. Aborting `signal` stops it at the next read
 * (an AbortError), before any header is built. Only the first
 * ~136 KB is read for a file that has its header; one without is read once, in chunks, to count its frames.
 */
export async function prepareMp3ForUpload(file: Blob, signal?: AbortSignal): Promise<PreparedMp3> {
  if ((await readMp3LengthHeader(file, signal)) !== 'missing') return { status: 'as_is', file };

  // The sound runs from the end of the ID3v2 tag to the start of an ID3v1 tag ("TAG", the last 128 bytes).
  const end =
    file.size >= 128 &&
    ascii(await bytesOf(file, file.size - 128, file.size - 125, signal), 0).startsWith('TAG')
      ? file.size - 128
      : file.size;
  const start = Math.min(id3v2Size(await bytesOf(file, 0, 10, signal)), end);

  // The first frame, found as the fix tool finds it: a frame header followed by another within the first 128 KB.
  const head = await bytesOf(file, start, Math.min(end, start + FIRST_FRAME_SCAN_BYTES), signal);
  let at = -1;
  let first: Frame | null = null;
  for (let i = 0; i < head.length - 3; i++) {
    const frame = frameAt(head, i);
    if (frame && (i + frame.length + 4 > head.length || frameAt(head, i + frame.length))) {
      at = start + i;
      first = frame;
      break;
    }
  }
  if (!first) return { status: 'as_is', file };
  // A marker with no count can't be fixed by adding a frame before it: that frame would then play as silence.
  const tag = lengthTag(head, at - start, first);
  if (tag === 'counts') return { status: 'as_is', file };
  if (tag === 'marker') return { status: 'unfixable' };

  // One format throughout (bitrate, sample rate, MPEG version): the header and the length are worked out from it.
  const { frames, formats } = await countFrames(file, at, end, signal);
  if (!frames || formats.size !== 1) return { status: 'unfixable' };
  const info = infoFrame(head.subarray(at - start, at - start + 4), frames, end - at);
  if (!info) return { status: 'unfixable' };
  return {
    status: 'header_added',
    file: new Blob([file.slice(0, at), info, file.slice(at)], { type: 'audio/mpeg' }),
    durationMs: Math.round((frames * first.samples * 1000) / first.rate),
  };
}

/**
 * Every audio frame from `at` to `end`, skipping bytes that are not a frame (as the fix tool does), and the
 * formats (bitrate, sample rate, samples per frame) they use. Stops with an AbortError when `signal` aborts.
 */
async function countFrames(
  file: Blob,
  at: number,
  end: number,
  signal?: AbortSignal
): Promise<{ frames: number; formats: Set<string> }> {
  const formats = new Set<string>();
  let frames = 0;
  let chunk: Uint8Array = new Uint8Array(0);
  let chunkStart = at;
  for (let o = at; o + 4 <= end; ) {
    if (o + 4 > chunkStart + chunk.length) {
      chunkStart = o;
      chunk = await bytesOf(file, o, Math.min(end, o + COUNT_CHUNK_BYTES), signal);
    }
    const frame = frameAt(chunk, o - chunkStart);
    if (!frame) {
      o += 1;
      continue;
    }
    if (o + frame.length > end) break;
    frames += 1;
    formats.add(`${frame.kbps}/${frame.rate}/${frame.samples}`);
    o += frame.length;
  }
  return { frames, formats };
}

/** The Info frame for a stream whose first frame header is `header`: the fix tool's, byte for byte. */
function infoFrame(
  header: Uint8Array,
  frames: number,
  soundBytes: number
): Uint8Array<ArrayBuffer> | null {
  // Same stream, no CRC, no padding.
  const h = new Uint8Array([0xff, header[1] | 1, header[2] & ~2 & 0xff, header[3]]);
  const frame = frameAt(h, 0);
  if (!frame || frame.length < frame.sideEnd + 116) return null;
  const out = new Uint8Array(frame.length);
  const view = new DataView(out.buffer);
  const s = frame.sideEnd;
  out.set(h);
  out.set([0x49, 0x6e, 0x66, 0x6f], s); // "Info"
  view.setUint32(s + 4, 7); // flags: frames, bytes, seek table
  view.setUint32(s + 8, frames);
  view.setUint32(s + 12, soundBytes + frame.length);
  // Constant bitrate: time and bytes go together.
  for (let i = 0; i < 100; i++) out[s + 16 + i] = Math.min(255, Math.floor((i * 256) / 100));
  return out;
}
