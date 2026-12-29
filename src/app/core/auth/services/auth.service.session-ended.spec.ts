import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanActivateFn, CanDeactivateFn, provideRouter, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Observable, Subject, of, throwError } from 'rxjs';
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

/** allauth's answer for a signed-in session of user `id` (the cached user is 4). */
function signedInAt(id: number): AuthenticatedResponse {
  return {
    status: 200,
    data: {
      user: { id, display: `User ${id}`, email: `u${id}@example.com`, has_usable_password: true },
      methods: [],
    },
    meta: { is_authenticated: true },
  } as unknown as AuthenticatedResponse;
}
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
      'deleteSession',
      'deleteBrowserSession',
    ]);
    headless.deleteSession.and.returnValue(of(null as never));
    headless.deleteBrowserSession.and.returnValue(of(null as never));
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
          { path: 'account/logout', component: BlankComponent },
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

  describe('when the session check at startup gets no answer', () => {
    it('keeps the stored session and the cached login, signing no tab out', async () => {
      // Arrange — the network is down
      const offline = (): Observable<never> =>
        throwError(() => new HttpErrorResponse({ status: 0 }));
      headless.getAuth.and.callFake(offline);
      headless.getBrowserSession.and.callFake(offline);
      const auth = TestBed.inject(AuthService);

      // Act
      await auth.bootstrapOnce();

      // Assert
      expect(localStorage.getItem('sessionToken')).toBe('old-token');
      expect(auth.currentUser()?.id).toBe('4');
      expect(auth.canActivateAsLoggedIn()).toBeTrue();
      expect(message.warning).not.toHaveBeenCalled();
    });

    it('keeps them when the server fails (5xx)', async () => {
      // Arrange
      const failing = (): Observable<never> =>
        throwError(() => new HttpErrorResponse({ status: 503 }));
      headless.getAuth.and.callFake(failing);
      headless.getBrowserSession.and.callFake(failing);
      const auth = TestBed.inject(AuthService);

      // Act
      await auth.bootstrapOnce();

      // Assert
      expect(localStorage.getItem('sessionToken')).toBe('old-token');
    });

    it('still checks with the server first on the next load after a reload for another tab', async () => {
      // Arrange
      sessionStorage.setItem('auth.checkSessionFirst', '1');
      const offline = (): Observable<never> =>
        throwError(() => new HttpErrorResponse({ status: 0 }));
      headless.getAuth.and.callFake(offline);
      headless.getBrowserSession.and.callFake(offline);
      const auth = TestBed.inject(AuthService);

      // Act
      await auth.bootstrapOnce();

      // Assert — the cached account is still not trusted
      expect(sessionStorage.getItem('auth.checkSessionFirst')).toBe('1');
      expect(auth.currentUser()).toBeNull();
    });
  });

  describe('when another tab changes the session while the startup check runs', () => {
    it('does not apply a profile that comes after the token changed', async () => {
      // Arrange
      headless.getAuth.and.returnValue(of(signedInAt(4)));
      const profile = new Subject<unknown>();
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(profile);
      const auth = TestBed.inject(AuthService);
      const booted = auth.bootstrapOnce();
      await new Promise((r) => setTimeout(r));

      // Act — another tab stores its sign-in while the profile loads
      localStorage.setItem('sessionToken', 'new-token');
      profile.next({ id: '4', name: 'From profile', email: 'c@example.com', permissions: [] });
      profile.complete();
      await booted;

      // Assert
      expect(auth.currentUser()?.name).not.toBe('From profile');
    });

    it("keeps the note to check the other tab's session first when the profile comes after it", async () => {
      // Arrange
      spyOn(AuthService.prototype as unknown as { reloadPage: () => void }, 'reloadPage');
      headless.getAuth.and.returnValue(of(signedInAt(4)));
      const profile = new Subject<unknown>();
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(profile);
      const auth = TestBed.inject(AuthService);
      const booted = auth.bootstrapOnce();
      await new Promise((r) => setTimeout(r));

      // Act — another tab signs in while the profile loads; this page gets ready to reload
      localStorage.setItem('sessionToken', 'new-token');
      (
        auth as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
      ).handleCrossTabSessionTokenChange({
        key: 'sessionToken',
        storageArea: localStorage,
        oldValue: 'old-token',
        newValue: 'new-token',
      } as StorageEvent);
      profile.next({ id: '4', name: 'From profile', email: 'c@example.com', permissions: [] });
      profile.complete();
      await booted;

      // Assert — the reloaded page checks the new session before trusting a saved account
      expect(sessionStorage.getItem('auth.checkSessionFirst')).toBe('1');
    });

    it('goes on with a token the answer itself stored', async () => {
      // Arrange — the answer hands out a new token, stored as it arrives
      headless.getAuth.and.callFake(() => {
        localStorage.setItem('sessionToken', 'rotated-token');
        return of({
          ...signedInAt(4),
          meta: { is_authenticated: true, session_token: 'rotated-token' },
        } as unknown as AuthenticatedResponse);
      });
      (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(
        of({ id: '4', name: 'From profile', email: 'c@example.com', permissions: [] })
      );
      const auth = TestBed.inject(AuthService);

      // Act
      await auth.bootstrapOnce();

      // Assert
      expect(auth.currentUser()?.name).toBe('From profile');
    });

    it('does not clear the token the other tab stored on an answer about the previous one', async () => {
      // Arrange
      const session = new Subject<never>();
      headless.getAuth.and.returnValue(session);
      const auth = TestBed.inject(AuthService);
      const booted = auth.bootstrapOnce();

      // Act — another tab stores its sign-in; then the previous token is found signed out
      localStorage.setItem('sessionToken', 'new-token');
      session.error(
        new HttpErrorResponse({
          status: 401,
          error: { status: 401, data: { flows: [] }, meta: { is_authenticated: false } },
        })
      );
      await booted;

      // Assert
      expect(localStorage.getItem('sessionToken')).toBe('new-token');
    });

    it('does not show an account for a token that is no longer stored', async () => {
      // Arrange — no login cached in this tab
      localStorage.removeItem('user');
      const session = new Subject<AuthenticatedResponse>();
      headless.getAuth.and.returnValue(session);
      const auth = TestBed.inject(AuthService);
      const booted = auth.bootstrapOnce();

      // Act — another tab signs out; the answer for the removed token comes after
      localStorage.removeItem('sessionToken');
      session.next({
        status: 200,
        data: {
          user: { id: 9, display: 'User 9', email: 'u9@example.com', has_usable_password: true },
          methods: [],
        },
        meta: { is_authenticated: true },
      } as unknown as AuthenticatedResponse);
      session.complete();
      await booted;

      // Assert
      expect(auth.currentUser()).toBeNull();
      expect(auth.isLoggedIn()).toBeFalse();
    });
  });

  describe('when another tab changes the session', () => {
    let reloadPage: jasmine.Spy;

    beforeEach(() => {
      reloadPage = spyOn(
        AuthService.prototype as unknown as { reloadPage: () => void },
        'reloadPage'
      );
    });

    /** Another tab writes (or removes) the token, then this tab hears of it. */
    function tokenChangedInAnotherTab(
      auth: AuthService,
      oldValue: string | null,
      newValue: string | null
    ): void {
      if (newValue === null) {
        localStorage.removeItem('sessionToken');
      } else {
        localStorage.setItem('sessionToken', newValue);
      }
      (
        auth as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
      ).handleCrossTabSessionTokenChange({
        key: 'sessionToken',
        storageArea: localStorage,
        oldValue,
        newValue,
      } as StorageEvent);
    }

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

    describe('in a signed-in tab', () => {
      it('reloads at once on a sign-out there, to say so once reloaded', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');

        // Act
        tokenChangedInAnotherTab(auth, 'old-token', null);

        // Assert — the account is dropped at once, in case the page holds off the reload
        expect(reloadPage).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBe('1');
        expect(auth.currentUser()).toBeNull();
        expect(auth.canActivateAsLoggedIn()).toBeFalse();
        expect(headless.getSession).not.toHaveBeenCalled();
        expect(message.info).not.toHaveBeenCalled();
      });

      it('reloads once a navigation under way has landed, so the page it heads for loads', async () => {
        // Arrange — the visitor heads for a public page that is slow to load
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        const toPublic = router.navigateByUrl('/slow-public');
        await new Promise((r) => setTimeout(r));

        // Act
        tokenChangedInAnotherTab(auth, 'old-token', null);

        // Assert — the account is dropped, the reload waits
        expect(auth.currentUser()).toBeNull();
        expect(reloadPage).not.toHaveBeenCalled();

        // Act — the page lands
        slowGate.next(true);
        slowGate.complete();
        await toPublic;
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(router.url).toBe('/slow-public');
        expect(reloadPage).toHaveBeenCalledTimes(1);
      });

      it('reloads at once when another tab puts a different token in place', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');

        // Act
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');

        // Assert — nothing on this page goes on with the new token unchecked, and the reloaded
        // page checks it before it trusts the account saved in the browser
        expect(reloadPage).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem('auth.checkSessionFirst')).toBe('1');
        expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBeNull();
        expect(auth.currentUser()).toBeNull();
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        expect(headless.getSession).not.toHaveBeenCalled();
      });

      it('still drops the account and reloads when this tab cannot write its notes', async () => {
        // Arrange — sessionStorage refuses writes (full, or blocked)
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        const setItem = Storage.prototype.setItem;
        spyOn(Storage.prototype, 'setItem').and.callFake(function (
          this: Storage,
          key: string,
          value: string
        ) {
          if (this === sessionStorage) {
            throw new DOMException('full', 'QuotaExceededError');
          }
          setItem.call(this, key, value);
        });

        // Act
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');

        // Assert — and the account saved in the browser can't stand in after the reload
        expect(auth.currentUser()).toBeNull();
        expect(reloadPage).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('user')).toBeNull();
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
      });

      it("reloads instead of signing out the other tab's session from a page waiting to reload", async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');
        reloadPage.calls.reset();

        // Act — the visitor presses "Sign out" on the old page
        await new Promise<void>((resolve) => auth.logout().subscribe({ complete: resolve }));

        // Assert
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        expect(headless.deleteSession).not.toHaveBeenCalled();
        expect(reloadPage).toHaveBeenCalledTimes(1);
      });

      it('reloads away from the sign-out page, so the reload does not sign out the other tab', async () => {
        // Arrange — this tab is on the sign-out page when the other tab signs in
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');
        reloadPage.calls.reset();
        await open('/account/logout');

        // Act — the sign-out page starts its sign-out
        await new Promise<void>((resolve) => auth.logout().subscribe({ complete: resolve }));

        // Assert — the reloaded page is not the sign-out page
        expect(reloadPage).toHaveBeenCalledOnceWith('/gallery');
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
      });

      it("reloads instead of starting a provider sign-in that would clear the other tab's session", async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');
        reloadPage.calls.reset();

        // Act — the visitor presses "Sign in with Google" on the old page
        const result = await auth.startGoogleOAuth('/account/profile');

        // Assert
        expect(result.kind).toBe('redirecting');
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        expect(headless.deleteBrowserSession).not.toHaveBeenCalled();
        expect(reloadPage).toHaveBeenCalledTimes(1);
      });

      it('still records a sign-out there heard while the page waits to reload', async () => {
        // Arrange — the session was replaced; the reload is pending
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');

        // Act — then signed out there
        tokenChangedInAnotherTab(auth, 'new-token', null);

        // Assert — the reloaded page will say so and stay signed out
        expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBe('1');
        expect(reloadPage).toHaveBeenCalledTimes(1);
      });

      it('clears nothing, and redirects nowhere, while the page waits to reload', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');

        // Act — the old page's requests report the session ended
        auth.clearStaleClientSession();
        auth.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
        await new Promise((r) => setTimeout(r));

        // Assert — the other tab's sign-in stays
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        expect(router.url).toBe('/account/profile');
        expect(message.warning).not.toHaveBeenCalled();
        expect(auth.isRetiringForAnotherTab()).toBeTrue();
      });

      it('says once that the page must reload when it tries to change something', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/account/profile');
        tokenChangedInAnotherTab(auth, 'old-token', 'new-token');

        // Act
        auth.noteRefusedWhileRetiring();
        auth.noteRefusedWhileRetiring();

        // Assert
        expect(message.warning).toHaveBeenCalledOnceWith('AUTH.SESSION_CHANGED_IN_ANOTHER_TAB');
      });

      it('leaves a sign-in there, heard while the reload is pending, to the reload', async () => {
        // Arrange — a sign-out and a sign-in there, both heard before the reload
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');

        // Act
        tokenChangedInAnotherTab(auth, 'old-token', null);
        tokenChangedInAnotherTab(auth, null, 'new-token');

        // Assert
        expect(reloadPage).toHaveBeenCalledTimes(1);
        expect(headless.getSession).not.toHaveBeenCalled();
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
      });
    });

    describe('in a tab that was not signed in', () => {
      beforeEach(() => {
        localStorage.removeItem('user');
        localStorage.removeItem('sessionToken');
      });

      it('says nothing and stays on a sign-out there', async () => {
        // Arrange
        localStorage.setItem('sessionToken', 'code-token');
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');

        // Act
        tokenChangedInAnotherTab(auth, 'code-token', null);
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(reloadPage).not.toHaveBeenCalled();
        expect(router.url).toBe('/for-publishers');
        expect(message.info).not.toHaveBeenCalled();
      });

      it('keeps and checks a newer sign-in stored before a sign-out there is heard', async () => {
        // Arrange
        localStorage.setItem('sessionToken', 'code-token');
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');
        headless.getSession.and.returnValue(of(signedInAs(5)));

        // Act — the other tab removed its token and stored a new one; the removal is heard now
        localStorage.setItem('sessionToken', 'new-token');
        (
          auth as unknown as { handleCrossTabSessionTokenChange: (e: StorageEvent) => void }
        ).handleCrossTabSessionTokenChange({
          key: 'sessionToken',
          storageArea: localStorage,
          oldValue: 'code-token',
          newValue: null,
        } as StorageEvent);
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(localStorage.getItem('sessionToken')).toBe('new-token');
        expect(auth.currentUser()?.id).toBe('5');
      });

      it('adopts a sign-in there, however long its check takes', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');
        const session = new Subject<AuthenticatedResponse>();
        headless.getSession.and.returnValue(session);

        // Act
        tokenChangedInAnotherTab(auth, null, 'new-token');

        // Assert — while it is checked, this tab knows which token is under check
        expect(auth.isCheckingCrossTabSession('new-token')).toBeTrue();

        // Act — the answer comes, however late
        session.next(signedInAs(5));
        session.complete();
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(auth.currentUser()?.id).toBe('5');
        expect(auth.isCheckingCrossTabSession('new-token')).toBeFalse();
        expect(reloadPage).not.toHaveBeenCalled();
      });

      it('ignores a late answer about a session another tab has signed out of since', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');
        const session = new Subject<AuthenticatedResponse>();
        headless.getSession.and.returnValue(session);
        tokenChangedInAnotherTab(auth, null, 'new-token');

        // Act — that tab signs out before the answer comes
        tokenChangedInAnotherTab(auth, 'new-token', null);
        session.next(signedInAs(5));
        session.complete();
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(auth.currentUser()).toBeNull();
        expect(auth.isLoggedIn()).toBeFalse();
      });

      it('ignores a profile that comes after another tab signed out of its account', async () => {
        // Arrange
        const auth = TestBed.inject(AuthService);
        await open('/for-publishers');
        headless.getSession.and.returnValue(of(signedInAs(5)));
        const profile = new Subject<unknown>();
        (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(profile);
        tokenChangedInAnotherTab(auth, null, 'new-token');
        await new Promise((r) => setTimeout(r));

        // Act — the now signed-in tab hears of the sign-out (and reloads); the profile comes
        tokenChangedInAnotherTab(auth, 'new-token', null);
        profile.next({ id: '5', name: 'From profile', email: 'u5@example.com', permissions: [] });
        profile.complete();
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(auth.currentUser()?.name).not.toBe('From profile');
        expect(localStorage.getItem('user') ?? '').not.toContain('From profile');
      });
    });

    describe('once reloaded for another session stored there', () => {
      it('shows no account until the server says whose session it is', async () => {
        // Arrange — the browser still holds the previous account's details with the new token
        localStorage.setItem('sessionToken', 'new-token');
        sessionStorage.setItem('auth.checkSessionFirst', '1');
        const session = new Subject<AuthenticatedResponse>();
        headless.getAuth.and.returnValue(session);
        (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(
          of({ id: '5', name: 'User 5', email: 'u5@example.com', permissions: [] })
        );

        // Act
        const auth = TestBed.inject(AuthService);
        const booted = auth.bootstrapOnce();

        // Assert — not the previous account, not even for a moment
        expect(auth.currentUser()).toBeNull();
        expect(auth.canActivateAsLoggedIn()).toBeFalse();

        // Act — the server answers
        session.next(signedInAs(5));
        session.complete();
        await booted;

        // Assert
        expect(auth.currentUser()?.id).toBe('5');
        expect(sessionStorage.getItem('auth.checkSessionFirst')).toBeNull();
      });
    });

    describe('once reloaded for a sign-out there', () => {
      beforeEach(() => {
        localStorage.removeItem('user');
        localStorage.removeItem('sessionToken');
        sessionStorage.setItem('auth.signedOutInAnotherTab', '1');
      });

      it('does not sign back in with a browser session cookie that still works', async () => {
        // Arrange — the sign-out there has not ended the browser session yet
        headless.getBrowserSession.and.returnValue(of(signedInAs(4)));

        // Act
        const auth = TestBed.inject(AuthService);
        await auth.bootstrapOnce();

        // Assert
        expect(auth.currentUser()).toBeNull();
        expect(auth.isLoggedIn()).toBeFalse();
        expect(headless.getBrowserSession).not.toHaveBeenCalled();
      });

      it('still takes a newer sign-in stored there before the reload', async () => {
        // Arrange
        localStorage.setItem('sessionToken', 'new-token');
        headless.getAuth.and.returnValue(of(signedInAs(5)));
        (TestBed.inject(HttpClient) as jasmine.SpyObj<HttpClient>).get.and.returnValue(
          of({ id: '5', name: 'User 5', email: 'u5@example.com', permissions: [] })
        );

        // Act
        const auth = TestBed.inject(AuthService);
        await auth.bootstrapOnce();
        await open('/for-publishers');

        // Assert — signed in again there, so no "signed out" either
        expect(auth.currentUser()?.id).toBe('5');
        expect(message.info).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBeNull();
      });

      it('says so once on a public page, which stays', async () => {
        // Arrange
        await TestBed.inject(AuthService).bootstrapOnce();

        // Act
        await open('/for-publishers');
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(router.url).toBe('/for-publishers');
        expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
        expect(message.warning).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('auth.signedOutInAnotherTab')).toBeNull();
      });

      it('says so once, and nothing else, as a page that needs a login sends to sign in', async () => {
        // Arrange
        await TestBed.inject(AuthService).bootstrapOnce();

        // Act
        await open('/account/profile');
        await new Promise((r) => setTimeout(r));

        // Assert
        expect(router.url).toBe('/account/login?next=%2Faccount%2Fprofile');
        expect(message.info).toHaveBeenCalledOnceWith('AUTH.SIGNED_OUT_IN_ANOTHER_TAB');
        expect(message.warning).not.toHaveBeenCalled();
      });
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
