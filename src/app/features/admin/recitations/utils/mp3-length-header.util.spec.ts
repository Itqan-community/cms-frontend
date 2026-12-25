import {
  id3v2Size,
  lengthHeader,
  prepareMp3ForUpload,
  readMp3LengthHeader,
} from './mp3-length-header.util';

/** One MPEG-1 Layer III frame (128 kbps, 44.1 kHz, stereo, no padding): 417 bytes. */
/** One frame; with a `tag` it is a length header counting `count` frames (0: a marker with no count). */
function frame(tag = '', at = 36, count = 20): Uint8Array {
  const bytes = new Uint8Array(417);
  bytes.set([0xff, 0xfb, 0x90, 0x00]);
  const view = new DataView(bytes.buffer);
  if ((tag === 'Xing' || tag === 'Info') && count) {
    view.setUint32(at + 4, 1); // flags: frame count
    view.setUint32(at + 8, count);
  }
  if (tag === 'VBRI' && count) view.setUint32(at + 14, count);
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

  /** A CRC-protected stream (protection bit clear) whose first frame holds `tag` at byte `at`, or no tag. */
  function protectedMp3(tag?: 'Xing' | 'Info', at = 38): Uint8Array<ArrayBuffer> {
    const frames = [tag ? frame(tag, at) : frame(), ...Array.from({ length: 20 }, () => frame())];
    const out = new Uint8Array(frames.length * 417);
    frames.forEach((f, i) => {
      f[1] = 0xfa;
      out.set(f, i * 417);
    });
    return out;
  }

  it('finds the header of a CRC-protected stream after the CRC or where an unprotected one has it', () => {
    expect(lengthHeader(protectedMp3('Info', 38))).toBe('present');
    expect(lengthHeader(protectedMp3('Xing', 36))).toBe('present');
    expect(lengthHeader(protectedMp3())).toBe('missing');
  });

  it('uploads a CRC-protected file with its header as it is, at either offset', async () => {
    for (const at of [36, 38]) {
      const file = new File([protectedMp3('Info', at)], '001.mp3');
      expect(await prepareMp3ForUpload(file)).toEqual({ status: 'as_is', file });
    }
  });

  it('adds the header to a CRC-protected file that has none, without a CRC of its own', async () => {
    const prepared = await prepareMp3ForUpload(new File([protectedMp3()], '001.mp3'));

    expect(prepared.status).toBe('header_added');
    if (prepared.status !== 'header_added') return;
    const fixed = new Uint8Array(await prepared.file.arrayBuffer());
    expect(fixed[1]).toBe(0xfb);
    expect(String.fromCharCode(...fixed.subarray(36, 40))).toBe('Info');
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

  it('adds the header to a constant-bitrate file exactly as the fix tool does', async () => {
    const original = new File(
      [mp3Bytes(undefined, 1000), new TextEncoder().encode('TAG'), new Uint8Array(125)],
      '001.mp3'
    );

    const prepared = await prepareMp3ForUpload(original);

    expect(prepared.status).toBe('header_added');
    if (prepared.status !== 'header_added') return;
    const fixed = new Uint8Array(await prepared.file.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', fixed));
    // sha256 of fix_mp3_length_headers.py's output for the same bytes (20 frames, an ID3v2 and an ID3v1 tag).
    expect([...digest].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(
      '9f7341bad9665b0dcb5391e02cfa6e95fa2b7a4dd04db5551ead499ee71c41c1'
    );
    expect(fixed.length).toBe(original.size + 417);
    expect(prepared.durationMs).toBe(522);
    expect(await readMp3LengthHeader(prepared.file)).toBe('present');
  });

  it('uploads a file that has its header, or is not MP3, as it is', async () => {
    const withHeader = new File([mp3Bytes('Info')], '001.mp3');
    const notMp3 = new File([new Uint8Array(4096)], '002.mp3');

    expect(await prepareMp3ForUpload(withHeader)).toEqual({ status: 'as_is', file: withHeader });
    expect(await prepareMp3ForUpload(notMp3)).toEqual({ status: 'as_is', file: notMp3 });
  });

  it('cannot add a header to a variable-bitrate file', async () => {
    const frame112 = new Uint8Array(365);
    frame112.set([0xff, 0xfb, 0x80, 0x00]);
    const vbr = new File([mp3Bytes(), frame112, mp3Bytes()], '001.mp3');

    expect(await prepareMp3ForUpload(vbr)).toEqual({ status: 'unfixable' });
  });

  it('does not count a length marker that holds no frame count, and cannot fix that file', async () => {
    const marker = new Uint8Array([...frame('Info', 36, 0), ...mp3Bytes()]);

    expect(lengthHeader(marker)).toBe('missing');
    expect(await prepareMp3ForUpload(new File([marker], '001.mp3'))).toEqual({
      status: 'unfixable',
    });
  });

  it('does not take a cut-off frame candidate at the end of a short file for audio', () => {
    const data = new Uint8Array([
      ...new Array(200).fill(0),
      0xff,
      0xfb,
      0x90,
      0x00,
      ...new Array(50).fill(0),
    ]);

    expect(lengthHeader(data)).toBe('not_mp3');
  });

  it('judges a one-frame file followed by a trailing tag', () => {
    for (const trailer of ['TAG', 'APETAGEX', 'LYRICSBEGIN']) {
      const tag = [...trailer].map((c) => c.charCodeAt(0));
      const data = new Uint8Array([...frame(), ...tag, ...new Array(64).fill(0)]);
      expect(lengthHeader(data)).toBe('missing');
    }
  });

  it('cannot add a header to a stream whose sample rate changes', async () => {
    const frame48k = new Uint8Array(384); // 128 kbps at 48 kHz
    frame48k.set([0xff, 0xfb, 0x94, 0x00]);
    const mixed = new File([mp3Bytes(), frame48k, mp3Bytes()], '001.mp3');

    expect(await prepareMp3ForUpload(mixed)).toEqual({ status: 'unfixable' });
  });

  it('stops scanning a file once its upload is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();

    await expectAsync(
      prepareMp3ForUpload(new File([mp3Bytes()], '001.mp3'), controller.signal)
    ).toBeRejectedWithError(DOMException);
  });

  it('stops at the read during which the upload is cancelled, before building a header', async () => {
    const controller = new AbortController();
    const read = Blob.prototype.arrayBuffer;
    let reads = 0;
    spyOn(Blob.prototype, 'arrayBuffer').and.callFake(function (this: Blob) {
      reads += 1;
      if (reads === 3) controller.abort(); // during the ID3v1 check, after the header check's two reads
      return read.call(this);
    });

    await expectAsync(
      prepareMp3ForUpload(new File([mp3Bytes()], '001.mp3'), controller.signal)
    ).toBeRejectedWithError(DOMException);
    expect(reads).toBe(3);
  });

  it('does not report a file as ready when its upload is cancelled during the last read', async () => {
    const controller = new AbortController();
    const read = Blob.prototype.arrayBuffer;
    let reads = 0;
    spyOn(Blob.prototype, 'arrayBuffer').and.callFake(function (this: Blob) {
      reads += 1;
      if (reads === 2) controller.abort(); // during the header check's last read
      return read.call(this);
    });

    await expectAsync(
      prepareMp3ForUpload(new File([mp3Bytes('Info')], '001.mp3'), controller.signal)
    ).toBeRejectedWithError(DOMException);
    expect(reads).toBe(2);
  });
});
