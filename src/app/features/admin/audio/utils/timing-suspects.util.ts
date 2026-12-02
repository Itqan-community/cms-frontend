import type { MarkerIssue, TimingAyah } from '../models/audio-timestamps.models';
import type { WaveformPeaks } from './waveform-peaks.util';

/**
 * Hints for the timing reviewer: ayahs whose timing *may* need a look. Nothing here is an
 * aligner confidence (we have none); it reads the waveform, the boundaries and the ayah text,
 * so the wording in the UI is always "may need a look", never "wrong".
 */

export type SuspectReason =
  | 'invalid'
  | 'edge-in-sound'
  | 'duration-outlier'
  | 'too-short'
  | 'long-gap'
  // Set by the editor from the aligner's own confidence, not detected here.
  | 'low-confidence';

export interface SuspectFinding {
  reason: SuspectReason;
  edge: 'start' | 'end' | null;
  /** 0…1. */
  severity: number;
}

export interface AyahSuspicion {
  ayahKey: string;
  severity: number;
  findings: SuspectFinding[];
}

export interface LoudnessProfile {
  floor: number;
  speech: number;
}

export type Sensitivity = 'low' | 'medium' | 'high';

export const SENSITIVITY: Record<Sensitivity, number> = { low: 0.8, medium: 0.6, high: 0.4 };

const EDGE_WINDOW_MS = 40;
const TRACK_EDGE_SLACK_MS = 200;
const TOO_SHORT_MS = 400;
const TOO_SHORT_SEVERITY = 0.9;
const LONG_GAP_MS = 3_000;
const LONG_GAP_SEVERITY = 0.5;
const MIN_TIMED_FOR_DURATION = 5;
const DURATION_FREE_RATIO = 1.6;
const PROFILE_WINDOW_MS = 100;

// U+0621–U+064A without U+0640 (tatweel, a stretch mark, not a letter), plus alef wasla.
const ARABIC_LETTER = /[\u0621-\u063F\u0641-\u064A\u0671]/g;
const ARABIC_MARKS = /[ً-ٰٟۖ-ۭ]/g;

/** Letters of an ayah, without tashkeel and Quranic marks — the length the recitation scales with. */
export function arabicLetterCount(text: string): number {
  return text.replace(ARABIC_MARKS, '').match(ARABIC_LETTER)?.length ?? 0;
}

/** Silence floor and speech level of a track: 20th / 60th percentile of 100 ms window means. */
export function loudnessProfile(peaks: WaveformPeaks): LoudnessProfile {
  const perWindow = Math.max(1, Math.round((peaks.resolution * PROFILE_WINDOW_MS) / 1_000));
  const buckets = peaks.data.length / 2;
  const means: number[] = [];
  for (let first = 0; first < buckets; first += perWindow) {
    means.push(meanAmplitude(peaks, first, Math.min(first + perWindow, buckets)));
  }
  means.sort((a, b) => a - b);
  return { floor: percentile(means, 0.2), speech: percentile(means, 0.6) };
}

/** Is the ayah suspect at this threshold? `invalid` always is. */
export function isSuspect(suspicion: AyahSuspicion | undefined, threshold: number): boolean {
  if (!suspicion) return false;
  return suspicion.findings.some((f) => f.reason === 'invalid') || suspicion.severity >= threshold;
}

/**
 * Findings for every timed ayah. `issues` are `validateMarkers` results (marker ids like
 * `ayah-4-start`); peaks may be null (no waveform yet), which only skips the sound check.
 */
export function detectSuspects(
  ayahs: readonly TimingAyah[],
  issues: readonly MarkerIssue[],
  peaks: WaveformPeaks | null,
  durationMs: number | null,
  /** Pass a cached profile; computing one scans the whole track. */
  profileOverride?: LoudnessProfile | null
): Map<string, AyahSuspicion> {
  const timed = ayahs.filter(
    (a): a is TimingAyah & { startMs: number; endMs: number } =>
      a.startMs != null && a.endMs != null
  );
  const profile = profileOverride ?? (peaks ? loudnessProfile(peaks) : null);
  const median = medianRate(timed);
  const invalid = invalidAyahs(issues);
  const result = new Map<string, AyahSuspicion>();

  timed.forEach((ayah, index) => {
    const findings: SuspectFinding[] = [];
    const edge = invalid.get(ayah.number);
    if (edge !== undefined) findings.push({ reason: 'invalid', edge, severity: 1 });

    if (peaks && profile) {
      const skipStart = index === 0 && ayah.startMs <= TRACK_EDGE_SLACK_MS;
      const skipEnd =
        index === timed.length - 1 &&
        durationMs != null &&
        durationMs - ayah.endMs <= TRACK_EDGE_SLACK_MS;
      if (!skipStart) pushEdge(findings, 'start', edgeSeverity(peaks, ayah.startMs, profile));
      if (!skipEnd) pushEdge(findings, 'end', edgeSeverity(peaks, ayah.endMs, profile));
    }

    const length = ayah.endMs - ayah.startMs;
    if (length < TOO_SHORT_MS) {
      findings.push({ reason: 'too-short', edge: null, severity: TOO_SHORT_SEVERITY });
    }

    const letters = arabicLetterCount(ayah.text);
    if (median != null && letters > 0 && length > 0) {
      const severity = clamp01(
        (Math.abs(Math.log(length / letters / median)) - Math.log(DURATION_FREE_RATIO)) /
          Math.log(2)
      );
      if (severity > 0) findings.push({ reason: 'duration-outlier', edge: null, severity });
    }

    const previous = timed[index - 1];
    if (previous && ayah.startMs - previous.endMs > LONG_GAP_MS) {
      findings.push({ reason: 'long-gap', edge: 'start', severity: LONG_GAP_SEVERITY });
    }

    if (findings.length > 0) {
      result.set(ayah.ayahKey, {
        ayahKey: ayah.ayahKey,
        severity: Math.max(...findings.map((f) => f.severity)),
        findings: findings.sort((a, b) => b.severity - a.severity),
      });
    }
  });

  return result;
}

function pushEdge(findings: SuspectFinding[], edge: 'start' | 'end', severity: number): void {
  if (severity > 0) findings.push({ reason: 'edge-in-sound', edge, severity });
}

function edgeSeverity(peaks: WaveformPeaks, ms: number, profile: LoudnessProfile): number {
  if (profile.speech <= profile.floor) return 0;
  const toBucket = (t: number) => Math.round((t * peaks.resolution) / 1_000);
  const buckets = peaks.data.length / 2;
  const first = Math.max(0, toBucket(ms - EDGE_WINDOW_MS));
  const last = Math.min(buckets, toBucket(ms + EDGE_WINDOW_MS) + 1);
  if (last <= first) return 0;
  return clamp01(
    (meanAmplitude(peaks, first, last) - profile.floor) / (profile.speech - profile.floor)
  );
}

function meanAmplitude(peaks: WaveformPeaks, first: number, last: number): number {
  let sum = 0;
  for (let b = first; b < last; b++) {
    sum += Math.max(Math.abs(peaks.data[2 * b]), Math.abs(peaks.data[2 * b + 1]));
  }
  return last > first ? sum / (last - first) : 0;
}

/** Median ms per letter over the surah's timed ayahs, or null with too few to compare. */
function medianRate(
  timed: readonly { text: string; startMs: number; endMs: number }[]
): number | null {
  const rates = timed
    .map((a) => ({ letters: arabicLetterCount(a.text), length: a.endMs - a.startMs }))
    .filter((r) => r.letters > 0 && r.length > 0)
    .map((r) => r.length / r.letters)
    .sort((a, b) => a - b);
  if (rates.length < MIN_TIMED_FOR_DURATION) return null;
  return percentile(rates, 0.5);
}

/** Ayah number → which edge a validation issue points at. */
function invalidAyahs(issues: readonly MarkerIssue[]): Map<number, 'start' | 'end' | null> {
  const map = new Map<number, 'start' | 'end' | null>();
  for (const issue of issues) {
    const match = /^ayah-(\d+)-(start|end)$/.exec(issue.markerId);
    if (match) map.set(Number(match[1]), match[2] as 'start' | 'end');
  }
  return map;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
