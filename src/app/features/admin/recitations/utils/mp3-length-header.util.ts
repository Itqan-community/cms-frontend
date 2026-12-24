/**
 * Whether an MP3 starts with a length header (Xing/Info or VBRI), checked in the browser before uploading.
 *
 * Without one, players reckon the length from the file size and bitrate: Sound Forge exports come out 0.23%
 * short, so seeking, and with it the ayah highlight, drifts from the audio. The server refuses such files when
 * the upload finishes (`mp3_length_header_missing`); checking here first saves uploading a file only to have it
 * refused. Same parsing as the backend's `apps/content/services/mp3_length_header.py`.
 */

/** Raqim adds the missing header without re-encoding ("length header only"). */
export const MP3_LENGTH_HEADER_FIX_URL = 'https://github.com/ashamsITQAN/raqim/releases/latest';

export type Mp3LengthHeader = 'present' | 'missing' | 'not_mp3';

const FIRST_FRAME_SCAN_BYTES = 128 * 1024;
const AUDIO_HEAD_BYTES = FIRST_FRAME_SCAN_BYTES + 8 * 1024;
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES = [44100, 48000, 32000];
const ascii = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

/** The bytes an ID3v2 tag at the start takes (0 if there is none): the audio starts after them. */
export function id3v2Size(head: Uint8Array): number {
  if (head.length < 10 || ascii(head, 0).slice(0, 3) !== 'ID3') return 0;
  const size =
    ((head[6] & 127) << 21) | ((head[7] & 127) << 14) | ((head[8] & 127) << 7) | (head[9] & 127);
  return 10 + size + (head[5] & 0x10 ? 10 : 0);
}

/** [frame length, side-info end, CRC bytes] of the MPEG Layer III frame header at `offset`, or null. */
function frameAt(data: Uint8Array, offset: number): [number, number, number] | null {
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
  return [Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / rate) + padding, sideEnd, crc];
}

/** Whether the first audio frame of `audioHead` (the file from the end of its ID3 tag) is a length header. */
export function lengthHeader(audioHead: Uint8Array): Mp3LengthHeader {
  const scanEnd = Math.min(audioHead.length, FIRST_FRAME_SCAN_BYTES + 4) - 3;
  for (let offset = 0; offset < scanEnd; offset++) {
    const frame = frameAt(audioHead, offset);
    if (!frame) continue;
    const [length, sideEnd, crc] = frame;
    // A frame header is real when another one follows it (or the bytes read end first).
    if (offset + length + 4 <= audioHead.length && !frameAt(audioHead, offset + length)) continue;
    // Writers disagree on whether a CRC moves the tag (ffmpeg's reader ignores the CRC): accept either place.
    const tags = [ascii(audioHead, offset + sideEnd), ascii(audioHead, offset + sideEnd - crc)];
    return tags.some((t) => t === 'Xing' || t === 'Info') ||
      ascii(audioHead, offset + 36) === 'VBRI'
      ? 'present'
      : 'missing';
  }
  return 'not_mp3';
}

/** Reads only the start of `file` (past any ID3 tag, such as a cover picture) and checks it. */
export async function readMp3LengthHeader(file: Blob): Promise<Mp3LengthHeader> {
  const tag = id3v2Size(new Uint8Array(await file.slice(0, 10).arrayBuffer()));
  const head = await file.slice(tag, tag + AUDIO_HEAD_BYTES).arrayBuffer();
  return lengthHeader(new Uint8Array(head));
}
