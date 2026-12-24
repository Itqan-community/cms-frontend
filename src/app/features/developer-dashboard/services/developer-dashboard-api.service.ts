import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ManagedApiKey } from '../../../core/auth/models/api-keys.model';
import { normalizeApiKeyRow } from '../../../core/auth/utils/api-keys.util';
import { callerShowsErrors } from '../../../core/interceptors/caller-shows-errors.context';
import {
  AccessStatus,
  DeveloperAccess,
  DeveloperDashboard,
  DeveloperDashboardResponse,
  DeveloperReport,
  DeveloperReportComment,
  DeveloperReportDetail,
  ListParams,
  Page,
  ReportStatus,
} from '../models/developer-dashboard.models';

function toParams<S extends string>({ status, page, pageSize }: ListParams<S>): HttpParams {
  let params = new HttpParams().set('page', page).set('page_size', pageSize);
  if (status) {
    params = params.set('status', status);
  }
  return params;
}

/** The signed-in developer's dashboard, access requests and issue reports. */
@Injectable({ providedIn: 'root' })
export class DeveloperDashboardApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.API_BASE_URL}/developers`;

  /** The page shows the error inline (the caller shows errors). */
  dashboard(): Observable<DeveloperDashboard> {
    return this.http
      .get<DeveloperDashboardResponse>(`${this.base}/dashboard/`, { context: callerShowsErrors() })
      .pipe(
        map((res) => ({
          ...res,
          keys: (res.keys ?? [])
            .map((k) => normalizeApiKeyRow(k))
            .filter((k): k is ManagedApiKey => k !== null),
        }))
      );
  }

  /** The page shows the error inline (the caller shows errors). */
  access(params: ListParams<AccessStatus>): Observable<Page<DeveloperAccess>> {
    return this.http.get<Page<DeveloperAccess>>(`${this.base}/access/`, {
      params: toParams(params),
      context: callerShowsErrors(),
    });
  }

  /** The page shows the error inline (the caller shows errors). */
  reports(params: ListParams<ReportStatus>): Observable<Page<DeveloperReport>> {
    return this.http.get<Page<DeveloperReport>>(`${this.base}/issue-reports/`, {
      params: toParams(params),
      context: callerShowsErrors(),
    });
  }

  /** The page shows the error inline (the caller shows errors). */
  report(id: number): Observable<DeveloperReportDetail> {
    return this.http.get<DeveloperReportDetail>(`${this.base}/issue-reports/${id}/`, {
      context: callerShowsErrors(),
    });
  }

  reply(id: number, body: string): Observable<DeveloperReportComment> {
    return this.http.post<DeveloperReportComment>(
      `${this.base}/issue-reports/${id}/comments/`,
      { body },
      { context: callerShowsErrors() }
    );
  }
}
