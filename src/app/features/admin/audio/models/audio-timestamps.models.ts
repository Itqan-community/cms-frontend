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
  /** Handle text when it is not the ayah number (`2:3` for a word, `12` for a sentence). */
  label?: string;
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
  /** 0..1 from the aligner (Munajjam `similarity`); null when the upload carried none. */
  confidence?: number | null;
}

/** How fine a timing is: per ayah, per sentence (breath group) or per word. */
export type TimingLevel = 'ayah' | 'sentence' | 'word';

/** One recited word. Repetitions (the reciter going back) are words of their own. */
export interface TimingWord {
  ayahKey: string;
  ayahNumber: number;
  /** 1-based place in the recited sequence of its ayah, repetitions included. */
  order: number;
  /** 1-based word of the ayah's text; null when unknown. */
  position: number | null;
  text: string;
  startMs: number;
  endMs: number;
  confidence: number | null;
  /** `''` when not a repetition, else e.g. `waqf_ibtida`, `verse_retake`. */
  repetitionType: string;
}

/** One sentence (breath group): a stretch recited in one breath. */
export interface TimingSentence {
  /** 1-based order in the track. */
  index: number;
  startAyah: number;
  endAyah: number;
  text: string;
  startMs: number;
  endMs: number;
  confidence: number | null;
  repetitionType: string;
  /**
   * Client-only: the `index` of the loaded sentence this one still is; null once it was split
   * or merged (it then has no loaded times to drift from or reset to).
   */
  origin?: number | null;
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
  /** Levels the track has, coarsest first. */
  levels?: TimingLevel[];
  words?: TimingWord[];
  sentences?: TimingSentence[];
}

/** A changed word on save. */
export interface WordRowIn {
  ayahKey: string;
  order: number;
  startMs: number;
  endMs: number;
}

/** One sentence of the full list sent on save when any sentence changed. */
export interface SentenceRowIn {
  startAyah: number;
  endAyah: number;
  startMs: number;
  endMs: number;
  text: string;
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
  /** Open issue reports on the ayah (pending / under review); 0 or absent when none. */
  openIssues?: number;
}

/** Issue report statuses; only pending and under review are open. */
export type TrackIssueStatus = 'pending' | 'under_review' | 'resolved' | 'dismissed';

/** An open issue report on one ayah of the track's surah. */
export interface TrackIssue {
  id: number;
  description: string;
  status: TrackIssueStatus;
  createdAt: string;
  /** The app that sent it on behalf of one of its users; null for a report made on Fanar. */
  sourceApp: string | null;
}

export type AyahListFilter = 'all' | 'suspects' | 'unreviewed' | 'flagged' | 'issues';

/** A stretch the reciter went back over, as the review drawer and R / Shift+R list it. */
export interface RepetitionRow {
  ayahKey: string;
  text: string;
  /** `waqf_ibtida`, `verse_retake`, … */
  type: string;
  startMs: number;
  endMs: number;
}
