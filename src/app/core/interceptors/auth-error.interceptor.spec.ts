import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ALLAUTH_REAUTHENTICATE_URL } from '../auth/headless/allauth-auth.hooks';
import { AllauthAuthChangeBus } from '../auth/headless/allauth-auth-change.bus';
import { HeadlessAppTokenService } from '../auth/headless/headless-app-token.service';
import { AuthService } from '../auth/services/auth.service';
import { authErrorInterceptor } from './auth-error.interceptor';
import { appSessionTokenInterceptor } from './app-session-token.interceptor';
import { credentialsInterceptor } from './credentials.interceptor';
import { csrfResponseInterceptor } from './csrf-response.interceptor';
import { headersInterceptor } from './global.interceptor';

describe('authErrorInterceptor', () => {
  let httpMock: HttpTestingController;
  let http: HttpClient;
  const api = environment.API_BASE_URL;
  const profileUrl = `${api}/auth/profile/`;
  const assetsUrl = `${api}/assets/`;
  const appSessionUrl = `${api}/auth/app/v1/auth/session`;
  const accountWebauthnUrl = `${api}/auth/app/v1/account/authenticators/webauthn`;

  let authMock: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    authMock = jasmine.createSpyObj<AuthService>('AuthService', [
      'sessionRecheckAfter401',
      'invalidateClientAuthAndGoLogin',
      'clearStaleClientSession',
      'canActivateAsLoggedIn',
      'isCheckingCrossTabSession',
      'isRetiringForAnotherTab',
      'noteRefusedWhileRetiring',
    ]);
    authMock.sessionRecheckAfter401.and.returnValue(of(true));
    authMock.canActivateAsLoggedIn.and.returnValue(false);
    authMock.clearStaleClientSession.and.callFake(() => {
      TestBed.inject(HeadlessAppTokenService).blockSessionCookieFallback();
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([
            credentialsInterceptor,
            csrfResponseInterceptor,
            appSessionTokenInterceptor,
            headersInterceptor,
            authErrorInterceptor,
          ])
        ),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authMock },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate'),
            url: '/gallery',
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('on 401 to API profile with session token while logged in, rechecks session and retries', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    localStorage.setItem('sessionToken', 'session-x');

    http.get(profileUrl).subscribe({
      next: (body: unknown) => {
        expect(body).toEqual({ ok: true });
        expect(authMock.sessionRecheckAfter401).toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(profileUrl);
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });

    const r2 = httpMock.expectOne(profileUrl);
    r2.flush({ ok: true });
  });

  it('on 401 to API profile without session token, does not recheck session', (done) => {
    const authMock = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.sessionRecheckAfter401).not.toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(profileUrl);
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
  });

  it('on 401 to public assets without session token, does not recheck session', (done) => {
    const authMock = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;

    http.get(assetsUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.sessionRecheckAfter401).not.toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(assetsUrl);
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
  });

  it('on 401 to public assets with stale token while logged out, clears session and retries without recheck', (done) => {
    localStorage.setItem('sessionToken', 'stale-token');

    http.get(assetsUrl).subscribe({
      next: (body: unknown) => {
        expect(body).toEqual({ results: [] });
        expect(authMock.sessionRecheckAfter401).not.toHaveBeenCalled();
        expect(authMock.clearStaleClientSession).toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(assetsUrl);
    expect(r1.request.headers.get('X-Session-Token')).toBe('stale-token');
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });

    const r2 = httpMock.expectOne(assetsUrl);
    expect(r2.request.headers.has('X-Session-Token')).toBe(false);
    r2.flush({ results: [] });
  });

  it('on 401 to API profile with stale token while logged out, clears session without login redirect', (done) => {
    localStorage.setItem('sessionToken', 'stale-token');

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.sessionRecheckAfter401).not.toHaveBeenCalled();
        expect(authMock.clearStaleClientSession).toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(profileUrl);
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
  });

  it("on 401 to API profile sent with another tab's sign-in still being checked, clears nothing", (done) => {
    localStorage.setItem('sessionToken', 'new-token');
    authMock.isCheckingCrossTabSession.and.callFake((token) => token === 'new-token');

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        done();
      },
    });

    httpMock
      .expectOne(profileUrl)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
  });

  it("on 401 to public assets sent with another tab's sign-in still being checked, retries without it and clears nothing", (done) => {
    localStorage.setItem('sessionToken', 'new-token');
    authMock.isCheckingCrossTabSession.and.callFake((token) => token === 'new-token');

    http.get(assetsUrl).subscribe({
      next: (body: unknown) => {
        expect(body).toEqual({ results: [] });
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        done();
      },
    });

    httpMock
      .expectOne(assetsUrl)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
    const retry = httpMock.expectOne(assetsUrl);
    expect(retry.request.headers.has('X-Session-Token')).toBe(false);
    retry.flush({ results: [] });
  });

  it('while the page waits to reload for another tab, reads without the session', (done) => {
    localStorage.setItem('sessionToken', 'new-token');
    authMock.isRetiringForAnotherTab.and.returnValue(true);

    http.get(assetsUrl).subscribe({
      next: () => done(),
    });

    const req = httpMock.expectOne(assetsUrl);
    expect(req.request.headers.has('X-Session-Token')).toBe(false);
    req.flush({ results: [] });
  });

  it('retries a public read without the session once the page waits to reload for another tab', (done) => {
    localStorage.setItem('sessionToken', 'old-token');
    // Not yet giving way when the read goes out; giving way when it is retried
    let retiring = false;
    authMock.isRetiringForAnotherTab.and.callFake(() => retiring);

    http.get(assetsUrl).subscribe({
      next: () => done(),
    });

    const first = httpMock.expectOne(assetsUrl);
    expect(first.request.headers.get('X-Session-Token')).toBe('old-token');
    localStorage.setItem('sessionToken', 'new-token');
    retiring = true;
    first.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });

    const retry = httpMock.expectOne(assetsUrl);
    expect(retry.request.headers.has('X-Session-Token')).toBe(false);
    retry.flush({ results: [] });
  });

  it('while the page waits to reload for another tab, sends no change at all', (done) => {
    localStorage.setItem('sessionToken', 'new-token');
    authMock.isRetiringForAnotherTab.and.returnValue(true);

    http.post(profileUrl, { name: 'x' }).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(0);
        expect(authMock.noteRefusedWhileRetiring).toHaveBeenCalledTimes(1);
        done();
      },
    });

    httpMock.expectNone(profileUrl);
  });

  it('on 401 to API profile with token and failed recheck while logged in, forces login', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    localStorage.setItem('sessionToken', 'session-x');
    authMock.sessionRecheckAfter401.and.returnValue(of(false));

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.sessionRecheckAfter401).toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).toHaveBeenCalledWith({
          sessionExpired: true,
          wasSignedIn: true,
        });
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(profileUrl);
    r1.flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
  });

  it('on 401 to public assets whose session was replaced during the recheck, keeps the new sign-in', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    const tokens = TestBed.inject(HeadlessAppTokenService);
    tokens.setSessionToken('old-token');
    const recheck = new Subject<boolean>();
    authMock.sessionRecheckAfter401.and.returnValue(recheck);

    http.get(assetsUrl).subscribe({
      next: (body: unknown) => {
        expect(body).toEqual({ results: [] });
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        expect(tokens.getSessionToken()).toBe('new-token');
        done();
      },
    });
    httpMock
      .expectOne(assetsUrl)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
    tokens.setSessionToken('new-token');
    recheck.next(false);
    recheck.complete();

    const retry = httpMock.expectOne(assetsUrl);
    expect(retry.request.headers.get('X-Session-Token')).toBe('new-token');
    retry.flush({ results: [] });
  });

  it('on 401 to API profile whose session was replaced during the recheck, does not send it as the new account', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    const tokens = TestBed.inject(HeadlessAppTokenService);
    tokens.setSessionToken('old-token');
    const recheck = new Subject<boolean>();
    authMock.sessionRecheckAfter401.and.returnValue(recheck);

    http.put(profileUrl, { name: 'old account' }).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        expect(tokens.getSessionToken()).toBe('new-token');
        done();
      },
    });
    httpMock
      .expectOne(profileUrl)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
    tokens.setSessionToken('new-token');
    recheck.next(false);
    recheck.complete();
  });

  it('on 410 to app session about a session replaced meanwhile, clears nothing', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    const tokens = TestBed.inject(HeadlessAppTokenService);
    tokens.setSessionToken('old-token');

    http.get(appSessionUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(410);
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        expect(tokens.getSessionToken()).toBe('new-token');
        done();
      },
    });
    const probe = httpMock.expectOne(appSessionUrl);
    tokens.setSessionToken('new-token');
    probe.flush({ status: 410 }, { status: 410, statusText: 'Gone' });
  });

  it('on 401 to API profile after a recheck that ended and cleared the session, goes to login', (done) => {
    authMock.canActivateAsLoggedIn.and.returnValue(true);
    const tokens = TestBed.inject(HeadlessAppTokenService);
    tokens.setSessionToken('session-x');
    const recheck = new Subject<boolean>();
    authMock.sessionRecheckAfter401.and.returnValue(recheck);

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(authMock.invalidateClientAuthAndGoLogin).toHaveBeenCalledWith({
          sessionExpired: true,
          wasSignedIn: true,
        });
        done();
      },
    });
    httpMock
      .expectOne(profileUrl)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
    tokens.blockSessionCookieFallback();
    recheck.next(false);
    recheck.complete();
  });

  it('on an app session answer about a session replaced meanwhile, publishes nothing', (done) => {
    const tokens = TestBed.inject(HeadlessAppTokenService);
    const bus = TestBed.inject(AllauthAuthChangeBus);
    const published = spyOn(bus, 'emit');
    tokens.setSessionToken('old-token');

    http.get(appSessionUrl).subscribe({
      error: () => {
        expect(published).not.toHaveBeenCalled();
        expect(tokens.getSessionToken()).toBe('new-token');
        done();
      },
    });
    const probe = httpMock.expectOne(appSessionUrl);
    tokens.setSessionToken('new-token');
    probe.flush(
      { status: 401, data: { flows: [] }, meta: { is_authenticated: false } },
      { status: 401, statusText: 'Unauthorized' }
    );
  });

  it('on 401 reauthentication body for account webauthn URL, does not navigate away', (done) => {
    const router = TestBed.inject(Router) as unknown as { navigate: jasmine.Spy; url: string };

    http.get(accountWebauthnUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(router.navigate).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(accountWebauthnUrl);
    r1.flush(
      {
        status: 401,
        meta: { is_authenticated: true },
        data: { flows: [{ id: 'reauthenticate' }] },
      },
      { status: 401, statusText: 'Unauthorized' }
    );
  });

  it('on 401 with reauthentication body on CMS profile, navigates to account reauthenticate', (done) => {
    const router = TestBed.inject(Router) as unknown as { navigate: jasmine.Spy; url: string };

    http.get(profileUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(router.navigate).toHaveBeenCalledWith(
          [ALLAUTH_REAUTHENTICATE_URL],
          jasmine.objectContaining({
            queryParams: { next: '/gallery' },
          })
        );
        done();
      },
    });

    const r1 = httpMock.expectOne(profileUrl);
    r1.flush(
      {
        status: 401,
        meta: { is_authenticated: true },
        data: { flows: [{ id: 'mfa_reauthenticate' }] },
      },
      { status: 401, statusText: 'Unauthorized' }
    );
  });

  it('on anonymous 401 to app headless session GET, does not navigate to login flows', (done) => {
    const router = TestBed.inject(Router) as unknown as {
      navigate: jasmine.Spy;
      navigateByUrl: jasmine.Spy;
      url: string;
    };
    router.navigateByUrl = jasmine.createSpy('navigateByUrl');

    http.get(appSessionUrl).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(router.navigate).not.toHaveBeenCalled();
        expect(router.navigateByUrl).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(appSessionUrl);
    r1.flush(
      {
        status: 401,
        meta: { is_authenticated: false },
        data: { flows: [{ id: 'login' }] },
      },
      { status: 401, statusText: 'Unauthorized' }
    );
  });

  it('on 410 to app headless session with stored token, clears stale session without login redirect', (done) => {
    const authMock = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
    localStorage.setItem('sessionToken', 'session-x');

    http.get(appSessionUrl).subscribe({
      error: (err) => {
        expect(err.status).toBe(410);
        expect(authMock.clearStaleClientSession).toHaveBeenCalled();
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(appSessionUrl);
    r1.flush('gone', { status: 410, statusText: 'Gone' });
  });

  it('on 410 to app headless session while signed in, says someone was signed in', (done) => {
    localStorage.setItem('sessionToken', 'session-x');
    authMock.canActivateAsLoggedIn.and.returnValue(true);

    http.get(appSessionUrl).subscribe({
      error: (err) => {
        expect(err.status).toBe(410);
        // The bus has cleared the signed-in state by now; the redirect still needs to know.
        expect(authMock.invalidateClientAuthAndGoLogin).toHaveBeenCalledOnceWith({
          sessionExpired: true,
          wasSignedIn: true,
        });
        done();
      },
    });

    httpMock.expectOne(appSessionUrl).flush('gone', { status: 410, statusText: 'Gone' });
  });

  it('on 410 to app headless session GET without stored token, does not force login redirect', (done) => {
    const authMock = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;

    http.get(appSessionUrl).subscribe({
      error: (err) => {
        expect(err.status).toBe(410);
        expect(authMock.invalidateClientAuthAndGoLogin).not.toHaveBeenCalled();
        expect(authMock.clearStaleClientSession).not.toHaveBeenCalled();
        done();
      },
    });

    const r1 = httpMock.expectOne(appSessionUrl);
    r1.flush('gone', { status: 410, statusText: 'Gone' });
  });
});
