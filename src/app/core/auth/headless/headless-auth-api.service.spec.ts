import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { AllauthAuthChangeBus } from './allauth-auth-change.bus';
import { HeadlessAppTokenService } from './headless-app-token.service';
import { HeadlessAuthApiService } from './headless-auth-api.service';
import { HEADLESS_CLIENT_APP, HEADLESS_CLIENT_BROWSER } from './headless-api.types';

describe('HeadlessAuthApiService', () => {
  let httpMock: HttpTestingController;
  let service: HeadlessAuthApiService;
  const api = environment.API_BASE_URL;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        HeadlessAuthApiService,
        HeadlessAppTokenService,
      ],
    });
    service = TestBed.inject(HeadlessAuthApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('getConfig GETs app client /config', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.getConfig().subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/config`);
    expect(r.request.method).toBe('GET');
    r.flush({ status: 200, data: { account: {} } });
  });

  it('getBrowserConfig GETs browser client /config', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.getBrowserConfig().subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_BROWSER}/v1/config`);
    expect(r.request.method).toBe('GET');
    r.flush({ status: 200, data: { account: {} } });
  });

  it('getSession GETs app client /auth/session', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.getSession().subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/session`);
    expect(r.request.method).toBe('GET');
    r.flush({
      status: 200,
      data: {
        user: { id: 1, display: 'u', email: 'a@b.co', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true },
    });
  });

  it('getSession applies nothing from an answer about a session replaced meanwhile', () => {
    const tokens = TestBed.inject(HeadlessAppTokenService);
    const published = spyOn(TestBed.inject(AllauthAuthChangeBus), 'emit');
    tokens.setSessionToken('old-token');
    service.getSession().subscribe();
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/session`);

    tokens.setSessionToken('new-token');
    r.flush({
      status: 200,
      data: {
        user: { id: 1, display: 'u', email: 'a@b.co', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true, session_token: 'old-token' },
    });

    expect(published).not.toHaveBeenCalled();
    expect(tokens.getSessionToken()).toBe('new-token');
  });

  it('getSession applies the answer about the session still stored', () => {
    const tokens = TestBed.inject(HeadlessAppTokenService);
    const published = spyOn(TestBed.inject(AllauthAuthChangeBus), 'emit');
    tokens.setSessionToken('token');
    service.getSession().subscribe();

    httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/session`).flush({
      status: 200,
      data: {
        user: { id: 1, display: 'u', email: 'a@b.co', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true },
    });

    expect(published).toHaveBeenCalled();
  });

  it('refreshToken writes nothing back after a sign-out while it was on its way', () => {
    const tokens = TestBed.inject(HeadlessAppTokenService);
    localStorage.setItem('headless_refresh_token', 'old-refresh');
    service.refreshToken({ refresh_token: 'old-refresh' }).subscribe();
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/tokens/refresh`);

    tokens.clear();
    r.flush({ status: 200, data: { access_token: 'a2', refresh_token: 'r2' } });

    expect(tokens.getRefreshToken()).toBeNull();
    expect(tokens.getAccessToken()).toBeNull();
  });

  it('refreshToken stores the new tokens of the session still signed in', () => {
    const tokens = TestBed.inject(HeadlessAppTokenService);
    localStorage.setItem('headless_refresh_token', 'old-refresh');
    service.refreshToken({ refresh_token: 'old-refresh' }).subscribe();

    httpMock
      .expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/tokens/refresh`)
      .flush({ status: 200, data: { access_token: 'a2', refresh_token: 'r2' } });

    expect(tokens.getRefreshToken()).toBe('r2');
    expect(tokens.getAccessToken()).toBe('a2');
  });

  it('getBrowserSession GETs browser client /auth/session', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.getBrowserSession().subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_BROWSER}/v1/auth/session`);
    expect(r.request.method).toBe('GET');
    r.flush({
      status: 200,
      data: {
        user: { id: 1, display: 'u', email: 'a@b.co', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true },
    });
  });

  it('deleteBrowserSession DELETEs browser client /auth/session with credentials', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.deleteBrowserSession().subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_BROWSER}/v1/auth/session`);
    expect(r.request.method).toBe('DELETE');
    expect(r.request.withCredentials).toBeTrue();
    r.flush({ status: 200 });
  });

  it('postWebauthnLogin sends a single credential envelope when payload is already wrapped', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    const envelope = { credential: { type: 'public-key', id: 'assertion-1' } };
    service.postWebauthnLogin(envelope).subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/webauthn/login`);
    expect(r.request.body).toEqual(envelope);
    const body = r.request.body as { credential: { credential?: unknown } };
    expect(body.credential.credential).toBeUndefined();
    r.flush({ status: 200, data: { user: {}, methods: [] }, meta: { is_authenticated: true } });
  });

  it('addWebauthnAuthenticator sends a single credential envelope when payload is already wrapped', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    const envelope = { credential: { type: 'public-key', id: 'cred-1' } };
    service.addWebauthnAuthenticator(envelope).subscribe(() => done());
    const r = httpMock.expectOne(
      `${api}/auth/${HEADLESS_CLIENT_APP}/v1/account/authenticators/webauthn`
    );
    expect(r.request.body).toEqual(envelope);
    const body = r.request.body as { credential: { credential?: unknown } };
    expect(body.credential.credential).toBeUndefined();
    r.flush({ status: 200, data: {} });
  });

  it('completePasskeySignup PUT sends a single credential envelope when payload is already wrapped', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    const envelope = { credential: { type: 'public-key', id: 'signup-assertion' } };
    service.completePasskeySignup(envelope).subscribe(() => done());
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/webauthn/signup`);
    expect(r.request.method).toBe('PUT');
    expect(r.request.body).toEqual(envelope);
    const body = r.request.body as { credential: { credential?: unknown } };
    expect(body.credential.credential).toBeUndefined();
    r.flush({
      status: 200,
      data: {
        user: { id: 1, display: 'u', email: 'a@b.co', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true },
    });
  });

  it('addWebauthnAuthenticator wraps a raw inner credential object', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    const inner = { type: 'public-key', id: 'cred-1' };
    service.addWebauthnAuthenticator(inner).subscribe(() => done());
    const r = httpMock.expectOne(
      `${api}/auth/${HEADLESS_CLIENT_APP}/v1/account/authenticators/webauthn`
    );
    expect(r.request.body).toEqual({ credential: inner });
    r.flush({ status: 200, data: {} });
  });

  it('getWebauthnMfaOptions GETs auth/webauthn/authenticate', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.getWebauthnMfaOptions().subscribe((res) => {
      expect(res.data.request_options.publicKey).toBeDefined();
      done();
    });
    const r = httpMock.expectOne(
      `${api}/auth/${HEADLESS_CLIENT_APP}/v1/auth/webauthn/authenticate`
    );
    expect(r.request.method).toBe('GET');
    r.flush({
      status: 200,
      data: { request_options: { publicKey: { challenge: new Uint8Array() } } },
    });
  });

  it('listAuthenticators GETs account/authenticators', (done) => {
    if (!api) {
      pending('API_BASE_URL');
      return;
    }
    service.listAuthenticators().subscribe((res) => {
      expect(res.data.length).toBe(1);
      done();
    });
    const r = httpMock.expectOne(`${api}/auth/${HEADLESS_CLIENT_APP}/v1/account/authenticators`);
    expect(r.request.method).toBe('GET');
    r.flush({
      status: 200,
      data: [{ type: 'totp', created_at: '2020-01-01', last_used_at: null }],
    });
  });
});
