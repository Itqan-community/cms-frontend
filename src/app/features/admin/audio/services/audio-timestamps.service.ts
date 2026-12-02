import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { callerShowsErrors } from '../../../../core/interceptors/caller-shows-errors.context';
import type {
  ReviewResult,
  ReviewStatus,
  TimingAyah,
  TimingRowIn,
  TrackTimings,
} from '../models/audio-timestamps.models';

interface TrackTimingAyahOut {
  ayah_key: string;
  number: number;
  text: string;
  start_ms: number | null;
  end_ms: number | null;
  review_status: ReviewStatus | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
}

interface TrackTimingsOut {
  track_id: number;
  asset_id: number;
  quality_id: number;
  surah_number: number;
  duration_ms: number | null;
  revision: string;
  ayahs: TrackTimingAyahOut[];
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
  | 'overlap';

/** 400 `validation_error` with the ayahs the server refused and why. */
export class TimingsInvalidError extends Error {
  constructor(readonly issues: { ayahKey: string; code: TimingIssueCode }[]) {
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
    rows: TimingRowIn[]
  ): Observable<TrackTimings & { changed: string[] }> {
    const body = {
      revision,
      ayahs: rows.map((r) => ({ ayah_key: r.ayahKey, start_ms: r.startMs, end_ms: r.endMs })),
    };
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

  setReview(trackId: number, ayahKeys: string[], status: ReviewStatus): Observable<ReviewResult> {
    return this.http
      .post<TrackTimingsReviewOut>(
        `${this.timingsUrl(trackId)}review/`,
        { ayah_keys: ayahKeys, status },
        { context: callerShowsErrors() }
      )
      .pipe(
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
    (item): item is { ayah_key: string; code: TimingIssueCode } =>
      typeof item?.ayah_key === 'string' && typeof item?.code === 'string'
  );
  return issues.length > 0 && issues.length === body.extra.length
    ? new TimingsInvalidError(issues.map((i) => ({ ayahKey: i.ayah_key, code: i.code })))
    : null;
}

function asConflict(error: unknown): TimingsConflictError | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  const body = error.error as { error_name?: string; extra?: { revision?: string } } | null;
  return body?.error_name === 'timings_conflict'
    ? new TimingsConflictError(body.extra?.revision ?? '')
    : null;
}
