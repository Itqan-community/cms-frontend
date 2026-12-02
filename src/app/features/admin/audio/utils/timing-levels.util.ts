import type {
  EditorMarker,
  SentenceRowIn,
  TimingSentence,
  TimingWord,
  WordRowIn,
} from '../models/audio-timestamps.models';
import { MIN_MARKER_GAP_MS, buildMarkers } from './timestamp-markers.util';

/**
 * Sentence and word levels reuse the ayah marker machinery (joints, nudges, fences, undo) by
 * numbering their units 1..n in recitation order: unit `i` is drawn by `ayah-{i}-start` /
 * `ayah-{i}-end`. These helpers convert between the units and those markers.
 */

/** "Close tiny gaps" closes gaps shorter than this. */
export const GAP_CLOSE_MS = 250;

/** Words sorted as recited: by ayah, then by place in the ayah's recited sequence. */
export function sortWords(words: readonly TimingWord[]): TimingWord[] {
  return [...words].sort((a, b) => a.ayahNumber - b.ayahNumber || a.order - b.order);
}

/** Markers for words already in recitation order; labelled `ayah:order`. */
export function wordMarkers(words: readonly TimingWord[]): EditorMarker[] {
  return labelled(
    buildMarkers({
      track_id: 0,
      surah_number: 0,
      surah: null,
      ayahs: words.map((w, i) => ({ ayah: i + 1, start_ms: w.startMs, end_ms: w.endMs })),
    }),
    (unit) => `${words[unit - 1].ayahNumber}:${words[unit - 1].order}`
  );
}

/** Words whose start or end moved, as the save sends them. */
export function changedWordRows(
  words: readonly TimingWord[],
  markers: readonly EditorMarker[]
): WordRowIn[] {
  const byId = new Map(markers.map((m) => [m.id, m.ms]));
  const rows: WordRowIn[] = [];
  words.forEach((w, i) => {
    const startMs = byId.get(`ayah-${i + 1}-start`) ?? w.startMs;
    const endMs = byId.get(`ayah-${i + 1}-end`) ?? w.endMs;
    if (startMs !== w.startMs || endMs !== w.endMs) {
      rows.push({ ayahKey: w.ayahKey, order: w.order, startMs, endMs });
    }
  });
  return rows;
}

/** Words with their edited times. */
export function wordsFromMarkers(
  words: readonly TimingWord[],
  markers: readonly EditorMarker[]
): TimingWord[] {
  const byId = new Map(markers.map((m) => [m.id, m.ms]));
  return words.map((w, i) => ({
    ...w,
    startMs: byId.get(`ayah-${i + 1}-start`) ?? w.startMs,
    endMs: byId.get(`ayah-${i + 1}-end`) ?? w.endMs,
  }));
}

/**
 * Markers for the current sentences. A sentence still matching a loaded one (`origin`) keeps
 * that one's times as `originalMs`; a split or merged sentence measures drift from itself.
 */
export function sentenceMarkers(
  units: readonly TimingSentence[],
  loaded: readonly TimingSentence[]
): EditorMarker[] {
  const loadedByIndex = new Map(loaded.map((s) => [s.index, s]));
  const markers = buildMarkers({
    track_id: 0,
    surah_number: 0,
    surah: null,
    ayahs: units.map((s, i) => ({ ayah: i + 1, start_ms: s.startMs, end_ms: s.endMs })),
  }).map((m) => {
    const origin = m.ayah != null ? units[m.ayah - 1]?.origin : null;
    const original = origin != null ? loadedByIndex.get(origin) : null;
    if (!original) return m;
    return { ...m, originalMs: m.kind === 'ayah-start' ? original.startMs : original.endMs };
  });
  return labelled(markers, (unit) => String(unit));
}

/** Sentences with the times their markers now hold. */
export function sentencesFromMarkers(
  units: readonly TimingSentence[],
  markers: readonly EditorMarker[]
): TimingSentence[] {
  const byId = new Map(markers.map((m) => [m.id, m.ms]));
  return units.map((s, i) => ({
    ...s,
    startMs: byId.get(`ayah-${i + 1}-start`) ?? s.startMs,
    endMs: byId.get(`ayah-${i + 1}-end`) ?? s.endMs,
  }));
}

/** True when the sentences differ from what was loaded (times, count or text). */
export function sentencesChanged(
  units: readonly TimingSentence[],
  loaded: readonly TimingSentence[]
): boolean {
  if (units.length !== loaded.length) return true;
  return units.some((s, i) => {
    const o = loaded[i];
    return s.startMs !== o.startMs || s.endMs !== o.endMs || s.text !== o.text;
  });
}

/** The full list the save sends when any sentence changed. */
export function sentenceRows(units: readonly TimingSentence[]): SentenceRowIn[] {
  return units.map((s) => ({
    startAyah: s.startAyah,
    endAyah: s.endAyah,
    startMs: s.startMs,
    endMs: s.endMs,
    text: s.text,
  }));
}

/**
 * Splits sentence `index` (1-based) at `atMs`. Its words are divided by time when the track
 * has word timings; without them the first part keeps the text. Null when `atMs` is not at
 * least the marker fence inside the sentence.
 */
export function splitSentence(
  units: readonly TimingSentence[],
  index: number,
  atMs: number,
  words: readonly TimingWord[],
  ayahAt: (ms: number) => number | null = () => null
): TimingSentence[] | null {
  const target = units[index - 1];
  if (!target) return null;
  const at = Math.round(atMs);
  if (at - target.startMs < MIN_MARKER_GAP_MS || target.endMs - at < MIN_MARKER_GAP_MS) {
    return null;
  }

  // Each word belongs to exactly one sentence, by its midpoint (half-open), so a word cut by an
  // earlier split still lands on one side of the next one.
  const inside = words.filter((w) => {
    const mid = (w.startMs + w.endMs) / 2;
    return mid >= target.startMs && mid < target.endMs;
  });
  const beforeWords = inside.filter((w) => (w.startMs + w.endMs) / 2 < at);
  const afterWords = inside.filter((w) => (w.startMs + w.endMs) / 2 >= at);
  const firstText = inside.length > 0 ? beforeWords.map((w) => w.text).join(' ') : target.text;
  const secondText = inside.length > 0 ? afterWords.map((w) => w.text).join(' ') : '';

  // Each half covers the ayahs of its own words, or of its side of the cut.
  const within = (ayah: number | null | undefined, fallback: number) =>
    ayah == null ? fallback : Math.min(target.endAyah, Math.max(target.startAyah, ayah));
  const firstEndAyah = within(
    beforeWords.length > 0 ? beforeWords[beforeWords.length - 1].ayahNumber : ayahAt(at - 1),
    target.endAyah
  );
  const secondStartAyah = within(
    afterWords.length > 0 ? afterWords[0].ayahNumber : ayahAt(at),
    target.startAyah
  );

  const first: TimingSentence = {
    ...target,
    endAyah: Math.max(target.startAyah, firstEndAyah),
    endMs: at,
    text: firstText,
    confidence: null,
    origin: null,
  };
  const second: TimingSentence = {
    ...target,
    startAyah: Math.min(target.endAyah, secondStartAyah),
    startMs: at,
    text: secondText,
    confidence: null,
    origin: null,
  };
  return renumber([...units.slice(0, index - 1), first, second, ...units.slice(index)]);
}

/** Merges sentence `index` (1-based) with the one after it; null when it is the last. */
export function mergeSentences(
  units: readonly TimingSentence[],
  index: number
): TimingSentence[] | null {
  const a = units[index - 1];
  const b = units[index];
  if (!a || !b) return null;
  const merged: TimingSentence = {
    ...a,
    endAyah: Math.max(a.endAyah, b.endAyah),
    startAyah: Math.min(a.startAyah, b.startAyah),
    endMs: b.endMs,
    text: [a.text, b.text].filter(Boolean).join(' '),
    confidence: null,
    repetitionType: a.repetitionType || b.repetitionType,
    origin: null,
  };
  return renumber([...units.slice(0, index - 1), merged, ...units.slice(index + 1)]);
}

/**
 * Closes every gap shorter than `maxGapMs` between unit `i`'s end and unit `i + 1`'s start by
 * moving both to the midpoint. `mayMeet(i)` can forbid a pair (words of different ayahs).
 */
export function closeGaps(
  markers: readonly EditorMarker[],
  maxGapMs: number,
  mayMeet: (unit: number) => boolean = () => true
): { markers: EditorMarker[]; count: number } {
  const byId = new Map(markers.map((m) => [m.id, m]));
  const moved = new Map<string, number>();
  let count = 0;
  for (const end of markers) {
    if (end.kind !== 'ayah-end' || end.ayah == null) continue;
    const start = byId.get(`ayah-${end.ayah + 1}-start`);
    if (!start) continue;
    const gap = start.ms - end.ms;
    if (gap <= 0 || gap >= maxGapMs || !mayMeet(end.ayah)) continue;
    const mid = Math.round((end.ms + start.ms) / 2);
    moved.set(end.id, mid);
    moved.set(start.id, mid);
    count++;
  }
  return {
    markers: markers.map((m) => (moved.has(m.id) ? { ...m, ms: moved.get(m.id)! } : m)),
    count,
  };
}

/** The unit (1-based) whose [start, end] holds `ms`, or null in a pause. */
export function unitAt(markers: readonly EditorMarker[], ms: number): number | null {
  const ends = new Map<number, number>();
  for (const m of markers) if (m.kind === 'ayah-end' && m.ayah != null) ends.set(m.ayah, m.ms);
  for (const m of markers) {
    if (m.kind !== 'ayah-start' || m.ayah == null) continue;
    const end = ends.get(m.ayah);
    if (end != null && ms >= m.ms && ms <= end) return m.ayah;
  }
  return null;
}

// Tashkeel and Quranic annotation marks, superscript alef, tatweel.
const ARABIC_MARKS = /[ً-ٰٟۖ-ۭـ]/g;

/** Arabic text reduced for searching: no marks or tatweel, one form of alef and ya. */
export function normalizeArabic(text: string): string {
  return text
    .replace(ARABIC_MARKS, '')
    .replace(/[ٱآأإ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function renumber(units: TimingSentence[]): TimingSentence[] {
  return units.map((s, i) => ({ ...s, index: i + 1 }));
}

function labelled(markers: EditorMarker[], label: (unit: number) => string): EditorMarker[] {
  return markers.map((m) => (m.ayah != null ? { ...m, label: label(m.ayah) } : m));
}
