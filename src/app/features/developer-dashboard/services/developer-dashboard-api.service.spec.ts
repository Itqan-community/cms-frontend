import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { CALLER_SHOWS_ERRORS } from '../../../core/interceptors/caller-shows-errors.context';
import { DeveloperDashboardApiService } from './developer-dashboard-api.service';

describe('DeveloperDashboardApiService', () => {
  let service: DeveloperDashboardApiService;
  let http: HttpTestingController;
  const base = `${environment.API_BASE_URL}/developers`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DeveloperDashboardApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('dashboard gets the aggregate and normalizes the keys', () => {
    let result: unknown;
    service.dashboard().subscribe((d) => (result = d));
    const req = http.expectOne(`${base}/dashboard/`);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({
      counts: {},
      keys: [
        {
          id: 'k1',
          name: 'CI',
          is_revoked: false,
          last_used_at: '2026-12-20T10:00:00Z',
          expiry_date: '2027-01-05T00:00:00Z',
        },
      ],
    });
    const keys = (result as { keys: { id: string; lastUsedAt?: string; expiresAt?: string }[] })
      .keys;
    expect(keys.length).toBe(1);
    expect(keys[0].lastUsedAt).toBe('2026-12-20T10:00:00Z');
    expect(keys[0].expiresAt).toBe('2027-01-05T00:00:00Z');
  });

  it('access sends the status and paging params', () => {
    service.access({ status: 'rejected', page: 2, pageSize: 20 }).subscribe();
    const req = http.expectOne((r) => r.url === `${base}/access/`);
    expect(req.request.params.get('status')).toBe('rejected');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('page_size')).toBe('20');
    req.flush({ results: [], count: 0 });
  });

  it('reports omits an empty status', () => {
    service.reports({ page: 1, pageSize: 10 }).subscribe();
    const req = http.expectOne((r) => r.url === `${base}/issue-reports/`);
    expect(req.request.params.has('status')).toBeFalse();
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({ results: [], count: 0 });
  });

  it('report gets one report by id', () => {
    service.report(7).subscribe();
    const req = http.expectOne(`${base}/issue-reports/7/`);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({});
  });

  it('reply posts the body and shows its own errors', () => {
    service.reply(7, 'Thanks').subscribe();
    const req = http.expectOne(`${base}/issue-reports/7/comments/`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ body: 'Thanks' });
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({});
  });
});
