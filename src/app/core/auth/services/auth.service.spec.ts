import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Subject, firstValueFrom, of, throwError } from 'rxjs';
import { authGuard } from '../guards/auth.guard';
import { ALLAUTH_LOGIN_URL } from '../headless/allauth-auth.hooks';
import type { AuthenticatedResponse, ConfigurationResponse } from '../headless/headless-api.types';
import {
  ALLAUTH_SESSION_TOKEN_STORAGE_KEY,
  HeadlessAppTokenService,
} from '../headless/headless-app-token.service';
import { AllauthAuthChangeBus } from '../headless/allauth-auth-change.bus';
import { HeadlessAuthApiService } from '../headless/headless-auth-api.service';
import { AuthService } from './auth.service';

const mockUser = {
  id: 1,
  display: 'Test',
  has_usable_password: true,
  email: 't@example.com',
};

function authedResponse(): AuthenticatedResponse {
  return {
    status: 200,
    data: { user: mockUser, methods: [] },
    meta: { is_authenticated: true },
  };
}

const profileApiPayload = {
  id: '1',
  name: 'Test',
  email: 't@example.com',
  phone: '',
  is_active: true,
  is_profile_completed: false,
  bio: '',
  project_summary: '',
  project_url: '',
  job_title: '',
  created_at: '',
  updated_at: '',
  permissions: [{ code_name: 'portal_access', name: 'Portal' }],
};

describe('AuthService (app / headless)', () => {
  let service: AuthService;
  let headless: jasmine.SpyObj<HeadlessAuthApiService>;
  let tokenStore: HeadlessAppTokenService;
  let routerMock: {
    url: string;
    navigated: boolean;
    getCurrentNavigation: () => null;
    events: Subject<unknown>;
    routerState: { snapshot: { root: unknown } };
    navigate: jasmine.Spy;
    navigateByUrl: jasmine.Spy;
    parseUrl: jasmine.Spy;
  };

  let httpClientMock: {
    get: jasmine.Spy;
    put: jasmine.Spy;
    post: jasmine.Spy;
    patch: jasmine.Spy;
    delete: jasmine.Spy;
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    headless = jasmine.createSpyObj<HeadlessAuthApiService>('HeadlessAuthApiService', [
      'getConfig',
      'getBrowserConfig',
      'getAuth',
      'getSession',
      'getBrowserSession',
      'login',
      'signup',
      'deleteSession',
      'deleteBrowserSession',
      'verifyEmail',
      'redirectToProvider',
      'refreshToken',
    ]);
    const mockConfig: ConfigurationResponse = {
      status: 200,
      data: {
        account: {
          authentication_method: 'email',
          is_open_for_signup: true,
          email_verification_by_code_enabled: false,
          login_by_code_enabled: false,
        },
      },
    };
    headless.getConfig.and.returnValue(of(mockConfig));
    headless.getAuth.and.returnValue(
      of({
        status: 200,
        data: { user: mockUser, methods: [] },
        meta: { is_authenticated: true },
      } as AuthenticatedResponse)
    );
    headless.getSession.and.returnValue(
      of({
        status: 200,
        data: { user: mockUser, methods: [] },
        meta: { is_authenticated: true },
      } as AuthenticatedResponse)
    );
    headless.getBrowserSession.and.returnValue(
      of({
        status: 200,
        data: { user: mockUser, methods: [] },
        meta: { is_authenticated: true },
      } as AuthenticatedResponse)
    );
    headless.getBrowserConfig.and.returnValue(
      of({
        status: 200,
        data: {
          account: {
            authentication_method: 'email',
            is_open_for_signup: true,
            email_verification_by_code_enabled: false,
            login_by_code_enabled: false,
          },
        },
      } as ConfigurationResponse)
    );
    headless.redirectToProvider.and.returnValue(Promise.resolve({ kind: 'form_submitted' }));
    headless.deleteSession.and.returnValue(of(null));
    headless.deleteBrowserSession.and.returnValue(of(null));
    routerMock = {
      url: '/account/login?next=%2Faccount%2Fproviders',
      navigated: true,
      getCurrentNavigation: () => null,
      events: new Subject<unknown>(),
      routerState: { snapshot: { root: null } },
      navigate: jasmine.createSpy('navigate').and.resolveTo(true),
      navigateByUrl: jasmine.createSpy('navigateByUrl'),
      parseUrl: jasmine
        .createSpy('parseUrl')
        .and.returnValue({ queryParams: { next: '/account/providers' } }),
    };

    httpClientMock = {
      get: jasmine.createSpy('httpGet').and.returnValue(of(profileApiPayload)),
      put: jasmine.createSpy('httpPut').and.returnValue(of({})),
      post: jasmine.createSpy('httpPost').and.returnValue(of({})),
      patch: jasmine.createSpy('httpPatch').and.returnValue(of({})),
      delete: jasmine.createSpy('httpDelete').and.returnValue(of(void 0)),
    };

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: HttpClient, useValue: httpClientMock },
        { provide: Router, useValue: routerMock },
        { provide: HeadlessAuthApiService, useValue: headless },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            getCurrentLang: () => 'en',
            onLangChange: of({ lang: 'en' }),
          },
        },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'success',
            'error',
            'warning',
            'info',
          ]),
        },
      ],
    });
    service = TestBed.inject(AuthService);
    tokenStore = TestBed.inject(HeadlessAppTokenService);
  });

  it('hydrates provisional user from localStorage when session token exists', () => {
    localStorage.setItem('sessionToken', 'tok');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: '1',
        name: 'Cached',
        email: 'c@example.com',
        phone: '',
        is_active: true,
        is_profile_completed: true,
        permissions: ['portal_access'],
        is_staff: true,
      })
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: HttpClient, useValue: httpClientMock },
        { provide: Router, useValue: routerMock },
        { provide: HeadlessAuthApiService, useValue: headless },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            getCurrentLang: () => 'en',
            onLangChange: of({ lang: 'en' }),
          },
        },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'warning',
            'error',
            'success',
            'info',
          ]),
        },
      ],
    });
    const hydrated = TestBed.inject(AuthService);
    expect(hydrated.hasProvisionalSession()).toBe(true);
    expect(hydrated.authReady()).toBe(true);
    expect(hydrated.getCurrentUser()?.permissions).toEqual(['portal_access']);
    expect(hydrated.canActivateAsLoggedIn()).toBe(true);
  });

  it('bootstrapOnce merges normalized permissions from profile when authenticated', async () => {
    await service.bootstrapOnce();
    expect(httpClientMock.get).toHaveBeenCalled();
    expect(service.getCurrentUser()?.permissions).toEqual(['portal_access']);
  });

  it('bootstrapOnce keeps cached permissions when profile fetch fails', async () => {
    localStorage.setItem('sessionToken', 'tok');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: '1',
        name: 'Cached',
        email: 'c@example.com',
        phone: '',
        is_active: true,
        is_profile_completed: true,
        permissions: ['portal_access'],
        is_staff: true,
      })
    );
    TestBed.resetTestingModule();
    httpClientMock.get.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    headless.getAuth.and.returnValue(of(authedResponse()));
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: HttpClient, useValue: httpClientMock },
        { provide: Router, useValue: routerMock },
        { provide: HeadlessAuthApiService, useValue: headless },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            getCurrentLang: () => 'en',
            onLangChange: of({ lang: 'en' }),
          },
        },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'warning',
            'error',
            'success',
            'info',
          ]),
        },
      ],
    });
    const svc = TestBed.inject(AuthService);
    await svc.bootstrapOnce();
    expect(svc.getCurrentUser()?.permissions).toEqual(['portal_access']);
    expect(svc.bootstrapDone()).toBe(true);
  });

  /** An AuthService restored from a cached login of `cachedId`, whose profile request
   *  stays in flight until the returned subject settles. */
  function serviceWithCachedUser(cachedId: string): {
    svc: AuthService;
    profile: Subject<unknown>;
  } {
    localStorage.setItem('sessionToken', 'tok');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: cachedId,
        name: 'Cached',
        email: 'c@example.com',
        phone: '',
        is_active: true,
        is_profile_completed: true,
        permissions: ['portal_access'],
        is_staff: true,
      })
    );
    TestBed.resetTestingModule();
    const profile = new Subject<unknown>();
    httpClientMock.get.and.returnValue(profile);
    headless.getAuth.and.returnValue(of(authedResponse()));
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: HttpClient, useValue: httpClientMock },
        { provide: Router, useValue: routerMock },
        { provide: HeadlessAuthApiService, useValue: headless },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            getCurrentLang: () => 'en',
            onLangChange: of({ lang: 'en' }),
          },
        },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'warning',
            'error',
            'success',
            'info',
          ]),
        },
      ],
    });
    return { svc: TestBed.inject(AuthService), profile };
  }

  it('bootstrapOnce keeps protected routes ready while the profile loads', async () => {
    // Arrange — a cached login; the session confirms it, the profile is still in flight
    const { svc, profile } = serviceWithCachedUser(String(mockUser.id));

    // Act
    const done = svc.bootstrapOnce();

    // Assert — guards evaluated now don't wait a round trip for the profile
    expect(svc.bootstrapDone()).toBe(false);
    expect(svc.authReady()).toBe(true);
    profile.error(new HttpErrorResponse({ status: 500 }));
    await done;
    expect(svc.bootstrapDone()).toBe(true);
    expect(svc.hasProvisionalSession()).toBe(false);
  });

  it("bootstrapOnce doesn't lend the cached user's access to a different session user", async () => {
    // Arrange — the browser cached user 2, but the session token now belongs to user 1
    const { svc, profile } = serviceWithCachedUser('2');

    // Act
    const done = svc.bootstrapOnce();

    // Assert — guards wait for user 1's own profile; nothing of user 2's is kept
    expect(svc.authReady()).toBe(false);
    expect(svc.getCurrentUser()?.permissions ?? []).toEqual([]);
    expect(svc.getCurrentUser()?.is_staff).not.toBe(true);
    profile.error(new HttpErrorResponse({ status: 500 }));
    await done;
    expect(svc.authReady()).toBe(true);
  });

  it('bootstrapOnce authenticates when session token exists in localStorage (new tab)', async () => {
    localStorage.setItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY, 'shared-tab-token');
    headless.getAuth.and.returnValue(of(authedResponse()));
    await service.bootstrapOnce();
    expect(service.isAuthenticated()).toBe(true);
    expect(headless.getAuth).toHaveBeenCalled();
  });

  it('bootstrapOnce falls back to browser session when app session is not established', async () => {
    const anonymous = {
      status: 200,
      data: { methods: [] },
      meta: { is_authenticated: false },
    } as unknown as AuthenticatedResponse;
    headless.getAuth.and.returnValue(of(anonymous));
    headless.getBrowserSession.and.returnValue(of(authedResponse()));
    headless.getBrowserSession.calls.reset();
    await service.bootstrapOnce();
    expect(headless.getBrowserSession).toHaveBeenCalled();
    expect(service.isAuthenticated()).toBe(true);
  });

  it('handleCrossTabSessionTokenChange reloads a signed-in tab when the token is cleared in another tab', () => {
    tokenStore.setSessionToken('shared');
    spyOn(service, 'canActivateAsLoggedIn').and.returnValue(true);
    const reloadPage = spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage');
    localStorage.removeItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY); // the other tab's removal
    const fn = (
      service as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
    ).handleCrossTabSessionTokenChange;
    fn.call(service, {
      key: ALLAUTH_SESSION_TOKEN_STORAGE_KEY,
      storageArea: localStorage,
      oldValue: 'shared',
      newValue: null,
    } as StorageEvent);
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBe('1');
    expect(routerMock.navigate).not.toHaveBeenCalled();
    sessionStorage.removeItem('auth.signedOutInAnotherTab');
  });

  it('handleCrossTabSessionTokenChange syncs auth when token set in another tab', (done) => {
    const fn = (
      service as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
    ).handleCrossTabSessionTokenChange;
    headless.getSession.and.returnValue(of(authedResponse()));
    localStorage.setItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY, 'new-shared-token'); // the other tab's write
    fn.call(service, {
      key: ALLAUTH_SESSION_TOKEN_STORAGE_KEY,
      storageArea: localStorage,
      oldValue: null,
      newValue: 'new-shared-token',
    } as StorageEvent);
    setTimeout(() => {
      expect(headless.getSession).toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    }, 0);
  });

  it('applyMetaTokens persists session_token, access_token and refresh_token', () => {
    service.applyMetaTokens({
      is_authenticated: true,
      session_token: 'sess-1',
      access_token: 'acc-1',
      refresh_token: 'ref-1',
    });
    expect(tokenStore.getSessionToken()).toBe('sess-1');
    expect(tokenStore.getAccessToken()).toBe('acc-1');
    expect(tokenStore.getRefreshToken()).toBe('ref-1');
  });

  it('applyHeadlessSuccess does not call getSession when user and access_token are present', (done) => {
    const first: AuthenticatedResponse = {
      status: 200,
      data: { user: mockUser, methods: [] },
      meta: { is_authenticated: true, access_token: 'a', session_token: 's' },
    };
    const sessionCalls = headless.getSession.calls.count();
    service.applyHeadlessSuccess(first, { fetchProfile: false }).subscribe(() => {
      expect(headless.getSession.calls.count()).toBe(sessionCalls);
      expect(tokenStore.getAccessToken()).toBe('a');
      expect(tokenStore.getSessionToken()).toBe('s');
      done();
    });
  });

  it('applyHeadlessSuccess fetches session when authenticated but user missing in first response', (done) => {
    const first = {
      status: 200,
      data: { methods: [] },
      meta: { is_authenticated: true },
    } as unknown as AuthenticatedResponse;
    let calls = 0;
    headless.getSession.and.callFake(() => {
      calls++;
      return of(authedResponse());
    });

    service.applyHeadlessSuccess(first, { fetchProfile: false }).subscribe(() => {
      expect(calls).toBeGreaterThan(0);
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('sessionRecheckAfter401 returns true and updates state when getSession is authenticated', (done) => {
    tokenStore.setSessionToken('recheck-token');
    headless.getSession.and.returnValue(of(authedResponse()));
    service.sessionRecheckAfter401().subscribe((ok) => {
      expect(ok).toBe(true);
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('sessionRecheckAfter401 returns false on getSession error', (done) => {
    tokenStore.setSessionToken('recheck-token');
    headless.getSession.and.returnValue(throwError(() => new Error('net')));
    service.sessionRecheckAfter401().subscribe((ok) => {
      expect(ok).toBe(false);
      done();
    });
  });

  it('sessionRecheckAfter401 skips getSession when no session or refresh token', (done) => {
    headless.getSession.calls.reset();
    service.sessionRecheckAfter401().subscribe((ok) => {
      expect(ok).toBe(false);
      expect(headless.getSession).not.toHaveBeenCalled();
      done();
    });
  });

  it('sessionRecheckAfter401 finishes a recheck whose waiters all cancelled, so the next one runs', () => {
    tokenStore.setSessionToken('recheck-token');
    const probe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValue(probe);
    service.sessionRecheckAfter401().subscribe().unsubscribe();

    probe.next(authedResponse());
    probe.complete();
    headless.getSession.and.returnValue(of(authedResponse()));
    let answer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (answer = ok));

    expect(headless.getSession).toHaveBeenCalledTimes(2);
    expect(answer).toBe(true);
  });

  it('sessionRecheckAfter401 shares one probe among the requests that wait on it', () => {
    tokenStore.setSessionToken('recheck-token');
    const probe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValue(probe);
    const answers: boolean[] = [];
    service.sessionRecheckAfter401().subscribe((ok) => answers.push(ok));
    service.sessionRecheckAfter401().subscribe((ok) => answers.push(ok));

    probe.next(authedResponse());
    probe.complete();

    expect(headless.getSession).toHaveBeenCalledTimes(1);
    expect(answers).toEqual([true, true]);
  });

  it('sessionRecheckAfter401 probes a newer session itself instead of joining the old one', () => {
    tokenStore.setSessionToken('old-token');
    const oldProbe = new Subject<AuthenticatedResponse>();
    const newProbe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValues(oldProbe, newProbe);
    let oldAnswer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (oldAnswer = ok));
    tokenStore.setSessionToken('new-token');
    let newAnswer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (newAnswer = ok));

    oldProbe.error(new Error('401'));
    let joinedAnswer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (joinedAnswer = ok));
    newProbe.next(authedResponse());
    newProbe.complete();

    expect(headless.getSession).toHaveBeenCalledTimes(2);
    expect(oldAnswer).toBe(false);
    expect(newAnswer).toBe(true);
    expect(joinedAnswer).toBe(true);
  });

  it('sessionRecheckAfter401 applies nothing when another sign-in replaced the session it probed', () => {
    tokenStore.setSessionToken('old-token');
    const probe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValue(probe);
    let answer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (answer = ok));

    tokenStore.setSessionToken('new-token');
    probe.next({
      ...authedResponse(),
      meta: { is_authenticated: true, session_token: 'old-token' },
    });
    probe.complete();

    expect(answer).toBe(false);
    expect(tokenStore.getSessionToken()).toBe('new-token');
    expect(service.isAuthenticated()).toBe(false);
  });

  it('a recheck probe that finds the session ended leaves navigation to the recheck', () => {
    const internals = service as unknown as {
      redirectPrimed: boolean;
      prevAuthForRedirect: unknown;
    };
    internals.redirectPrimed = true;
    internals.prevAuthForRedirect = authedResponse();
    tokenStore.setSessionToken('expired-token');
    const probe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValue(probe);
    service.sessionRecheckAfter401().subscribe();

    TestBed.inject(AllauthAuthChangeBus).emit({
      status: 401,
      data: { flows: [] },
      meta: { is_authenticated: false },
    });

    expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    probe.error(new Error('401'));
  });

  it('a sign-in adopted while a recheck runs still navigates', () => {
    const internals = service as unknown as {
      redirectPrimed: boolean;
      prevAuthForRedirect: unknown;
    };
    internals.redirectPrimed = true;
    internals.prevAuthForRedirect = {
      status: 401,
      data: { flows: [] },
      meta: { is_authenticated: false },
    };
    tokenStore.setSessionToken('expired-token');
    const probe = new Subject<AuthenticatedResponse>();
    headless.getSession.and.returnValue(probe);
    service.sessionRecheckAfter401().subscribe();

    TestBed.inject(AllauthAuthChangeBus).emit(authedResponse());

    expect(routerMock.navigateByUrl).toHaveBeenCalled();
    probe.error(new Error('401'));
  });

  it('sessionRecheckAfter401 answers false when its refresh was discarded', () => {
    localStorage.setItem('headless_refresh_token', 'old-refresh');
    const refresh = new Subject<{
      status: 200;
      data: { access_token: string; refresh_token?: string };
    }>();
    headless.refreshToken.and.returnValue(refresh);
    let answer: boolean | undefined;
    service.sessionRecheckAfter401().subscribe((ok) => (answer = ok));

    tokenStore.clear();
    refresh.next({ status: 200, data: { access_token: 'a2', refresh_token: 'r2' } });
    refresh.complete();

    expect(answer).toBe(false);
  });

  it('sessionRecheckAfter401 answers true when its refresh was stored', () => {
    localStorage.setItem('headless_refresh_token', 'old-refresh');
    headless.refreshToken.and.callFake(() => {
      localStorage.setItem('headless_refresh_token', 'r2');
      return of({ status: 200 as const, data: { access_token: 'a2', refresh_token: 'r2' } });
    });
    let answer: boolean | undefined;

    service.sessionRecheckAfter401().subscribe((ok) => (answer = ok));

    expect(answer).toBe(true);
  });

  it('invalidateClientAuthAndGoLogin goes to login for a caller that knew someone was signed in', () => {
    // On a page that needs a login
    routerMock.routerState.snapshot.root = { routeConfig: { canActivate: [authGuard] } };
    routerMock.url = '/account/profile?tab=keys';

    service.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });

    // The next sign-in comes back to the page
    expect(routerMock.navigate).toHaveBeenCalledWith([ALLAUTH_LOGIN_URL], {
      queryParams: { next: '/account/profile?tab=keys' },
    });
  });

  it('invalidateClientAuthAndGoLogin reports a login page that fails to open and can try again', async () => {
    routerMock.routerState.snapshot.root = { routeConfig: { canActivate: [authGuard] } };
    routerMock.navigate.and.rejectWith(new Error('chunk failed'));
    const logged = spyOn(console, 'error');

    service.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    await new Promise((r) => setTimeout(r));
    service.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    await new Promise((r) => setTimeout(r));

    expect(logged).toHaveBeenCalledWith('[auth] Failed to open the login page', jasmine.any(Error));
    expect(routerMock.navigate).toHaveBeenCalledTimes(2);
  });

  it('logout clears client auth before server session delete', async () => {
    tokenStore.setSessionToken('stale');
    spyOnProperty(document, 'cookie', 'get').and.returnValue('sessionid=stale-cookie; Path=/');
    headless.deleteSession.and.callFake(() => {
      expect(tokenStore.getSessionToken()).toBeNull();
      return of({ status: 200 });
    });
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    await firstValueFrom(service.logout());
    expect(headless.deleteSession).toHaveBeenCalled();
    expect(headless.deleteBrowserSession).toHaveBeenCalled();
    expect(tokenStore.isSessionCookieFallbackBlocked()).toBeTrue();
  });

  it('logout goes to login without a return page by default', async () => {
    headless.deleteSession.and.returnValue(of({ status: 200 }));
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    await firstValueFrom(service.logout());
    expect(routerMock.navigate).toHaveBeenCalledWith([ALLAUTH_LOGIN_URL]);
  });

  it('logout with a return page sends the next sign-in back to it', async () => {
    const consent = '/oauth/authorize?client_id=https%3A%2F%2Fclaude.ai%2Fx&state=a';
    headless.deleteSession.and.returnValue(of({ status: 200 }));
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    await firstValueFrom(service.logout(consent));
    expect(routerMock.navigate).toHaveBeenCalledWith([ALLAUTH_LOGIN_URL], {
      queryParams: { next: consent },
    });
  });

  it('logout with a landing page opens it instead of the login page', async () => {
    headless.deleteSession.and.returnValue(of({ status: 200 }));
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    await firstValueFrom(service.logout(undefined, '/account/password/reset'));
    expect(routerMock.navigate).toHaveBeenCalledWith(['/account/password/reset']);
    expect(routerMock.navigate).not.toHaveBeenCalledWith([ALLAUTH_LOGIN_URL]);
  });

  it('logout with a landing page stays on a page the user moved to meanwhile', () => {
    const deleted = new Subject<{ status: number }>();
    headless.deleteSession.and.returnValue(deleted);
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    service.logout(undefined, '/account/password/reset').subscribe();
    routerMock.url = '/gallery';
    deleted.next({ status: 200 });
    deleted.complete();
    expect(headless.deleteSession).toHaveBeenCalled();
    expect(routerMock.navigate).not.toHaveBeenCalled();
  });

  it('logout with a landing page still opens it after a tab switch on the same page', () => {
    const deleted = new Subject<{ status: number }>();
    headless.deleteSession.and.returnValue(deleted);
    headless.deleteBrowserSession.and.returnValue(of({ status: 200 }));
    routerMock.url = '/developer';
    service.logout(undefined, '/account/password/reset').subscribe();
    routerMock.url = '/developer?tab=stats';
    deleted.next({ status: 200 });
    deleted.complete();
    expect(routerMock.navigate).toHaveBeenCalledWith(['/account/password/reset']);
  });

  it('startGoogleOAuth with login clears stale auth state and browser session before redirect', async () => {
    tokenStore.setSessionToken('stale-token');
    localStorage.setItem('headless_access_token', 'stale-access');
    headless.redirectToProvider.and.returnValue(
      Promise.resolve({ kind: 'error', message: 'backend refused' })
    );
    await service.startGoogleOAuth('http://localhost/cb', 'login');
    expect(tokenStore.getSessionToken()).toBeNull();
    expect(headless.deleteBrowserSession).toHaveBeenCalled();
    expect(headless.redirectToProvider).toHaveBeenCalled();
  });

  it('LOGGED_IN auth event navigates to query next URL when not on OAuth callback', async () => {
    const fn = (
      service as unknown as { handleAuthChangeEvent: (...args: unknown[]) => Promise<void> }
    ).handleAuthChangeEvent;
    await fn.call(service, 'LOGGED_IN', {});
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/account/providers');
  });

  it('FLOW_UPDATED keeps the return page on the next step', async () => {
    const consent = '/oauth/authorize?client_id=https:%2F%2Fclaude.ai%2Fx&state=a%26b';
    routerMock.parseUrl.and.returnValue({ queryParams: { next: consent } });
    const fn = (
      service as unknown as { handleAuthChangeEvent: (...args: unknown[]) => Promise<void> }
    ).handleAuthChangeEvent;
    await fn.call(service, 'FLOW_UPDATED', {
      status: 401,
      data: { flows: [{ id: 'mfa_authenticate', is_pending: true, types: ['totp'] }] },
      meta: { is_authenticated: false },
    });
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith(
      `/account/authenticate/totp?next=${encodeURIComponent(consent)}`
    );
  });

  it('FLOW_UPDATED drops a next that names another origin', async () => {
    routerMock.parseUrl.and.returnValue({ queryParams: { next: '//evil.example/cb' } });
    const fn = (
      service as unknown as { handleAuthChangeEvent: (...args: unknown[]) => Promise<void> }
    ).handleAuthChangeEvent;
    await fn.call(service, 'FLOW_UPDATED', {
      status: 401,
      data: { flows: [{ id: 'mfa_authenticate', is_pending: true, types: ['totp'] }] },
      meta: { is_authenticated: false },
    });
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/account/authenticate/totp');
  });

  it('LOGGED_IN defers navigation when on provider OAuth callback route', async () => {
    routerMock.url = '/account/provider/callback?next=%2Fgallery';
    routerMock.parseUrl.and.returnValue({ queryParams: { next: '/gallery' } });
    routerMock.navigateByUrl.calls.reset();
    const fn = (
      service as unknown as { handleAuthChangeEvent: (...args: unknown[]) => Promise<void> }
    ).handleAuthChangeEvent;
    await fn.call(service, 'LOGGED_IN', {});
    expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
  });

  it('bootstrapSessionAfterOAuthRedirect works when session is backed only by readable sessionid cookie', (done) => {
    spyOnProperty(document, 'cookie', 'get').and.returnValue('sessionid=oauth-cookie-seed; Path=/');
    headless.getBrowserSession.and.returnValue(of(authedResponse()));
    headless.getSession.calls.reset();

    service.bootstrapSessionAfterOAuthRedirect({ fetchProfile: false }).subscribe(() => {
      expect(tokenStore.getSessionToken()).toBe('oauth-cookie-seed');
      expect(headless.getSession).not.toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('bootstrapSessionAfterOAuthRedirect skips app session when browser session is established', (done) => {
    headless.getBrowserSession.and.returnValue(of(authedResponse()));
    headless.getSession.calls.reset();
    service.bootstrapSessionAfterOAuthRedirect({ fetchProfile: false }).subscribe(() => {
      expect(headless.getSession).not.toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('bootstrapSessionAfterOAuthRedirect unwraps HTTP 401 on browser session then uses app session', (done) => {
    headless.getBrowserSession.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: {
              status: 401,
              data: { methods: [] },
              meta: { is_authenticated: false },
            },
          })
      )
    );
    headless.getSession.calls.reset();
    headless.getSession.and.returnValue(of(authedResponse()));
    service.bootstrapSessionAfterOAuthRedirect({ fetchProfile: false }).subscribe(() => {
      expect(headless.getSession).toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('bootstrapSessionAfterOAuthRedirect unwraps bare HTTP 401 on browser session (no JSON body)', (done) => {
    headless.getBrowserSession.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }))
    );
    headless.getSession.calls.reset();
    headless.getSession.and.returnValue(of(authedResponse()));
    service.bootstrapSessionAfterOAuthRedirect({ fetchProfile: false }).subscribe(() => {
      expect(headless.getSession).toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('bootstrapSessionAfterOAuthRedirect uses app session when browser anonymous', (done) => {
    const anonymous = {
      status: 200,
      data: { methods: [] },
      meta: { is_authenticated: false },
    } as unknown as AuthenticatedResponse;
    headless.getBrowserSession.and.returnValue(of(anonymous));
    headless.getSession.and.returnValue(of(authedResponse()));
    service.bootstrapSessionAfterOAuthRedirect({ fetchProfile: false }).subscribe(() => {
      expect(headless.getSession).toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
      done();
    });
  });

  it('listApiKeys GET /api-keys/ and parses rows', async () => {
    httpClientMock.get.and.returnValue(of([{ id: '1', name: 'A', masked_key: 'mk' }]));
    const rows = await firstValueFrom(service.listApiKeys());
    expect(rows.length).toBe(1);
    expect(rows[0]?.maskedKey).toBe('mk');
    const url = httpClientMock.get.calls.mostRecent().args[0] as string;
    expect(url.endsWith('/api-keys/')).toBe(true);
  });

  it('createApiKey POST body and parses create payload', async () => {
    httpClientMock.post.and.returnValue(
      of({ id: '2', name: 'B', masked_key: 'x', raw_key: 'secret' })
    );
    const r = await firstValueFrom(service.createApiKey({ name: 'B' }));
    expect(httpClientMock.post.calls.mostRecent().args[1]).toEqual({ name: 'B' });
    expect(r.rawKey).toBe('secret');
    expect(r.key.id).toBe('2');
  });

  it('updateApiKey PATCH returns normalized row', async () => {
    httpClientMock.patch.and.returnValue(
      of({ id: '9', name: 'Renamed', masked_key: 'z', revoked: false })
    );
    const row = await firstValueFrom(service.updateApiKey('9', { name: 'Renamed' }));
    expect(row.name).toBe('Renamed');
    const patchUrl = httpClientMock.patch.calls.mostRecent().args[0] as string;
    expect(patchUrl).toContain('/api-keys/');
    expect(patchUrl).toContain('9');
  });

  it('deleteApiKey encodes id in URL segment', async () => {
    await firstValueFrom(service.deleteApiKey('abc/def'));
    const delUrl = httpClientMock.delete.calls.mostRecent().args[0] as string;
    expect(delUrl).toContain('abc%2Fdef');
  });

  describe('preferred language sync', () => {
    it('saves the UI language when the profile has a different preferred language', () => {
      service.applyProfileFromApi({ ...profileApiPayload, preferred_language: 'ar' });

      expect(httpClientMock.put).toHaveBeenCalledOnceWith(
        jasmine.stringMatching(/\/auth\/profile\/$/),
        { preferred_language: 'en' }
      );
    });

    it('does not save when the preferred language already matches the UI language', () => {
      service.applyProfileFromApi({ ...profileApiPayload, preferred_language: 'en' });

      expect(httpClientMock.put).not.toHaveBeenCalled();
    });

    it('does not save when the profile has no preferred language', () => {
      service.applyProfileFromApi(profileApiPayload);

      expect(httpClientMock.put).not.toHaveBeenCalled();
    });
  });

  describe('readNextQueryParam()', () => {
    const readNext = (svc: AuthService) =>
      (svc as unknown as { readNextQueryParam(): string }).readNextQueryParam();

    it('returns the `next` param when it is a valid internal path', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: { next: '/dashboard' } });
      expect(readNext(service)).toBe('/dashboard');
    });

    it('falls back to `returnUrl` when `next` is absent', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: { returnUrl: '/recitations' } });
      expect(readNext(service)).toBe('/recitations');
    });

    it('falls back to default when both params are absent', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: {} });
      expect(readNext(service)).toBe('/gallery');
    });

    it('rejects an absolute URL (http://…) and falls back to default', () => {
      routerMock.parseUrl.and.returnValue({
        queryParams: { next: 'http://evil.com/steal' },
      });
      expect(readNext(service)).toBe('/gallery');
    });

    it('rejects a protocol-relative URL starting with //', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: { next: '//evil.com/steal' } });
      expect(readNext(service)).toBe('/gallery');
    });

    it('rejects a protocol-relative URL starting with /\\', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: { next: '/\\evil.com' } });
      expect(readNext(service)).toBe('/gallery');
    });

    it('falls back to default when `next` is an empty string', () => {
      routerMock.parseUrl.and.returnValue({ queryParams: { next: '' } });
      expect(readNext(service)).toBe('/gallery');
    });
  });
});
