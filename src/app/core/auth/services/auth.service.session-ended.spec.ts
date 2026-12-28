import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanActivateFn, CanDeactivateFn, provideRouter, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { authGuard } from '../guards/auth.guard';
import type { AuthenticatedResponse, ConfigurationResponse } from '../headless/headless-api.types';
import { AllauthAuthChangeBus } from '../headless/allauth-auth-change.bus';
import { HeadlessAuthApiService } from '../headless/headless-auth-api.service';
import { AuthService } from './auth.service';

@Component({ standalone: true, template: '' })
class BlankComponent {}

/** What allauth answers for a session token whose session exists but isn't signed in. */
const notSignedIn = (): Observable<never> =>
  throwError(
    () =>
      new HttpErrorResponse({
        status: 401,
        error: { status: 401, data: { flows: [] }, meta: { is_authenticated: false } },
      })
  );

/** Holds a navigation to `/slow` until the test lets it through. */
let slowGate: Subject<boolean>;
const slowGuard: CanActivateFn = () => slowGate;
const editorGuard: CanDeactivateFn<unknown> = () => editorLetsGo;

/** Whether `/editor` lets the visitor leave, like an editor holding edits it can't save. */
let editorLetsGo: boolean;

/**
 * B45: a cached login whose session turns out to have ended. Public pages clear it quietly
 * and stay put; only a page that needs a login goes to sign in with "session expired".
 */
describe('AuthService when a cached session has ended', () => {
  let router: Router;
  let message: jasmine.SpyObj<NzMessageService>;
  let headless: jasmine.SpyObj<HeadlessAuthApiService>;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // A login cached by an earlier visit.
    localStorage.setItem('sessionToken', 'old-token');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: '4',
        name: 'Cached',
        email: 'c@example.com',
        phone: '',
        is_active: true,
        is_profile_completed: true,
        permissions: ['portal_access'],
        is_staff: false,
      })
    );
    slowGate = new Subject<boolean>();
    editorLetsGo = true;
    headless = jasmine.createSpyObj<HeadlessAuthApiService>('HeadlessAuthApiService', [
      'getAuth',
      'getConfig',
      'getSession',
      'getBrowserSession',
    ]);
    headless.getAuth.and.callFake(notSignedIn);
    headless.getSession.and.callFake(notSignedIn);
    headless.getBrowserSession.and.callFake(notSignedIn);
    headless.getConfig.and.returnValue(
      of({ status: 200, data: { account: {} } } as unknown as ConfigurationResponse)
    );
    message = jasmine.createSpyObj<NzMessageService>('NzMessageService', [
      'warning',
      'error',
      'success',
      'info',
    ]);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'for-publishers', component: BlankComponent },
          { path: 'gallery', component: BlankComponent },
          { path: 'account/profile', canActivate: [authGuard], component: BlankComponent },
          // The login check passes first (parent), then the page holds the navigation (child).
          {
            path: 'slow',
            canActivate: [authGuard],
            children: [{ path: '', canActivate: [slowGuard], component: BlankComponent }],
          },
          {
            path: 'editor',
            canActivate: [authGuard],
            canDeactivate: [editorGuard],
            component: BlankComponent,
          },
          // A public page held by a guard that isn't a login check.
          { path: 'slow-public', canActivate: [slowGuard], component: BlankComponent },
          { path: 'account/login', component: BlankComponent },
        ]),
        { provide: HeadlessAuthApiService, useValue: headless },
        { provide: HttpClient, useValue: jasmine.createSpyObj('HttpClient', ['get']) },
        { provide: NzMessageService, useValue: message },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            getCurrentLang: () => 'en',
            onLangChange: of({ lang: 'en' }),
          },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.clear();
  });

  async function open(url: string): Promise<void> {
    const done = router.navigateByUrl(url);
    TestBed.tick(); // runs the effect behind the guards' waitUntilAuthReady()
    await done;
  }

  it('keeps a visitor on a public page and signs them out quietly', async () => {
    // Arrange — the cached login opens the landing page
    const auth = TestBed.inject(AuthService);
    await open('/for-publishers');

    // Act — startup learns the session is no longer signed in
    await auth.bootstrapOnce();
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(router.url).toBe('/for-publishers');
    expect(message.warning).not.toHaveBeenCalled();
    expect(auth.getCurrentUser()).toBeNull();
    expect(localStorage.getItem('sessionToken')).toBeNull();
  });

  it('sends a visitor on a page that needs a login to sign in, saying the session expired', async () => {
    // Arrange — the cached login lets the profile page open
    const auth = TestBed.inject(AuthService);
    await open('/account/profile');

    // Act
    await auth.bootstrapOnce();
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
    expect(auth.getCurrentUser()).toBeNull();
  });

  it('decides once a navigation in flight has landed', async () => {
    // Arrange — the cached login is on its way to a protected page when the session ends
    const auth = TestBed.inject(AuthService);
    await open('/for-publishers');
    const nav = router.navigateByUrl('/slow');
    await new Promise((r) => setTimeout(r));
    TestBed.tick(); // the login check passes on the cached login
    await new Promise((r) => setTimeout(r));

    // Act — the startup check ends the session while the page is still loading
    await auth.bootstrapOnce();
    slowGate.next(true);
    slowGate.complete();
    await nav;
    await new Promise((r) => setTimeout(r));

    // Assert — it went to sign in once, from the protected page
    expect(router.url).toBe('/account/login?next=%2Fslow');
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
  });

  it('waits for the navigation that replaced the one in flight', async () => {
    // Arrange — on a protected page, heading to another one that is still loading
    const auth = TestBed.inject(AuthService);
    await open('/account/profile');
    const slow = router.navigateByUrl('/slow');
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    await new Promise((r) => setTimeout(r));

    // Act — the session ends, then the visitor goes to a public page instead
    await auth.bootstrapOnce();
    await open('/for-publishers');
    await slow;
    await new Promise((r) => setTimeout(r));

    // Assert — judged on the public page they landed on
    expect(router.url).toBe('/for-publishers');
    expect(message.warning).not.toHaveBeenCalled();
  });

  it('warns and redirects once when several requests report the same ended session', async () => {
    // Arrange — a protected page is still loading
    const auth = TestBed.inject(AuthService);
    await open('/account/profile');
    const slow = router.navigateByUrl('/slow');
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    const navigate = spyOn(router, 'navigate').and.callThrough();

    // Act — three failed requests end the session before it lands
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    slowGate.next(true);
    slowGate.complete();
    await slow;
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(router.url).toBe('/account/login?next=%2Fslow');
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('does not warn again for a request that reports the ended session after login', async () => {
    // Arrange — startup found the session ended and sent the visitor to sign in
    const auth = TestBed.inject(AuthService);
    await open('/account/profile');
    await auth.bootstrapOnce();
    await new Promise((r) => setTimeout(r));
    expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
    message.warning.calls.reset();

    // Act — a request sent before the session ended reports it late, then the visitor
    // tries a protected page without signing in
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    await new Promise((r) => setTimeout(r));
    await open('/account/profile');
    await new Promise((r) => setTimeout(r));

    // Assert — the login check gives its own reason, not a second "session expired"
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.MUST_LOGIN_TO_VIEW');
  });

  it('tries again, without a second warning, when a page kept the visitor from leaving', async () => {
    // Arrange — on an editor that, at first, won't let the visitor leave
    const auth = TestBed.inject(AuthService);
    await open('/editor');
    editorLetsGo = false;
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    await new Promise((r) => setTimeout(r));
    expect(router.url).toBe('/editor');

    // Act — the editor can let go now; a request sent earlier reports the same session end
    editorLetsGo = true;
    auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(router.url).toBe('/account/login?next=%2Feditor');
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
  });

  describe('when the server says a confirmed session is gone (410)', () => {
    const signedIn = {
      status: 200,
      data: {
        user: { id: 4, display: 'Cached', email: 'c@example.com', has_usable_password: true },
        methods: [],
      },
      meta: { is_authenticated: true },
    } as unknown as AuthenticatedResponse;

    /** What the interceptor does with a 410 from an app auth request while signed in. */
    function sessionGone(auth: AuthService): void {
      TestBed.inject(AllauthAuthChangeBus).emit({ status: 410, data: { flows: [] }, meta: {} });
      auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
    }

    beforeEach(() => {
      headless.getAuth.and.returnValue(of(signedIn));
      headless.getSession.and.returnValue(of(signedIn));
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(
        of({
          id: '4',
          name: 'Cached',
          email: 'c@example.com',
          phone: '',
          is_active: true,
          is_profile_completed: true,
          permissions: [{ code_name: 'portal_access', name: 'Portal' }],
        })
      );
    });

    it('sends a page that needs a login to sign in, saying the session expired', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await auth.bootstrapOnce();
      await open('/account/profile');

      // Act
      sessionGone(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
      expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
    });

    it('keeps a public page in place, signed out', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await auth.bootstrapOnce();
      await open('/for-publishers');

      // Act
      sessionGone(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/for-publishers');
      expect(auth.currentUser()).toBeNull();
      expect(message.warning).not.toHaveBeenCalled();
    });
  });

  describe('when another tab signs out', () => {
    let reloadPage: jasmine.Spy;

    beforeEach(() => {
      reloadPage = spyOn(
        AuthService.prototype as unknown as { reloadPage: () => void },
        'reloadPage'
      );
    });

    function tokenChangedInAnotherTab(
      auth: AuthService,
      oldValue: string | null,
      newValue: string | null
    ): void {
      (
        auth as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
      ).handleCrossTabSessionTokenChange({
        key: 'sessionToken',
        storageArea: localStorage,
        oldValue,
        newValue,
      } as StorageEvent);
    }

    /** The other tab removes the token, then this tab hears of it (as storage events do). */
    function signOutInAnotherTab(auth: AuthService): void {
      if (localStorage.getItem('sessionToken') === 'old-token') {
        localStorage.removeItem('sessionToken');
      }
      tokenChangedInAnotherTab(auth, 'old-token', null);
    }

    it('keeps a public page in place, signed out, and says why', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');

      // Act
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/for-publishers');
      expect(auth.currentUser()).toBeNull();
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
      expect(message.warning).not.toHaveBeenCalled();
    });

    /** allauth's answer for a signed-in session of user `id`. */
    function signedInAs(id: number): AuthenticatedResponse {
      return {
        status: 200,
        data: {
          user: {
            id,
            display: `User ${id}`,
            email: `u${id}@example.com`,
            has_usable_password: true,
          },
          methods: [],
        },
        meta: { is_authenticated: true },
      } as unknown as AuthenticatedResponse;
    }

    it('adopts a newer sign-in that another tab stored before this tab heard of the sign-out', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      headless.getSession.and.returnValue(of(signedInAs(5)));

      // Act — one tab signs out, another signs in; this tab hears of the sign-out last
      localStorage.setItem('sessionToken', 'new-token');
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert — the new token stays and its account replaces the old one; the page reloads,
      // so nothing the old account loaded or typed stays on it
      expect(localStorage.getItem('sessionToken')).toBe('new-token');
      expect(auth.currentUser()?.id).toBe('5');
      expect(router.url).toBe('/account/profile');
      expect(message.info).not.toHaveBeenCalled();
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('drops the old account at once when another tab puts a different token in its place', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      const session = new Subject<never>();
      headless.getSession.and.returnValue(session);

      // Act — the token is replaced, with no sign-out heard in between
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, 'old-token', 'new-token');
      await new Promise((r) => setTimeout(r));

      // Assert — the old account no longer stands in while the new one is checked
      expect(auth.currentUser()).toBeNull();
      expect(auth.canActivateAsLoggedIn()).toBeFalse();
      expect(localStorage.getItem('sessionToken')).toBe('new-token');

      // Act — the check fails
      session.error(new HttpErrorResponse({ status: 0 }));
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
    });

    it('reloads for a different account without waiting for its profile', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      headless.getSession.and.returnValue(of(signedInAs(5)));
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(NEVER);

      // Act
      localStorage.setItem('sessionToken', 'new-token');
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('reloads for a different account signed in after the sign-out was dealt with', async () => {
      // Arrange — the sign-out has been announced; the public page stays
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));
      headless.getSession.and.returnValue(of(signedInAs(5)));

      // Act — another tab signs in as someone else
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.currentUser()?.id).toBe('5');
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('keeps the page for the same account signed in again after the sign-out was dealt with', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));
      headless.getSession.and.returnValue(of(signedInAs(4)));

      // Act
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.currentUser()?.id).toBe('4');
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it("still adopts another tab's sign-in whose check answers after a while", async () => {
      // Arrange — this tab is not signed in
      localStorage.removeItem('user');
      localStorage.removeItem('sessionToken');
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');
      const session = new Subject<AuthenticatedResponse>();
      headless.getSession.and.returnValue(session);
      jasmine.clock().install();
      try {
        localStorage.setItem('sessionToken', 'new-token');
        tokenChangedInAnotherTab(auth, null, 'new-token');

        // Act — the answer comes after the wait has ended
        jasmine.clock().tick(15_001);
        session.next(signedInAs(5));
        session.complete();
      } finally {
        jasmine.clock().uninstall();
      }
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.currentUser()?.id).toBe('5');
      expect(auth.isLoggedIn()).toBeTrue();
    });

    it('ignores a profile that comes after another tab signed out of its account', async () => {
      // Arrange — another tab's sign-in is checked; its profile is on its way
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');
      signOutInAnotherTab(auth);
      headless.getSession.and.returnValue(of(signedInAs(5)));
      const profile = new Subject<unknown>();
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(profile);
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      await new Promise((r) => setTimeout(r));

      // Act — that tab signs out before the profile comes
      localStorage.removeItem('sessionToken');
      tokenChangedInAnotherTab(auth, 'new-token', null);
      profile.next({ id: '5', name: 'User 5', email: 'u5@example.com', permissions: [] });
      profile.complete();
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('user')).toBeNull();
    });

    it('gives one message and one redirect when a request also reports the session ended', async () => {
      // Arrange — the visitor is heading for a page that needs a login
      const auth = TestBed.inject(AuthService);
      const land = await headForSlowPage();
      const navigate = spyOn(router, 'navigate').and.callThrough();

      // Act — another tab signs out; a request then reports the same session gone
      signOutInAnotherTab(auth);
      auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
      await land();

      // Assert
      expect(router.url).toBe('/account/login?next=%2Fslow');
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
      expect(message.warning).not.toHaveBeenCalled();
    });

    it('drops the old account at once, and signs out if the newer sign-in cannot be checked', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      const session = new Subject<never>();
      headless.getSession.and.returnValue(session);

      // Act — the newer session's check is under way
      localStorage.setItem('sessionToken', 'new-token');
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert — the old account no longer stands in while the check runs
      expect(auth.currentUser()).toBeNull();
      expect(auth.canActivateAsLoggedIn()).toBeFalse();
      expect(localStorage.getItem('sessionToken')).toBe('new-token');
      expect(router.url).toBe('/account/profile');

      // Act — the check fails with no answer from allauth
      session.error(new HttpErrorResponse({ status: 0 }));
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
    });

    it('does not send a public page to the gallery when the newer session is not signed in', async () => {
      // Arrange — signed in and confirmed, on a public page
      headless.getAuth.and.returnValue(of(signedInAs(4)));
      headless.getSession.and.returnValue(of(signedInAs(4)));
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(
        of({ id: '4', name: 'User 4', email: 'u4@example.com', permissions: [] })
      );
      const auth = TestBed.inject(AuthService);
      await auth.bootstrapOnce();
      await open('/for-publishers');
      headless.getSession.and.callFake(notSignedIn);

      // Act — the newer token is a session that isn't signed in; its 401 reaches the auth bus
      localStorage.setItem('sessionToken', 'new-token');
      signOutInAnotherTab(auth);
      TestBed.inject(AllauthAuthChangeBus).emit({
        status: 401,
        data: { flows: [] },
        meta: { is_authenticated: false },
      });
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/for-publishers');
    });

    it('waits for the latest sign-in from another tab, not only the first', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      const first = new Subject<never>();
      const second = new Subject<AuthenticatedResponse>();
      headless.getSession.and.returnValues(first, second);

      // Act — sign-out heard after a first sign-in, then a second; the first isn't signed in
      localStorage.setItem('sessionToken', 'code-token');
      signOutInAnotherTab(auth);
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, 'code-token', 'new-token');
      first.error(new HttpErrorResponse({ status: 401 }));
      await new Promise((r) => setTimeout(r));

      // Assert — nothing decided while the second is checked
      expect(router.url).toBe('/account/profile');
      expect(message.info).not.toHaveBeenCalled();

      // Act
      second.next(signedInAs(4));
      second.complete();
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/profile');
      expect(message.info).not.toHaveBeenCalled();
    });

    it('judges the page a navigation started during the check lands on', async () => {
      // Arrange — the check of another tab's sign-in is pending
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      const session = new Subject<never>();
      headless.getSession.and.returnValue(session);
      localStorage.setItem('sessionToken', 'new-token');
      signOutInAnotherTab(auth);

      // Act — the visitor heads for a public page that is slow to load; the check then fails
      const toPublic = router.navigateByUrl('/slow-public');
      await new Promise((r) => setTimeout(r));
      session.error(new HttpErrorResponse({ status: 401 }));
      await new Promise((r) => setTimeout(r));
      slowGate.next(true);
      slowGate.complete();
      await toPublic;
      await new Promise((r) => setTimeout(r));

      // Assert — it landed on the public page and stays there
      expect(router.url).toBe('/slow-public');
    });

    it('ignores a late answer about a session another tab has signed out of since', async () => {
      // Arrange — another tab's sign-in is being checked
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');
      signOutInAnotherTab(auth);
      const session = new Subject<AuthenticatedResponse>();
      headless.getSession.and.returnValue(session);
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');

      // Act — that tab signs out before the answer comes
      localStorage.removeItem('sessionToken');
      tokenChangedInAnotherTab(auth, 'new-token', null);
      session.next(signedInAs(5));
      session.complete();
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.currentUser()).toBeNull();
      expect(auth.isLoggedIn()).toBeFalse();
    });

    it("decides after a while when the check of another tab's sign-in never answers", async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      jasmine.clock().install();
      try {
        headless.getSession.and.returnValue(NEVER);
        localStorage.setItem('sessionToken', 'new-token');
        signOutInAnotherTab(auth);

        // Act
        jasmine.clock().tick(15_001);
      } finally {
        jasmine.clock().uninstall();
      }
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
    });

    /** Heads for a protected page held at its guard; resolves to a function letting it land. */
    async function headForSlowPage(): Promise<() => Promise<void>> {
      await open('/account/profile');
      const slow = router.navigateByUrl('/slow');
      await new Promise((r) => setTimeout(r));
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
      return async () => {
        slowGate.next(true);
        slowGate.complete();
        await slow;
        await new Promise((r) => setTimeout(r));
      };
    }

    it('waits for a sign-in from another tab that is still being checked', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      const land = await headForSlowPage();
      const session = new Subject<AuthenticatedResponse>();
      headless.getSession.and.returnValue(session);

      // Act — sign-out, then a sign-in whose check answers only after the page has landed
      signOutInAnotherTab(auth);
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      await land();
      session.next({
        status: 200,
        data: {
          user: { id: 4, display: 'Cached', email: 'c@example.com', has_usable_password: true },
          methods: [],
        },
        meta: { is_authenticated: true },
      } as unknown as AuthenticatedResponse);
      session.complete();
      await new Promise((r) => setTimeout(r));

      // Assert — the same account: nothing to reload
      expect(router.url).toBe('/slow');
      expect(message.info).not.toHaveBeenCalled();
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it('still sends to sign in when that sign-in turns out not to hold', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      const land = await headForSlowPage();
      const session = new Subject<never>();
      headless.getSession.and.returnValue(session);

      // Act
      signOutInAnotherTab(auth);
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      await land();
      session.error(new HttpErrorResponse({ status: 401 }));
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Fslow');
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
    });

    it('says nothing in a tab that was not signed in', async () => {
      // Arrange — no login cached in this tab
      localStorage.removeItem('user');
      const auth = TestBed.inject(AuthService);
      await open('/for-publishers');

      // Act
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/for-publishers');
      expect(message.info).not.toHaveBeenCalled();
    });

    it('sends a page that needs a login to sign in', async () => {
      // Arrange
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');

      // Act
      signOutInAnotherTab(auth);
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
      expect(auth.currentUser()).toBeNull();
      expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
      expect(message.warning).not.toHaveBeenCalled();
    });

    it('stays on a page that needs a login when the other tab signed in again meanwhile', async () => {
      // Arrange — the visitor is heading for a protected page
      const auth = TestBed.inject(AuthService);
      await open('/account/profile');
      const slow = router.navigateByUrl('/slow');
      await new Promise((r) => setTimeout(r));
      TestBed.tick();
      await new Promise((r) => setTimeout(r));

      // Act — the other tab signs out, then signs in again, before the page lands
      signOutInAnotherTab(auth);
      headless.getSession.and.returnValue(
        of({
          status: 200,
          data: {
            user: { id: 4, display: 'Cached', email: 'c@example.com', has_usable_password: true },
            methods: [],
          },
          meta: { is_authenticated: true },
        } as unknown as AuthenticatedResponse)
      );
      localStorage.setItem('sessionToken', 'new-token');
      tokenChangedInAnotherTab(auth, null, 'new-token');
      slowGate.next(true);
      slowGate.complete();
      await slow;
      await new Promise((r) => setTimeout(r));

      // Assert
      expect(auth.isLoggedIn()).toBeTrue();
      expect(router.url).toBe('/slow');
      expect(message.info).not.toHaveBeenCalled();
    });
  });

  it('says the session expired when the login check of a loading page sends to sign in', async () => {
    // Arrange — the visitor heads for a protected page; its login check hasn't run yet
    const auth = TestBed.inject(AuthService);
    await open('/for-publishers');
    const nav = router.navigateByUrl('/account/profile');

    // Act — startup ends the session first, then the check runs
    await auth.bootstrapOnce();
    TestBed.tick();
    await nav;
    await new Promise((r) => setTimeout(r));

    // Assert — one warning, giving the real reason
    expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
    expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_EXPIRED');
  });

  it('stays on a public page when the session ends while it loads', async () => {
    // Arrange — a protected page is on screen; the visitor heads to a public one
    const auth = TestBed.inject(AuthService);
    await open('/account/profile');
    const gate = new Subject<void>();
    headless.getAuth.and.returnValue(
      new Observable<never>((s) => {
        gate.subscribe(() =>
          s.error(
            new HttpErrorResponse({
              status: 401,
              error: { status: 401, data: { flows: [] }, meta: { is_authenticated: false } },
            })
          )
        );
      })
    );
    const boot = auth.bootstrapOnce();

    // Act — the answer comes after the visitor has moved to the landing page
    await open('/for-publishers');
    gate.next();
    await boot;
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(router.url).toBe('/for-publishers');
    expect(message.warning).not.toHaveBeenCalled();
  });
});
