/**
 * Recitation timestamp editing contracts.
 *
 * The audio file itself is never modified by this feature — only the millisecond
 * boundaries that say where each ayah starts and ends inside it.
 *
 * NOTE: the portal save/load contract is not confirmed yet (see `AudioTimestampsService`).
 * These shapes mirror the ayah timing JSON the existing `POST /portal/timing/upload/`
 * flow produces, which is the only timestamp format currently in the system.
 */

/** One ayah's bounds inside a surah recording. */
export interface AyahTimestamp {
  ayah: number;
  start_ms: number;
  end_ms: number;
}

/** Where the recitation itself begins and ends (excludes leading/trailing silence). */
export interface SurahBounds {
  start_ms: number;
  end_ms: number;
}

/** Everything the editor loads for a single track. */
export interface TrackTimestamps {
  track_id: number;
  surah_number: number;
  /** Null when the timing file carries ayah bounds only. */
  surah: SurahBounds | null;
  ayahs: AyahTimestamp[];
}

/** Marker levels the editor can draw. `word` is deferred to a follow-up. */
export type MarkerKind = 'surah-start' | 'surah-end' | 'ayah-start' | 'ayah-end';

/**
 * A single draggable boundary. The editor flattens `TrackTimestamps` into this list
 * so the canvas has one uniform thing to draw and hit-test, then folds it back on save.
 */
export interface EditorMarker {
  /** Stable within a session: `surah-start`, `ayah-4-start`, … */
  id: string;
  kind: MarkerKind;
  /** Null for the two surah bounds. */
  ayah: number | null;
  ms: number;
  /** Value as loaded, kept so the UI can show accumulated drift and detect dirtiness. */
  originalMs: number;
}

/** A rule violation found by `validateMarkers` — surfaced before save, never auto-fixed. */
export interface MarkerIssue {
  /** The boundary to fix. */
  markerId: string;
  reason: 'out-of-range' | 'end-before-start' | 'zero-length' | 'overlap';
  /** Ayah the boundary belongs to; null for the two surah bounds. */
  ayah: number | null;
  /** Where the boundary sits. */
  ms: number;
  /**
   * The time it is at odds with: the range's start (`end-before-start`, `zero-length`), the
   * previous ayah's end (`overlap`), or the audio edge it lies beyond (`out-of-range`).
   */
  otherMs: number;
  /** For `overlap`: the ayah whose end the boundary starts before. */
  previousAyah?: number;
}

/** Review state of one timed ayah (set in the review editor; not published). */
export type ReviewStatus = 'unreviewed' | 'approved' | 'flagged';

/** One ayah of the surah, timed or not, as the review editor works on it. */
export interface TimingAyah {
  ayahKey: string;
  number: number;
  /** Uthmani text; empty when the backend has no Quran text for it. */
  text: string;
  startMs: number | null;
  endMs: number | null;
  /** Null for an untimed ayah. */
  reviewStatus: ReviewStatus | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

/** `GET /portal/recitation-tracks/{id}/timings/`, mapped. */
export interface TrackTimings {
  trackId: number;
  assetId: number;
  qualityId: number;
  surahNumber: number;
  durationMs: number | null;
  /** Fingerprint of the timings; sent back on save so a stale edit is refused. */
  revision: string;
  ayahs: TimingAyah[];
}

/** One saved boundary pair. */
export interface TimingRowIn {
  ayahKey: string;
  startMs: number;
  endMs: number;
}

export type ReviewUpdate = Pick<
  TimingAyah,
  'ayahKey' | 'reviewStatus' | 'reviewedBy' | 'reviewedAt'
>;

export interface ReviewResult {
  ayahs: ReviewUpdate[];
  reviewedCount: number;
  timedCount: number;
}

/** One row of the review editor: the ayah with its live (edited) times and its suspect hint. */
export interface AyahReviewRow {
  ayah: TimingAyah;
  /** Highest suspect severity, 0 when none. */
  severity: number;
  /** Reasons, most severe first (keys of `ADMIN.AUDIO.TIMESTAMPS.SUSPECT`). */
  reasons: { reason: string; edge: 'start' | 'end' | null }[];
  /** Suspect at the current sensitivity and not yet approved. */
  suspect: boolean;
}

export type AyahListFilter = 'all' | 'suspects' | 'unreviewed' | 'flagged';
