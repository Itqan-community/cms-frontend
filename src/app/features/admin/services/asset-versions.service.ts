import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { callerShowsErrors } from '../../../core/interceptors/caller-shows-errors.context';
import { environment } from '../../../../environments/environment';
import type {
  AssetVersion,
  AssetVersionFormPayload,
  AssetVersionParentKind,
  AssetVersionsListParams,
  AssetVersionsListResponse,
  ImportColumnInput,
  ImportColumnMapping,
  ImportColumnsPreview,
} from '../models/asset-versions.models';
import type { AssetTemplate } from '../models/asset-content.models';

/** The backend reads only this much of a file to preview its header row. */
export const IMPORT_PREVIEW_BYTES = 64 * 1024;

/** The mapping the upload will send: the preview then judges the file by it
 *  (header in the first row, `attention_rows` for those columns). */
function appendColumnMapping(data: FormData, columnMapping: ImportColumnMapping | null): void {
  if (columnMapping) data.append('column_mapping', JSON.stringify(columnMapping));
}

@Injectable({ providedIn: 'root' })
export class AssetVersionsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.ADMIN_API_BASE_URL;

  list(
    kind: AssetVersionParentKind,
    slug: string,
    params: AssetVersionsListParams
  ): Observable<AssetVersionsListResponse> {
    let httpParams = new HttpParams()
      .set('page', params.page.toString())
      .set('page_size', params.page_size.toString());
    if (params.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }
    if (params.language) {
      httpParams = httpParams.set('language', params.language);
    }
    return this.http.get<AssetVersionsListResponse>(this.listUrl(kind, slug), {
      params: httpParams,
    });
  }

  /**
   * Load the complete version list for preview / diff.
   * Search is intentionally not passed because we need the real previous version from the full history.
   */
  listAll(
    kind: AssetVersionParentKind,
    slug: string,
    pageSize = 100
  ): Observable<AssetVersionsListResponse> {
    const effectivePageSize =
      Number.isFinite(pageSize) && pageSize > 0 ? Math.min(pageSize, 1000) : 100;

    const firstPageParams = new HttpParams()
      .set('page', '1')
      .set('page_size', effectivePageSize.toString());

    return this.http
      .get<AssetVersionsListResponse>(this.listUrl(kind, slug), {
        params: firstPageParams,
      })
      .pipe(
        switchMap((firstPage) => {
          const totalPages = Math.ceil(firstPage.count / effectivePageSize);

          if (totalPages <= 1) {
            return of(firstPage);
          }

          const remainingRequests = Array.from({ length: totalPages - 1 }, (_, index) => {
            const page = index + 2;
            const params = new HttpParams()
              .set('page', page.toString())
              .set('page_size', effectivePageSize.toString());

            return this.http.get<AssetVersionsListResponse>(this.listUrl(kind, slug), {
              params,
            });
          });

          return forkJoin(remainingRequests).pipe(
            map((responses) => ({
              results: [...firstPage.results, ...responses.flatMap((response) => response.results)],
              count: firstPage.count,
            }))
          );
        })
      );
  }

  /** The latest version number of the language's sequence (`null` language: the asset's
   *  only sequence, e.g. a mushaf or font); null when it has none. */
  latestNumber(
    kind: AssetVersionParentKind,
    slug: string,
    language: string | null
  ): Observable<string | null> {
    return this.list(kind, slug, { page: 1, page_size: 1, language: language ?? undefined }).pipe(
      map((res) => res.results[0]?.name ?? null)
    );
  }

  /** Read a content file's header row and match it to the text asset's fields.
   *  Only the file's start is sent, so a large file is not uploaded twice. */
  previewImportColumns(
    slug: string,
    file: File,
    columnMapping: ImportColumnMapping | null = null
  ): Observable<ImportColumnsPreview> {
    const data = new FormData();
    data.append('file', file.slice(0, IMPORT_PREVIEW_BYTES), file.name);
    appendColumnMapping(data, columnMapping);
    return this.http.post<ImportColumnsPreview>(
      `${this.base}/text-assets/${encodeURIComponent(slug)}/import-columns/`,
      data,
      { context: callerShowsErrors() }
    );
  }

  /** The same preview for a text asset being created: its template and the
   *  columns the create form will send (null: just `text`). */
  previewNewAssetImportColumns(
    template: AssetTemplate,
    columns: ImportColumnInput[] | null,
    file: File,
    columnMapping: ImportColumnMapping | null = null
  ): Observable<ImportColumnsPreview> {
    const data = new FormData();
    data.append('template', template);
    if (columns) {
      data.append('columns', JSON.stringify(columns));
    }
    data.append('file', file.slice(0, IMPORT_PREVIEW_BYTES), file.name);
    appendColumnMapping(data, columnMapping);
    return this.http.post<ImportColumnsPreview>(
      `${this.base}/content/text-assets/import-columns/`,
      data,
      { context: callerShowsErrors() }
    );
  }

  create(
    kind: AssetVersionParentKind,
    slug: string,
    payload: AssetVersionFormPayload
  ): Observable<AssetVersion> {
    // The versions manager shows the failure itself (the backend's message).
    return this.http.post<AssetVersion>(this.listUrl(kind, slug), this.toFormData(payload), {
      context: callerShowsErrors(),
    });
  }

  update(
    kind: AssetVersionParentKind,
    slug: string,
    versionId: number,
    payload: AssetVersionFormPayload
  ): Observable<AssetVersion> {
    return this.http.patch<AssetVersion>(
      this.versionItemUrl(kind, slug, versionId),
      this.toFormData(payload),
      { context: callerShowsErrors() }
    );
  }

  /** `confirmUnpublish`: the caller warned that this deletes the published only
   *  version, which unpublishes the asset (the backend refuses it otherwise). */
  delete(
    kind: AssetVersionParentKind,
    slug: string,
    versionId: number,
    confirmUnpublish = false
  ): Observable<void> {
    return this.http.delete<void>(this.versionItemUrl(kind, slug, versionId), {
      params: confirmUnpublish ? { confirm_unpublish: 'true' } : {},
      context: callerShowsErrors(),
    });
  }

  private segmentForKind(kind: AssetVersionParentKind): string {
    switch (kind) {
      case 'text':
        return 'text-assets';
      case 'mushaf':
        return 'mushafs';
      case 'font':
        return 'fonts';
      case 'program':
        return 'programs';
      default: {
        const _exhaustive: never = kind;
        throw new Error(`Unsupported asset version kind: ${_exhaustive}`);
      }
    }
  }

  /** Mushafs/fonts: make a version the one consumers get. Going back to an earlier
   *  version needs a reason, which the quran-pm CLI shows. (Translations/tafsirs publish
   *  through AssetContentService.) */
  setPublishedVersion(
    kind: AssetVersionParentKind,
    slug: string,
    versionId: number,
    reason = ''
  ): Observable<AssetVersion> {
    return this.http.post<AssetVersion>(
      `${this.versionItemUrl(kind, slug, versionId)}set-published/`,
      { reason }
    );
  }

  /** Itqan admins: remove a version for good, with a reason. */
  removePackageVersion(versionId: number, reason: string): Observable<unknown> {
    return this.http.post(`${this.base}/packages/versions/${versionId}/remove/`, { reason });
  }

  /** Itqan admins: undo a removal, with a reason kept in the audit log. */
  reinstatePackageVersion(versionId: number, reason: string): Observable<unknown> {
    return this.http.post(`${this.base}/packages/versions/${versionId}/reinstate/`, { reason });
  }

  private listUrl(kind: AssetVersionParentKind, slug: string): string {
    const segment = this.segmentForKind(kind);
    return `${this.base}/${segment}/${encodeURIComponent(slug)}/versions/`;
  }

  private versionItemUrl(kind: AssetVersionParentKind, slug: string, versionId: number): string {
    const segment = this.segmentForKind(kind);
    return `${this.base}/${segment}/${encodeURIComponent(slug)}/versions/${versionId}/`;
  }

  private toFormData(payload: AssetVersionFormPayload): FormData {
    const data = new FormData();
    data.append('asset_id', String(payload.asset_id));
    if (payload.name !== undefined) {
      data.append('name', payload.name);
    }
    for (const key of ['label_en', 'label_ar', 'summary_en', 'summary_ar'] as const) {
      if (payload[key] !== undefined) {
        data.append(key, payload[key]);
      }
    }
    if (payload.version_number) {
      data.append('version_number', payload.version_number);
    }
    if (payload.bump) {
      data.append('bump', payload.bump);
    }
    if (payload.summary !== undefined) {
      data.append('summary', payload.summary);
    }
    if (payload.file) {
      data.append('file', payload.file);
    }
    if (payload.language) {
      data.append('language', payload.language);
    }
    if (payload.pre_approved) {
      data.append('pre_approved', 'true');
    }
    if (payload.publish !== undefined) {
      data.append('publish', String(payload.publish));
    }
    if (payload.file && payload.column_mapping) {
      data.append('column_mapping', JSON.stringify(payload.column_mapping));
    }
    return data;
  }
}
