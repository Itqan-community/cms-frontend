import { HttpClient, HttpEventType, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, filter, map, tap } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { callerShowsErrors } from '../../../../core/interceptors/caller-shows-errors.context';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import type {
  RecitationQualityGenerateLowerIn,
  RecitationQualityGenerateLowerOut,
  RecitationQualityOut,
  RecitationQualityWriteIn,
} from '../models/recitation-qualities.models';
import type {
  RecitationPendingChanges,
  RecitationSurahChange,
  RecitationChangeReviewIn,
  RecitationVersion,
  RecitationVersionCreateIn,
  RecitationQualityUnpublishIn,
  RecitationVersionPublishIn,
  RecitationVersionTextIn,
} from '../models/recitation-versions.models';
import type {
  RecitationTimingDeleteOut,
  RecitationTimingUploadOut,
} from '../models/recitation-timings.models';
import type {
  RecitationSurahTrackListItem,
  RecitationTrackDeleteTracksIn,
  RecitationTrackGenerateQualitiesIn,
  RecitationTrackGenerateQualitiesOut,
  RecitationTrackOut,
  RecitationTrackUploadAbortIn,
  RecitationTrackUploadAbortOut,
  RecitationTrackUploadFinishIn,
  RecitationTrackUploadFinishOut,
  RecitationTrackUploadSignPartIn,
  RecitationTrackUploadSignPartOut,
  RecitationTrackUploadStartIn,
  RecitationTrackUploadStartOut,
  RecitationTrackValidateUploadIn,
  RecitationTrackValidateUploadOut,
} from '../models/recitation-tracks.models';
import {
  NamedId,
  RecitationDetails,
  RecitationFormValue,
  RecitationGenerationDefaultsIn,
  RecitationListFilters,
  RecitationsListResponse,
} from '../models/recitations.models';

@Injectable({ providedIn: 'root' })
export class RecitationsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.ADMIN_API_BASE_URL}/recitations/`;
  private readonly qiraahsFilterApiUrl = `${environment.ADMIN_API_BASE_URL}/filters/qiraahs/`;
  private readonly riwayahsFilterApiUrl = `${environment.ADMIN_API_BASE_URL}/filters/riwayahs/`;
  private readonly recitationTracksBaseUrl = `${environment.ADMIN_API_BASE_URL}/recitation-tracks`;
  private readonly portalBaseUrl = environment.ADMIN_API_BASE_URL;

  qiraahOptions(search?: string, page = 1, page_size = 200): Observable<NamedId[]> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('page_size', page_size.toString());
    if (search) params = params.set('search', search);

    return this.http
      .get<{
        results: { id: number; name: string; bio?: string }[];
        count: number;
      }>(this.qiraahsFilterApiUrl, { params })
      .pipe(map((res) => res.results.map((item) => ({ id: item.id, name: item.name }))));
  }

  riwayahOptions(
    qiraah_id?: number | null,
    search?: string,
    page = 1,
    page_size = 200
  ): Observable<NamedId[]> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('page_size', page_size.toString());
    if (qiraah_id != null) params = params.set('qiraah_id', qiraah_id.toString());
    if (search) params = params.set('search', search);

    return this.http
      .get<{
        results: { id: number; name: string; bio?: string; qiraah_id?: number }[];
        count: number;
      }>(this.riwayahsFilterApiUrl, { params })
      .pipe(map((res) => res.results.map((item) => ({ id: item.id, name: item.name }))));
  }

  getList(filters: RecitationListFilters): Observable<RecitationsListResponse> {
    let params = new HttpParams()
      .set('page', filters.page.toString())
      .set('page_size', filters.page_size.toString());

    if (filters.search) params = params.set('search', filters.search);
    if (filters.publisher_id != null)
      params = params.set('publisher_id', filters.publisher_id.toString());
    if (filters.reciter_id != null)
      params = params.set('reciter_id', filters.reciter_id.toString());
    if (filters.qiraah_id != null) params = params.set('qiraah_id', filters.qiraah_id.toString());
    if (filters.riwayah_id != null)
      params = params.set('riwayah_id', filters.riwayah_id.toString());
    if (filters.madd_level != null) params = params.set('madd_level', filters.madd_level);
    if (filters.meem_behaviour != null)
      params = params.set('meem_behaviour', filters.meem_behaviour);
    if (filters.year != null) params = params.set('year', String(filters.year));
    if (filters.license_code) params = params.set('license_code', filters.license_code);
    if (filters.is_open_access != null)
      params = params.set('is_open_access', filters.is_open_access.toString());
    if (filters.ordering) params = params.set('ordering', filters.ordering);

    return this.http.get<RecitationsListResponse>(this.apiUrl, { params });
  }

  /** `showsErrors`: the caller reports a failure itself, so the global notice stays quiet. */
  getDetail(slug: string, showsErrors = false): Observable<RecitationDetails> {
    return this.http.get<RecitationDetails>(
      `${this.apiUrl}${slug}/`,
      showsErrors ? { context: callerShowsErrors() } : {}
    );
  }

  create(body: RecitationFormValue): Observable<RecitationDetails> {
    return this.http.post<RecitationDetails>(this.apiUrl, body, { context: callerShowsErrors() });
  }

  patch(slug: string, body: Partial<RecitationFormValue>): Observable<RecitationDetails> {
    return this.http.patch<RecitationDetails>(`${this.apiUrl}${slug}/`, body, {
      context: callerShowsErrors(),
    });
  }

  /** Save the recitation's upload defaults for generated (lower-bitrate) qualities. */
  patchGenerationDefaults(
    slug: string,
    body: RecitationGenerationDefaultsIn
  ): Observable<RecitationDetails> {
    return this.http.patch<RecitationDetails>(`${this.apiUrl}${slug}/`, body, {
      context: callerShowsErrors(),
    });
  }

  delete(slug: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}${slug}/`);
  }

  /**
   * POST /portal/timing/upload/ — multipart: asset_id, files[], optional quality_id.
   * `onProgress` receives the uploaded fraction (0..1) of the request body.
   */
  recitationTimingUpload(
    assetId: number,
    files: File[],
    qualityId?: number | null,
    onProgress?: (fraction: number) => void
  ): Observable<RecitationTimingUploadOut> {
    const formData = new FormData();
    formData.append('asset_id', String(assetId));
    if (qualityId != null) {
      formData.append('quality_id', String(qualityId));
    }
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return this.http
      .post<RecitationTimingUploadOut>(`${this.portalBaseUrl}/timing/upload/`, formData, {
        observe: 'events',
        reportProgress: true,
      })
      .pipe(
        tap((event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            onProgress?.(event.loaded / event.total);
          }
        }),
        filter(
          (event): event is HttpResponse<RecitationTimingUploadOut> =>
            event.type === HttpEventType.Response
        ),
        map((res) => res.body as RecitationTimingUploadOut)
      );
  }

  /** DELETE /portal/timing/ — removes every ayah timing of one quality of the recitation. */
  recitationTimingDelete(
    assetId: number,
    qualityId: number
  ): Observable<RecitationTimingDeleteOut> {
    const params = new HttpParams().set('asset_id', assetId).set('quality_id', qualityId);
    return this.http.delete<RecitationTimingDeleteOut>(`${this.portalBaseUrl}/timing/`, {
      params,
      context: callerShowsErrors(),
    });
  }

  // --- Recitation qualities (portal) ---

  recitationQualitiesList(recitationSlug: string): Observable<RecitationQualityOut[]> {
    return this.http.get<RecitationQualityOut[]>(this.recitationQualitiesUrl(recitationSlug));
  }

  recitationQualityCreate(
    recitationSlug: string,
    body: RecitationQualityWriteIn
  ): Observable<RecitationQualityOut> {
    return this.http.post<RecitationQualityOut>(this.recitationQualitiesUrl(recitationSlug), body);
  }

  recitationQualityPatch(
    recitationSlug: string,
    qualitySlug: string,
    body: RecitationQualityWriteIn
  ): Observable<RecitationQualityOut> {
    return this.http.patch<RecitationQualityOut>(
      this.recitationQualityItemUrl(recitationSlug, qualitySlug),
      body
    );
  }

  /** Queue (or, with dry_run, count) the missing lower-bitrate copies of a quality's uploaded tracks. */
  recitationQualityGenerateLower(
    recitationSlug: string,
    qualitySlug: string,
    body: RecitationQualityGenerateLowerIn
  ): Observable<RecitationQualityGenerateLowerOut> {
    return this.http.post<RecitationQualityGenerateLowerOut>(
      `${this.recitationQualityItemUrl(recitationSlug, qualitySlug)}generate-lower-qualities/`,
      body,
      { context: callerShowsErrors() }
    );
  }

  /** A zip of the quality's draft timings (Munajjam v2 files, one per surah) down to `level`. */
  recitationQualityTimingsExport(
    recitationSlug: string,
    qualitySlug: string,
    level: TimingLevel
  ): Observable<Blob> {
    return this.http.get(
      `${this.recitationQualityItemUrl(recitationSlug, qualitySlug)}timings/export/`,
      { params: { level }, responseType: 'blob', context: callerShowsErrors() }
    );
  }

  recitationQualityDelete(recitationSlug: string, qualitySlug: string): Observable<void> {
    return this.http.delete<void>(this.recitationQualityItemUrl(recitationSlug, qualitySlug));
  }

  // --- Recitation versions (portal) ---

  recitationVersionsList(
    recitationSlug: string,
    qualitySlug: string
  ): Observable<RecitationVersion[]> {
    return this.http.get<RecitationVersion[]>(
      this.recitationVersionsUrl(recitationSlug, qualitySlug),
      {
        context: callerShowsErrors(),
      }
    );
  }

  recitationVersionsPending(
    recitationSlug: string,
    qualitySlug: string
  ): Observable<RecitationPendingChanges> {
    return this.http.get<RecitationPendingChanges>(
      `${this.recitationVersionsUrl(recitationSlug, qualitySlug)}pending/`,
      { context: callerShowsErrors() }
    );
  }

  /** Freeze the quality's draft into its next version (then reviewed and published). */
  recitationVersionCreate(
    recitationSlug: string,
    qualitySlug: string,
    body: RecitationVersionCreateIn
  ): Observable<RecitationVersion> {
    return this.http.post<RecitationVersion>(
      this.recitationVersionsUrl(recitationSlug, qualitySlug),
      body,
      { context: callerShowsErrors() }
    );
  }

  recitationVersionChanges(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number
  ): Observable<RecitationSurahChange[]> {
    return this.http.get<RecitationSurahChange[]>(
      `${this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId)}changes/`,
      { context: callerShowsErrors() }
    );
  }

  /** Approve a version's surah changes: the given ones, or all when `changeIds` is omitted. */
  recitationVersionApproveChanges(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number,
    changeIds?: number[]
  ): Observable<{ approved: number }> {
    return this.http.post<{ approved: number }>(
      `${this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId)}changes/approve/`,
      changeIds ? { change_ids: changeIds } : {},
      { context: callerShowsErrors() }
    );
  }

  recitationVersionReviewChange(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number,
    changeId: number,
    body: RecitationChangeReviewIn
  ): Observable<RecitationSurahChange> {
    return this.http.patch<RecitationSurahChange>(
      `${this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId)}changes/${changeId}/`,
      body,
      { context: callerShowsErrors() }
    );
  }

  /** Make a version the one apps get (an older one is a rollback and needs a reason). */
  recitationQualityUnpublish(
    recitationSlug: string,
    qualitySlug: string,
    body: RecitationQualityUnpublishIn
  ): Observable<void> {
    return this.http.post<void>(
      `${this.recitationVersionsUrl(recitationSlug, qualitySlug)}unpublish/`,
      body,
      { context: callerShowsErrors() }
    );
  }

  recitationVersionPublish(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number,
    body: RecitationVersionPublishIn
  ): Observable<RecitationVersion> {
    return this.http.post<RecitationVersion>(
      `${this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId)}publish/`,
      body,
      { context: callerShowsErrors() }
    );
  }

  recitationVersionUpdate(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number,
    body: RecitationVersionTextIn
  ): Observable<RecitationVersion> {
    return this.http.patch<RecitationVersion>(
      this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId),
      body,
      { context: callerShowsErrors() }
    );
  }

  recitationVersionDelete(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number
  ): Observable<void> {
    return this.http.delete<void>(
      this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId),
      {
        context: callerShowsErrors(),
      }
    );
  }

  recitationVersionRestore(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number
  ): Observable<RecitationPendingChanges> {
    return this.http.post<RecitationPendingChanges>(
      `${this.recitationVersionItemUrl(recitationSlug, qualitySlug, versionId)}restore/`,
      {},
      { context: callerShowsErrors() }
    );
  }

  // --- Recitation surah tracks (portal) ---

  recitationTracksValidateUpload(
    body: RecitationTrackValidateUploadIn
  ): Observable<RecitationTrackValidateUploadOut> {
    return this.http.post<RecitationTrackValidateUploadOut>(
      `${this.recitationTracksBaseUrl}/validate-upload/`,
      body
    );
  }

  recitationTracksDelete(body: RecitationTrackDeleteTracksIn): Observable<void> {
    // The caller shows the backend's message, so the global interceptor must not add a second toast.
    return this.http.request<void>('DELETE', `${this.recitationTracksBaseUrl}/`, {
      body,
      context: callerShowsErrors(),
    });
  }

  recitationTracksUploadStart(
    body: RecitationTrackUploadStartIn
  ): Observable<RecitationTrackUploadStartOut> {
    return this.http.post<RecitationTrackUploadStartOut>(
      `${this.recitationTracksBaseUrl}/uploads/start/`,
      body
    );
  }

  recitationTracksUploadSignPart(
    body: RecitationTrackUploadSignPartIn
  ): Observable<RecitationTrackUploadSignPartOut> {
    return this.http.post<RecitationTrackUploadSignPartOut>(
      `${this.recitationTracksBaseUrl}/uploads/sign-part/`,
      body
    );
  }

  recitationTracksUploadFinish(
    body: RecitationTrackUploadFinishIn
  ): Observable<RecitationTrackUploadFinishOut> {
    return this.http.post<RecitationTrackUploadFinishOut>(
      `${this.recitationTracksBaseUrl}/uploads/finish/`,
      body
    );
  }

  /** Queue (again) the server-side lower-bitrate copies of uploaded tracks. */
  recitationTracksGenerateQualities(
    body: RecitationTrackGenerateQualitiesIn
  ): Observable<RecitationTrackGenerateQualitiesOut> {
    return this.http.post<RecitationTrackGenerateQualitiesOut>(
      `${this.recitationTracksBaseUrl}/generate-qualities/`,
      body,
      { context: callerShowsErrors() }
    );
  }

  recitationTracksUploadAbort(
    body: RecitationTrackUploadAbortIn
  ): Observable<RecitationTrackUploadAbortOut> {
    return this.http.post<RecitationTrackUploadAbortOut>(
      `${this.recitationTracksBaseUrl}/uploads/abort/`,
      body
    );
  }

  /**
   * GET /portal/recitations/{slug}/recitation-tracks/?quality=&page=&page_size=
   * (Previously numeric asset id in path; backend accepts recitation slug in the same segment.)
   */
  recitationTracksList(params: {
    recitation_slug: string;
    /** Recitation id — upload/delete APIs still use this as `asset_id`; list rows keep it for UI. */
    asset_id: number;
    page?: number;
    page_size?: number;
    /** Quality slug or localized name. Omit to list the default quality. */
    quality?: string;
  }): Observable<{ results: RecitationSurahTrackListItem[]; count: number }> {
    let httpParams = new HttpParams()
      .set('page', (params.page ?? 1).toString())
      .set('page_size', (params.page_size ?? 10).toString());
    if (params.quality) {
      httpParams = httpParams.set('quality', params.quality);
    }

    const url = `${this.portalBaseUrl}/recitations/${encodeURIComponent(params.recitation_slug)}/recitation-tracks/`;

    return this.http
      .get<{ results: RecitationTrackOut[]; count: number }>(url, { params: httpParams })
      .pipe(
        map((res) => ({
          results: res.results.map((row) => this.mapAssetTrackRow(row, params.asset_id)),
          count: res.count,
        }))
      );
  }

  private recitationQualitiesUrl(recitationSlug: string): string {
    return `${this.portalBaseUrl}/recitations/${encodeURIComponent(recitationSlug)}/qualities/`;
  }

  private recitationQualityItemUrl(recitationSlug: string, qualitySlug: string): string {
    return `${this.recitationQualitiesUrl(recitationSlug)}${encodeURIComponent(qualitySlug)}/`;
  }

  private recitationVersionsUrl(recitationSlug: string, qualitySlug: string): string {
    return `${this.recitationQualityItemUrl(recitationSlug, qualitySlug)}versions/`;
  }

  private recitationVersionItemUrl(
    recitationSlug: string,
    qualitySlug: string,
    versionId: number
  ): string {
    return `${this.recitationVersionsUrl(recitationSlug, qualitySlug)}${versionId}/`;
  }

  private mapAssetTrackRow(row: RecitationTrackOut, assetId: number): RecitationSurahTrackListItem {
    return {
      id: row.id,
      asset_id: assetId,
      surah_number: row.surah_number,
      filename: row.filename,
      duration_ms: row.duration_ms,
      size_bytes: row.size_bytes,
      audio_url: row.audio_url ?? '',
      available_ayah_timings_url: row.available_ayah_timings_url ?? null,
      waveform_peaks_url: row.waveform_peaks_url ?? null,
      waveform_peaks_per_second: row.waveform_peaks_per_second ?? null,
      timing_status: row.timing_status,
      timed_ayahs_count: row.timed_ayahs_count,
      ayahs_count: row.ayahs_count,
      reviewed_ayahs_count: row.reviewed_ayahs_count ?? 0,
      bitrate_kbps: row.bitrate_kbps ?? null,
      generated_from_id: row.generated_from_id ?? null,
      timing_offset_ms: row.timing_offset_ms ?? 0,
      generation_status: row.generation_status ?? '',
      generation_bitrates_kbps: row.generation_bitrates_kbps ?? [],
      generation_error: row.generation_error ?? '',
    };
  }
}
