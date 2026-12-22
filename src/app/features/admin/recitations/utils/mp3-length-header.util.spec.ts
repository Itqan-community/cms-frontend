import { id3v2Size, lengthHeader, readMp3LengthHeader } from './mp3-length-header.util';

/** One MPEG-1 Layer III frame (128 kbps, 44.1 kHz, stereo, no padding): 417 bytes. */
function frame(tag = '', at = 36): Uint8Array {
  const bytes = new Uint8Array(417);
  bytes.set([0xff, 0xfb, 0x90, 0x00]);
  bytes.set(
    [...tag].map((c) => c.charCodeAt(0)),
    at
  );
  return bytes;
}

function id3Tag(payload: number): Uint8Array {
  const tag = new Uint8Array(10 + payload);
  tag.set([0x49, 0x44, 0x33, 4, 0, 0]);
  tag.set([(payload >> 21) & 127, (payload >> 14) & 127, (payload >> 7) & 127, payload & 127], 6);
  return tag;
}

/** A small MP3; with no `header` every frame is audio, like a Sound Forge export. */
export function mp3Bytes(
  header?: 'Xing' | 'Info' | 'VBRI',
  id3Payload = 0
): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = id3Payload ? [id3Tag(id3Payload)] : [];
  if (header) parts.push(frame(header));
  for (let i = 0; i < 20; i++) parts.push(frame());
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

describe('mp3 length header', () => {
  it('finds an Info, Xing or VBRI header in the first frame', () => {
    expect(lengthHeader(mp3Bytes('Info'))).toBe('present');
    expect(lengthHeader(mp3Bytes('Xing'))).toBe('present');
    expect(lengthHeader(mp3Bytes('VBRI'))).toBe('present');
  });

  it('reports a file whose first frame is audio as missing the header', () => {
    expect(lengthHeader(mp3Bytes())).toBe('missing');
  });

  it('skips stray sync bytes that no frame follows', () => {
    const stray = new Uint8Array([0xff, 0xfb, 0x90, 0x00, ...new Array(100).fill(0)]);
    const data = new Uint8Array([...stray, ...mp3Bytes('Info')]);
    expect(lengthHeader(data)).toBe('present');
  });

  it('says so when the bytes are not MP3 audio', () => {
    expect(lengthHeader(new Uint8Array(4096))).toBe('not_mp3');
  });

  it('measures an ID3v2 tag', () => {
    expect(id3v2Size(mp3Bytes(undefined, 300_000))).toBe(300_010);
    expect(id3v2Size(mp3Bytes())).toBe(0);
  });

  it('reads a file past a large cover picture', async () => {
    const missing = new File([mp3Bytes(undefined, 600_000)], '001.mp3');
    const present = new File([mp3Bytes('Info', 600_000)], '002.mp3');
    expect(await readMp3LengthHeader(missing)).toBe('missing');
    expect(await readMp3LengthHeader(present)).toBe('present');
  });
});
