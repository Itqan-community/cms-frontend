import type { TimingSentence, TimingWord } from '../models/audio-timestamps.models';
import {
  GAP_CLOSE_MS,
  changedWordRows,
  closeGaps,
  mergeSentences,
  normalizeArabic,
  sentenceMarkers,
  sentencesChanged,
  sentencesFromMarkers,
  splitSentence,
  unitAt,
  wordMarkers,
} from './timing-levels.util';

function word(ayah: number, order: number, startMs: number, endMs: number, rep = ''): TimingWord {
  return {
    ayahKey: `67:${ayah}`,
    ayahNumber: ayah,
    order,
    position: order,
    text: `w${ayah}.${order}`,
    startMs,
    endMs,
    confidence: 1,
    repetitionType: rep,
  };
}

function sentence(
  index: number,
  startMs: number,
  endMs: number,
  text = `s${index}`
): TimingSentence {
  return {
    index,
    startAyah: 1,
    endAyah: 1,
    text,
    startMs,
    endMs,
    confidence: null,
    repetitionType: '',
  };
}

const WORDS = [word(1, 1, 0, 400), word(1, 2, 420, 900), word(2, 1, 1_500, 2_000)];

describe('wordMarkers', () => {
  it('numbers words in recitation order and labels them ayah:order', () => {
    const markers = wordMarkers(WORDS);

    expect(markers.map((m) => m.id)).toEqual([
      'ayah-1-start',
      'ayah-1-end',
      'ayah-2-start',
      'ayah-2-end',
      'ayah-3-start',
      'ayah-3-end',
    ]);
    expect(markers[2].label).toBe('1:2');
    expect(markers[4].label).toBe('2:1');
  });
});

describe('changedWordRows', () => {
  it('lists only words whose start or end moved', () => {
    const markers = wordMarkers(WORDS).map((m) =>
      m.id === 'ayah-2-start' ? { ...m, ms: 430 } : m
    );

    expect(changedWordRows(WORDS, markers)).toEqual([
      { ayahKey: '67:1', order: 2, startMs: 430, endMs: 900 },
    ]);
  });
});

describe('sentences', () => {
  const LOADED = [sentence(1, 0, 1_000, 'a b c'), sentence(2, 1_200, 2_000)];

  it('marks a sentence moved from where it loaded as drifted', () => {
    const units = [
      { ...LOADED[0], endMs: 1_100, origin: 1 },
      { ...LOADED[1], origin: 2 },
    ];

    const markers = sentenceMarkers(units, LOADED);

    expect(markers.find((m) => m.id === 'ayah-1-end')).toEqual(
      jasmine.objectContaining({ ms: 1_100, originalMs: 1_000 })
    );
    expect(sentencesChanged(units, LOADED)).toBeTrue();
    expect(sentencesChanged(LOADED, LOADED)).toBeFalse();
  });

  it('writes marker moves back into the sentences', () => {
    const markers = sentenceMarkers(LOADED, LOADED).map((m) =>
      m.id === 'ayah-2-start' ? { ...m, ms: 1_150 } : m
    );

    expect(sentencesFromMarkers(LOADED, markers)[1].startMs).toBe(1_150);
  });

  it('splits a sentence at a time inside it, dividing its words by time', () => {
    const words = [word(1, 1, 0, 300), word(1, 2, 350, 600), word(1, 3, 650, 1_000)];

    const split = splitSentence(LOADED, 1, 620, words)!;

    expect(split.map((s) => [s.index, s.startMs, s.endMs])).toEqual([
      [1, 0, 620],
      [2, 620, 1_000],
      [3, 1_200, 2_000],
    ]);
    expect(split[0].text).toBe('w1.1 w1.2');
    expect(split[1].text).toBe('w1.3');
    expect(sentencesChanged(split, LOADED)).toBeTrue();
  });

  it('a split gives each half the ayahs its words belong to', () => {
    const spanning = [{ ...sentence(1, 0, 1_000), startAyah: 1, endAyah: 2 }];
    const words = [word(1, 1, 0, 400), word(2, 1, 600, 1_000)];

    const split = splitSentence(spanning, 1, 500, words)!;

    expect(split.map((s) => [s.startAyah, s.endAyah])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('without words a split asks which ayah each side of the cut is in', () => {
    const spanning = [{ ...sentence(1, 0, 1_000), startAyah: 1, endAyah: 2 }];

    const split = splitSentence(spanning, 1, 500, [], (ms) => (ms < 450 ? 1 : 2))!;

    expect(split.map((s) => [s.startAyah, s.endAyah])).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it('measures drift from the loaded sentence it came from, even after a split elsewhere', () => {
    const loaded = [sentence(1, 0, 1_000), sentence(2, 1_200, 2_000), sentence(3, 2_200, 3_000)];
    const withOrigin = loaded.map((s) => ({ ...s, origin: s.index }));
    // Split 1, then merge 2+3: same count as loaded, but the third unit is a merge.
    const changed = mergeSentences(splitSentence(withOrigin, 1, 500, [])!, 3)!;

    const markers = sentenceMarkers(changed, loaded);

    expect(changed.length).toBe(3);
    expect(markers.find((m) => m.id === 'ayah-3-end')).toEqual(
      jasmine.objectContaining({ ms: 3_000, originalMs: 3_000 })
    );
    expect(markers.find((m) => m.id === 'ayah-3-start')?.originalMs).toBe(1_200);
    expect(changed.map((s) => s.origin ?? null)).toEqual([null, null, null]);
  });

  it('a word cut by an earlier split still belongs to one side by its midpoint', () => {
    const one = [sentence(1, 0, 2_000)];
    const words = [word(1, 1, 0, 1_000), word(1, 2, 1_000, 2_000)];
    const first = splitSentence(one, 1, 500, words)!; // A's midpoint 500 → second half

    const second = splitSentence(first, 2, 1_500, words)!;

    expect(second.map((s) => s.text)).toEqual(['', 'w1.1', 'w1.2']);
  });

  it('refuses a split too close to an edge', () => {
    expect(splitSentence(LOADED, 1, 5, [])).toBeNull();
    expect(splitSentence(LOADED, 1, 2_500, [])).toBeNull();
  });

  it('merges a sentence with the next one', () => {
    const merged = mergeSentences(LOADED, 1)!;

    expect(merged).toEqual([
      jasmine.objectContaining({ index: 1, startMs: 0, endMs: 2_000, text: 'a b c s2' }),
    ]);
    expect(mergeSentences(LOADED, 2)).toBeNull();
  });
});

describe('closeGaps', () => {
  it('meets small gaps at their midpoint and leaves real pauses', () => {
    const markers = wordMarkers(WORDS); // gaps: 20 ms (same ayah), 600 ms

    const result = closeGaps(markers, GAP_CLOSE_MS);

    expect(result.count).toBe(1);
    expect(result.markers.find((m) => m.id === 'ayah-1-end')?.ms).toBe(410);
    expect(result.markers.find((m) => m.id === 'ayah-2-start')?.ms).toBe(410);
    expect(result.markers.find((m) => m.id === 'ayah-3-start')?.ms).toBe(1_500);
  });

  it('respects a rule on which neighbours may meet', () => {
    const near = [word(1, 1, 0, 400), word(2, 1, 450, 900)];

    expect(closeGaps(wordMarkers(near), GAP_CLOSE_MS, () => false).count).toBe(0);
  });
});

describe('unitAt', () => {
  it('finds the unit under a time, or none in a pause', () => {
    const markers = wordMarkers(WORDS);

    expect(unitAt(markers, 450)).toBe(2);
    expect(unitAt(markers, 1_200)).toBeNull();
  });
});

describe('normalizeArabic', () => {
  it('ignores tashkeel, Quranic marks, tatweel and alef forms', () => {
    expect(normalizeArabic('ٱلْحَمْدُ لِلَّهِ')).toBe(normalizeArabic('الحمد لله'));
    expect(normalizeArabic('أَنْهَـٰرُ')).toBe('انهر');
  });
});
