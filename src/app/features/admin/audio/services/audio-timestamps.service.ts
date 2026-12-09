import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { callerShowsErrors } from '../../../../core/interceptors/caller-shows-errors.context';
import type {
  ReviewResult,
  ReviewStatus,
  SentenceRowIn,
  TimingAyah,
  TimingLevel,
  TimingRowIn,
  TimingSentence,
  TimingWord,
  TrackIssue,
  TrackIssueStatus,
  TrackTimings,
  WordRowIn,
} from '../models/audio-timestamps.models';

interface TrackIssueGroupOut {
  ayah_key: string;
  ayah: number;
  issues: {
    id: number;
    description: string;
    status: TrackIssueStatus;
    created_at: string;
    source_app: { name: string; slug: string } | null;
  }[];
}

interface TrackTimingAyahOut {
  ayah_key: string;
  number: number;
  text: string;
  start_ms: number | null;
  end_ms: number | null;
  review_status: ReviewStatus | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  confidence?: number | null;
}

interface TrackTimingWordOut {
  ayah_key: string;
  order: number;
  position: number | null;
  text: string;
  start_ms: number;
  end_ms: number;
  confidence: number | null;
  repetition_type: string;
}

interface TrackTimingSentenceOut {
  index: number;
  start_ayah: number;
  end_ayah: number;
  text: string;
  start_ms: number;
  end_ms: number;
  confidence: number | null;
  repetition_type: string;
}

interface TrackTimingsOut {
  track_id: number;
  asset_id: number;
  quality_id: number;
  surah_number: number;
  duration_ms: number | null;
  revision: string;
  ayahs: TrackTimingAyahOut[];
  levels?: TimingLevel[];
  words?: TrackTimingWordOut[];
  sentences?: TrackTimingSentenceOut[];
}

interface TrackTimingsReviewOut {
  ayahs: Pick<TrackTimingAyahOut, 'ayah_key' | 'review_status' | 'reviewed_by' | 'reviewed_at'>[];
  reviewed_count: number;
  timed_count: number;
}

/** 409 `timings_conflict`: someone saved this track since it was loaded. */
export class TimingsConflictError extends Error {
  constructor(readonly revision: string) {
    super('timings conflict');
  }
}

export type TimingIssueCode =
  | 'ayah_not_in_surah'
  | 'duplicate_ayah'
  | 'start_not_before_end'
  | 'end_after_track'
  | 'overlap'
  | 'word_not_found'
  | 'duplicate_word'
  | 'word_start_not_before_end'
  | 'word_end_after_track'
  | 'word_overlap'
  | 'word_outside_ayah'
  | 'sentence_start_not_before_end'
  | 'sentence_end_after_track'
  | 'sentence_overlap'
  | 'sentence_ayahs_invalid';

/** One refused unit: its ayah, why, and for a word or sentence which one. */
export interface TimingIssue {
  ayahKey: string;
  code: TimingIssueCode;
  level?: TimingLevel;
  order?: number;
  index?: number;
}

/** 400 `validation_error` with the units the server refused and why. */
export class TimingsInvalidError extends Error {
  constructor(readonly issues: TimingIssue[]) {
    super('timings invalid');
  }
}

/**
 * The timing review editor's API: one track's ayah timings, read and saved through the portal
 * (`/portal/recitation-tracks/{id}/timings/`), and their review state. Every call shows its own
 * errors, so the global toast stays quiet.
 */
@Injectable({ providedIn: 'root' })
export class AudioTimestampsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.ADMIN_API_BASE_URL}/recitation-tracks`;

  loadTrackTimings(trackId: number): Observable<TrackTimings> {
    return this.http
      .get<TrackTimingsOut>(this.timingsUrl(trackId), { context: callerShowsErrors() })
      .pipe(map(toTrackTimings));
  }

  saveTrackTimings(
    trackId: number,
    revision: string,
    rows: TimingRowIn[],
    finer: { words?: WordRowIn[]; sentences?: SentenceRowIn[] | null } = {}
  ): Observable<TrackTimings & { changed: string[] }> {
    const body: Record<string, unknown> = {
      revision,
      ayahs: rows.map((r) => ({ ayah_key: r.ayahKey, start_ms: r.startMs, end_ms: r.endMs })),
    };
    if (finer.words?.length) {
      body['words'] = finer.words.map((w) => ({
        ayah_key: w.ayahKey,
        order: w.order,
        start_ms: w.startMs,
        end_ms: w.endMs,
      }));
    }
    // Sentences go as the whole list: a split or merge renumbers them.
    if (finer.sentences) {
      body['sentences'] = finer.sentences.map((s) => ({
        start_ayah: s.startAyah,
        end_ayah: s.endAyah,
        start_ms: s.startMs,
        end_ms: s.endMs,
        text: s.text,
      }));
    }
    return this.http
      .put<TrackTimingsOut & { changed: string[] }>(this.timingsUrl(trackId), body, {
        context: callerShowsErrors(),
      })
      .pipe(
        map((out) => ({ ...toTrackTimings(out), changed: out.changed })),
        catchError((error: unknown) =>
          throwError(() => asConflict(error) ?? asInvalid(error) ?? error)
        )
      );
  }

  /**
   * Sets review state. `revision` is the one the reviewer read: if the timings changed since,
   * the server refuses with 409 (`TimingsConflictError`), so an approval covers what was seen.
   */
  setReview(
    trackId: number,
    ayahKeys: string[],
    status: ReviewStatus,
    revision?: string
  ): Observable<ReviewResult> {
    const body: Record<string, unknown> = { ayah_keys: ayahKeys, status };
    if (revision) body['revision'] = revision;
    return this.http
      .post<TrackTimingsReviewOut>(`${this.timingsUrl(trackId)}review/`, body, {
        context: callerShowsErrors(),
      })
      .pipe(
        catchError((error: unknown) => throwError(() => asConflict(error) ?? error)),
        map((out) => ({
          ayahs: out.ayahs.map((a) => ({
            ayahKey: a.ayah_key,
            reviewStatus: a.review_status,
            reviewedBy: a.reviewed_by,
            reviewedAt: a.reviewed_at,
          })),
          reviewedCount: out.reviewed_count,
          timedCount: out.timed_count,
        }))
      );
  }

  /** The open issue reports on the track's surah, by ayah key (oldest first per ayah). */
  listIssues(trackId: number): Observable<Map<string, TrackIssue[]>> {
    return this.http
      .get<TrackIssueGroupOut[]>(`${this.baseUrl}/${trackId}/issues/`, {
        context: callerShowsErrors(),
      })
      .pipe(
        map(
          (groups) =>
            new Map(
              groups.map((group) => [
                group.ayah_key,
                group.issues.map((issue) => ({
                  id: issue.id,
                  description: issue.description,
                  status: issue.status,
                  createdAt: issue.created_at,
                  sourceApp: issue.source_app?.name ?? null,
                })),
              ])
            )
        )
      );
  }

  private timingsUrl(trackId: number): string {
    return `${this.baseUrl}/${trackId}/timings/`;
  }
}

function toTrackTimings(out: TrackTimingsOut): TrackTimings {
  return {
    trackId: out.track_id,
    assetId: out.asset_id,
    qualityId: out.quality_id,
    surahNumber: out.surah_number,
    durationMs: out.duration_ms,
    revision: out.revision,
    ayahs: out.ayahs.map(toTimingAyah),
    levels: out.levels ?? (out.ayahs.some((a) => a.start_ms != null) ? ['ayah'] : []),
    words: (out.words ?? []).map(toTimingWord),
    sentences: (out.sentences ?? []).map(toTimingSentence),
  };
}

function toTimingWord(w: TrackTimingWordOut): TimingWord {
  return {
    ayahKey: w.ayah_key,
    ayahNumber: Number(w.ayah_key.split(':')[1]),
    order: w.order,
    position: w.position,
    text: w.text,
    startMs: w.start_ms,
    endMs: w.end_ms,
    confidence: w.confidence,
    repetitionType: w.repetition_type ?? '',
  };
}

function toTimingSentence(s: TrackTimingSentenceOut): TimingSentence {
  return {
    index: s.index,
    startAyah: s.start_ayah,
    endAyah: s.end_ayah,
    text: s.text,
    startMs: s.start_ms,
    endMs: s.end_ms,
    confidence: s.confidence,
    repetitionType: s.repetition_type ?? '',
  };
}

function toTimingAyah(a: TrackTimingAyahOut): TimingAyah {
  return {
    ayahKey: a.ayah_key,
    number: a.number,
    text: a.text,
    startMs: a.start_ms,
    endMs: a.end_ms,
    reviewStatus: a.review_status,
    reviewedBy: a.reviewed_by,
    reviewedAt: a.reviewed_at,
    confidence: a.confidence ?? null,
  };
}

/**
 * The per-ayah list the save validation sends. A schema-level 400 (pydantic's own error list)
 * has no `ayah_key`s and passes through untouched.
 */
function asInvalid(error: unknown): TimingsInvalidError | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return null;
  const body = error.error as { error_name?: string; extra?: unknown } | null;
  if (body?.error_name !== 'validation_error' || !Array.isArray(body.extra)) return null;
  const issues = body.extra.filter(
    (
      item
    ): item is {
      ayah_key: string;
      code: TimingIssueCode;
      level?: TimingLevel;
      order?: number;
      index?: number;
    } => typeof item?.ayah_key === 'string' && typeof item?.code === 'string'
  );
  return issues.length > 0 && issues.length === body.extra.length
    ? new TimingsInvalidError(
        issues.map((i) => ({
          ayahKey: i.ayah_key,
          code: i.code,
          ...(i.level ? { level: i.level } : {}),
          ...(i.order != null ? { order: i.order } : {}),
          ...(i.index != null ? { index: i.index } : {}),
        }))
      )
    : null;
}

function asConflict(error: unknown): TimingsConflictError | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  const body = error.error as { error_name?: string; extra?: { revision?: string } } | null;
  return body?.error_name === 'timings_conflict'
    ? new TimingsConflictError(body.extra?.revision ?? '')
    : null;
}
