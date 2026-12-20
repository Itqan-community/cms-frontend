import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { CALLER_SHOWS_ERRORS } from '../interceptors/caller-shows-errors.context';
import { SKIP_TENANT_HEADER } from '../interceptors/tenant-header.interceptor';
import { McpConsentService } from './mcp-consent.service';

describe('McpConsentService', () => {
  let service: McpConsentService;
  let http: HttpTestingController;
  const base = `${environment.ADMIN_API_BASE_URL}/mcp`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(McpConsentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('forwards the consent page query unchanged, without a tenant, showing its own errors', () => {
    const query = 'client_id=https%3A%2F%2Fclaude.ai%2Fx&scope=mcp%3Aread+mcp%3Awrite&state=a%26b';
    service.describeAuthorization(query).subscribe();

    const req = http.expectOne(`${base}/authorize/?${query}`);
    expect(req.request.method).toBe('GET');
    expect(req.request.urlWithParams).toBe(`${base}/authorize/?${query}`);
    expect(req.request.context.get(SKIP_TENANT_HEADER)).toBeTrue();
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({});
  });

  it('posts the decision and calls the connection endpoints', () => {
    const decision = {
      query: 'a=1',
      publisher_ids: [7],
      all_publishers: false,
      scopes: ['mcp:read'],
      allow: true,
    };
    service.decideAuthorization(decision).subscribe();
    service.listConnections().subscribe();
    service.revokeConnection(3).subscribe();

    const post = http.expectOne(`${base}/authorize/`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(decision);
    post.flush({ redirect_to: 'https://claude.ai/cb' });
    const list = http.expectOne(`${base}/connections/`);
    expect(list.request.method).toBe('GET');
    list.flush([]);
    const del = http.expectOne(`${base}/connections/3/`);
    expect(del.request.method).toBe('DELETE');
    expect(del.request.context.get(SKIP_TENANT_HEADER)).toBeTrue();
    del.flush(null, { status: 204, statusText: 'No Content' });
  });
});
