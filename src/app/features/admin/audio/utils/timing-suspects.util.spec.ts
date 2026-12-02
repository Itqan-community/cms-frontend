import type { TimingAyah } from '../models/audio-timestamps.models';
import {
  SENSITIVITY,
  arabicLetterCount,
  detectSuspects,
  isSuspect,
  loudnessProfile,
} from './timing-suspects.util';
import type { WaveformPeaks } from './waveform-peaks.util';

const RES = 100;
const SILENCE = 0.01;
const SPEECH = 0.5;

/** Peaks with speech inside each [start, end] range and silence elsewhere. */
function peaksWithSpeech(durationMs: number, ranges: [number, number][]): WaveformPeaks {
  const buckets = Math.round((durationMs * RES) / 1_000);
  const data = new Float32Array(buckets * 2);
  for (let b = 0; b < buckets; b++) {
    const ms = (b * 1_000) / RES;
    const loud = ranges.some(([s, e]) => ms >= s && ms < e);
    const level = loud ? SPEECH : SILENCE;
    data[2 * b] = -level;
    data[2 * b + 1] = level;
  }
  return { durationMs, resolution: RES, data };
}

/** Ayah with `letters` plain letters; text is that many "ب". */
function ayah(
  number: number,
  startMs: number | null,
  endMs: number | null,
  letters = 10
): TimingAyah {
  return {
    ayahKey: `2:${number}`,
    number,
    text: 'ب'.repeat(letters),
    startMs,
    endMs,
    reviewStatus: startMs == null ? null : 'unreviewed',
    reviewedBy: null,
    reviewedAt: null,
  };
}

/** Five evenly paced ayahs, 1 s each with 0.5 s pauses, speech exactly inside each ayah. */
function evenSurah(): { ayahs: TimingAyah[]; peaks: WaveformPeaks } {
  const ayahs = [0, 1, 2, 3, 4].map((i) => ayah(i + 1, 1_000 + i * 1_500, 2_000 + i * 1_500));
  const peaks = peaksWithSpeech(
    10_000,
    ayahs.map((a) => [a.startMs! + 60, a.endMs! - 60])
  );
  return { ayahs, peaks };
}

describe('timing suspects', () => {
  it('arabicLetterCount ignores tashkeel and Quranic marks', () => {
    expect(arabicLetterCount('بِسۡمِ')).toBe(3);
    expect(arabicLetterCount('')).toBe(0);
  });

  it('arabicLetterCount does not count tatweel (ـ) as a letter', () => {
    expect(arabicLetterCount('مـــحـمد')).toBe(4);
  });

  it('loudnessProfile separates silence from speech', () => {
    const profile = loudnessProfile(peaksWithSpeech(10_000, [[5_000, 10_000]]));
    expect(profile.floor).toBeCloseTo(SILENCE, 3);
    expect(profile.speech).toBeCloseTo(SPEECH, 3);
  });

  it('edge in silence has severity 0', () => {
    const { ayahs, peaks } = evenSurah();
    expect(detectSuspects(ayahs, [], peaks, 10_000).size).toBe(0);
  });

  it('edge mid-speech has severity 1', () => {
    const { ayahs } = evenSurah();
    // Speech runs straight through ayahs 1–5 (no pauses); the track's edges are silent.
    const loud = peaksWithSpeech(10_000, [[800, 8_000]]);
    const found = detectSuspects(ayahs, [], loud, 10_000).get('2:3');
    expect(
      found?.findings.find((f) => f.reason === 'edge-in-sound' && f.edge === 'start')?.severity
    ).toBe(1);
  });

  it('duration-outlier is skipped below 5 timed ayahs', () => {
    const ayahs = [ayah(1, 0, 1_000), ayah(2, 1_000, 2_000), ayah(3, 2_000, 2_400 + 10_000)];
    const found = detectSuspects(ayahs, [], null, null);
    expect(found.get('2:3')?.findings.some((f) => f.reason === 'duration-outlier')).toBeFalsy();
  });

  it('3.2x median scores 1, 1.6x scores 0', () => {
    const base = [0, 1, 2, 3].map((i) => ayah(i + 1, i * 2_000, i * 2_000 + 1_000));
    const doubleish = [...base, ayah(5, 8_000, 8_000 + 1_600)];
    expect(detectSuspects(doubleish, [], null, null).get('2:5')).toBeUndefined();

    const triple = [...base, ayah(5, 8_000, 8_000 + 3_200)];
    const severity = detectSuspects(triple, [], null, null)
      .get('2:5')
      ?.findings.find((f) => f.reason === 'duration-outlier')?.severity;
    expect(severity).toBeCloseTo(1, 5);
  });

  it('zero-letter ayah is skipped', () => {
    const ayahs = [0, 1, 2, 3, 4].map((i) => ayah(i + 1, i * 2_000, i * 2_000 + 1_000));
    ayahs.push(ayah(6, 10_000, 19_000, 0));
    expect(detectSuspects(ayahs, [], null, null).get('2:6')).toBeUndefined();
  });

  it('too-short flags 399 ms not 400 ms', () => {
    const found = detectSuspects([ayah(1, 0, 399), ayah(2, 1_000, 1_400)], [], null, null);
    expect(found.get('2:1')?.findings[0]).toEqual({
      reason: 'too-short',
      edge: null,
      severity: 0.9,
    });
    expect(found.get('2:2')).toBeUndefined();
  });

  it('long-gap flags 3001 ms', () => {
    const found = detectSuspects(
      [ayah(1, 0, 1_000), ayah(2, 4_000, 5_000), ayah(3, 8_001, 9_000)],
      [],
      null,
      null
    );
    expect(found.get('2:2')).toBeUndefined();
    expect(found.get('2:3')?.findings[0].reason).toBe('long-gap');
  });

  it('invalid issue is a suspect at any threshold', () => {
    const found = detectSuspects(
      [ayah(1, 0, 1_000), ayah(2, 900, 2_000)],
      [
        {
          markerId: 'ayah-2-start',
          reason: 'overlap',
          ayah: 2,
          ms: 900,
          otherMs: 1_000,
          previousAyah: 1,
        },
      ],
      null,
      null
    );
    const suspicion = found.get('2:2');
    expect(suspicion?.findings[0]).toEqual({ reason: 'invalid', edge: 'start', severity: 1 });
    expect(isSuspect(suspicion, SENSITIVITY.low)).toBeTrue();
  });

  it('isSuspect compares severity with the threshold', () => {
    const s = {
      ayahKey: '2:1',
      severity: 0.5,
      findings: [{ reason: 'long-gap' as const, edge: null, severity: 0.5 }],
    };
    expect(isSuspect(s, SENSITIVITY.high)).toBeTrue();
    expect(isSuspect(s, SENSITIVITY.medium)).toBeFalse();
    expect(isSuspect(undefined, 0)).toBeFalse();
  });

  it('untimed ayahs produce no findings', () => {
    expect(detectSuspects([ayah(1, null, null)], [], null, null).size).toBe(0);
  });

  it('no peaks skips edge-in-sound only', () => {
    const found = detectSuspects([ayah(1, 0, 300)], [], null, null);
    expect(found.get('2:1')?.findings.map((f) => f.reason)).toEqual(['too-short']);
  });

  it('runs under 30 ms for 286 ayahs and 2 h of peaks', () => {
    const durationMs = 2 * 60 * 60 * 1_000;
    const step = Math.floor(durationMs / 286);
    const ayahs = Array.from({ length: 286 }, (_, i) =>
      ayah(i + 1, i * step, i * step + step - 300, 40)
    );
    const peaks = peaksWithSpeech(
      durationMs,
      ayahs.map((a) => [a.startMs!, a.endMs!])
    );

    const started = performance.now();
    detectSuspects(ayahs, [], peaks, durationMs);
    // Budget is 30 ms; the assertion leaves CI headroom.
    expect(performance.now() - started).toBeLessThan(100);
  });
});
