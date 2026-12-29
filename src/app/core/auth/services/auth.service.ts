import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
} from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import {
  AsyncSubject,
  BehaviorSubject,
  Observable,
  catchError,
  filter,
  finalize,
  firstValueFrom,
  forkJoin,
  map,
  of,
  switchMap,
  take,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  clearReadableDjangoAuthCookies,
  getCookie,
  getDjangoCsrfTokenForRequest,
  setCrossOriginDjangoCsrfToken,
} from '../../utils/csrf.util';
import { routeRequiresLogin } from '../guards/requires-login.util';
import { AllauthAuthChangeBus } from '../headless/allauth-auth-change.bus';
import {
  ALLAUTH_LOGIN_REDIRECT_URL,
  ALLAUTH_LOGIN_URL,
  ALLAUTH_LOGOUT_REDIRECT_URL,
  AuthChangeEvent,
  type AuthChangeEventType,
  authInfo,
  determineAuthChangeEvent,
  pathForFlow,
  pathForPendingFlow,
} from '../headless/allauth-auth.hooks';
import {
  ALLAUTH_SOCIAL_PROVIDER_GITHUB,
  ALLAUTH_SOCIAL_PROVIDER_GOOGLE,
} from '../headless/allauth-urls';
import type {
  AuthenticationMeta,
  AuthenticationResponse,
  ConfigurationResponse,
  Flow,
  HeadlessUser,
} from '../headless/headless-api.types';
import {
  ALLAUTH_SESSION_TOKEN_STORAGE_KEY,
  HeadlessAppTokenService,
} from '../headless/headless-app-token.service';
import {
  AuthenticatedOrChallenge,
  HeadlessAuthApiService,
} from '../headless/headless-auth-api.service';
import type {
  ApiKeyCreateIn,
  ApiKeyCreateResult,
  ApiKeyPatchIn,
  ManagedApiKey,
} from '../models/api-keys.model';
import {
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  UpdateProfileResponse,
  User,
  normalizeProfilePermissionCodes,
} from '../models/auth.model';
import { normalizeApiKeyRow, parseApiKeyCreated, parseApiKeysList } from '../utils/api-keys.util';
import { currentContinueUrl, withContinueUrl } from '../utils/auth-route-query.util';

/** Bound on the initial session/config calls so a hung backend can't stall bootstrapDone forever. */
const AUTH_BOOTSTRAP_TIMEOUT_MS = 15000;

/** Set before a reload for a sign-out in another tab, so the reloaded page can say so. */
const SIGNED_OUT_IN_ANOTHER_TAB_KEY = 'auth.signedOutInAnotherTab';

/**
 * Set before a reload for a session another tab changed: the reloaded page trusts no account
 * saved in the browser until the server has said whose session it is.
 */
const CHECK_SESSION_FIRST_KEY = 'auth.checkSessionFirst';

/** Why a signed-in session ended, for the one message about it. */
export interface SessionEndedNotice {
  sessionExpired: boolean;
  signedOutInAnotherTab?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly headless = inject(HeadlessAuthApiService);
  private readonly tokenStore = inject(HeadlessAppTokenService);
  private readonly authBus = inject(AllauthAuthChangeBus);
  private readonly translate = inject(TranslateService);
  private readonly message = inject(NzMessageService);

  private readonly API_BASE_URL = environment.API_BASE_URL;
  private readonly USER_KEY = 'user';

  /** Latest JSON envelope from `GET /auth/session` or auth-change bus (official SPA shape). */
  readonly authSnapshot = signal<unknown>(undefined);

  readonly bootstrapDone = signal(false);
  readonly authBootstrapFailed = signal(false);
  readonly configSnapshot = signal<ConfigurationResponse | undefined>(undefined);

  /** True while using cached user+token before server session confirmation. */
  private readonly provisionalSession = signal(false);

  /** Mirrors official `authInfo(auth).isAuthenticated`. */
  readonly isAuthenticated = computed(() => authInfo(this.authSnapshot()).isAuthenticated);

  /**
   * Protected-route readiness: provisional cache is enough to avoid unauthorized flash;
   * otherwise wait until bootstrap validation finishes.
   */
  readonly authReady = computed(() => this.bootstrapDone() || this.hasProvisionalSession());

  public currentUser = signal<User | null>(null);
  public isLoading = signal(false);
  public authConfig = signal<{
    loginByCodeEnabled: boolean;
    openSignup: boolean;
    emailVerifyByCode: boolean;
    passwordResetByCodeEnabled: boolean;
  } | null>(null);

  private authStateSubject = new BehaviorSubject<boolean>(false);
  public authState$ = this.authStateSubject.asObservable();

  private redirectPrimed = false;
  private prevAuthForRedirect: unknown = undefined;

  /** The session recheck in flight, shared by the requests of the session it probes. */
  private recheck: Observable<boolean> | null = null;
  private recheckToken: string | null = null;
  /** Suppresses auth-bus redirect side-effects while an explicit logout is in flight. */
  private loggingOut = false;
  /**
   * A signed-in session has ended and the visitor hasn't been sent to sign in for it yet. The
   * first redirect to login takes it (see {@link takeSessionEndedNotice}), so one session end
   * gives one "session expired" warning, whichever of the callers or the login check goes first.
   */
  private sessionEndedNotice: SessionEndedNotice | null = null;
  /**
   * The signed-in session has ended since the last sign-in. A request sent before it ended may
   * report it again later; that must not bring back a notice that was already used.
   */
  private sessionEnded = false;
  /** A redirect to sign in for an ended session is under way. */
  private goingToLogin = false;
  /**
   * Another tab changed this signed-in tab's session; the page reloads once navigation lands.
   * Until then (or for good, if the page holds off the reload) it no longer acts as anyone: it
   * clears nothing, reads without the session and sends no change ({@link isRetiringForAnotherTab}).
   */
  private reloadRequested = false;
  /** Reloaded after a sign-out in another tab, with no newer sign-in stored: stay signed out. */
  private signedOutBeforeReload = false;
  /** The page was told once that it must reload before it can change anything. */
  private refusedWhileRetiringNoted = false;
  /** The token of another tab's sign-in this tab is checking. */
  private crossTabCheckToken: string | null = null;

  constructor() {
    this.hydrateProvisionalSession();
    this.authBus.changes$.subscribe((msg) => {
      const prev = this.prevAuthForRedirect;
      this.authSnapshot.set(msg);
      this.syncUserFromSnapshot(msg);
      if (this.redirectPrimed && prev !== undefined && !this.loggingOut) {
        const evt = determineAuthChangeEvent(prev, msg);
        // A recheck's probe saying the session ended is the recheck's to act on: its callers
        // retry public reads anonymously and send other requests to sign in. A session gone
        // (410) is the interceptor's: invalidateClientAuthAndGoLogin keeps a public page and
        // sends one that needs a login to sign in. Other events meanwhile (a sign-in adopted
        // from another tab) still navigate.
        const delegated =
          evt === AuthChangeEvent.LOGGED_OUT && (this.recheck !== null || isSessionGone(msg));
        if (evt && !delegated) {
          void this.handleAuthChangeEvent(evt as AuthChangeEventType, msg);
        }
      }
      this.prevAuthForRedirect = msg;
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        this.handleCrossTabSessionTokenChange(event);
      });
      this.announceSignOutFromAnotherTab();
    }
  }

  /**
   * Parallel `GET /auth/session` + `GET /config` — mirrors official `AuthContextProvider` bootstrap.
   * Called from `APP_INITIALIZER` (fire-and-forget). Hydrates cache first so public pages paint
   * immediately and admin guards can use last-good permissions before network confirms.
   */
  bootstrapOnce(): Promise<void> {
    this.hydrateProvisionalSession();
    const hadProvisional = this.hasProvisionalSession();
    // The answer is about this token (or one the answer itself hands out): once another tab
    // has stored another (or none), it says nothing about the session now stored, and must
    // neither publish nor clear anything.
    const checkedTokens = new Set([localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY)]);
    const tokenStillChecked = (): boolean =>
      checkedTokens.has(localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY));
    let answered = true;
    let checked = false;

    return firstValueFrom(
      forkJoin({
        auth: this.resolveBootstrapSession().pipe(
          timeout(AUTH_BOOTSTRAP_TIMEOUT_MS),
          catchError(() => {
            this.authBootstrapFailed.set(true);
            return of(false as const);
          })
        ),
        config: this.headless.getConfig().pipe(
          timeout(AUTH_BOOTSTRAP_TIMEOUT_MS),
          catchError(() => of(undefined))
        ),
      }).pipe(
        tap(({ auth, config }) => {
          const handedOut = auth !== false ? auth.meta?.session_token : undefined;
          if (handedOut) {
            checkedTokens.add(handedOut);
          }
          if (auth !== false && tokenStillChecked()) {
            this.authSnapshot.set(auth);
            this.syncUserFromSnapshot(auth);
            this.prevAuthForRedirect = auth;
          }
          if (config?.status === 200) {
            this.configSnapshot.set(config);
            const a = config.data?.account;
            this.authConfig.set({
              loginByCodeEnabled: a?.login_by_code_enabled ?? false,
              openSignup: a?.is_open_for_signup ?? true,
              emailVerifyByCode: a?.email_verification_by_code_enabled ?? false,
              passwordResetByCodeEnabled: a?.password_reset_by_code_enabled ?? false,
            });
          } else {
            this.authConfig.set(null);
          }
        }),
        switchMap(({ auth }) => {
          if (auth === false) {
            // No answer (network down, server failing, timed out): the stored session and the
            // login cached for it stay; a later request checks again.
            answered = false;
            return of(void 0);
          }
          if (!tokenStillChecked()) {
            return of(void 0);
          }
          checked = true;
          if (!this.isOauthReturnSessionEstablished(auth)) {
            if (hadProvisional) {
              this.invalidateClientAuthAndGoLogin({ sessionExpired: true });
            } else {
              this.clearStaleClientSession();
            }
            return of(void 0);
          }
          // The provisional flag is cleared once the profile is in (below): clearing it
          // now would make `authReady` false for that round trip and hold every
          // route guard evaluated meanwhile until the profile lands.
          return this.getProfile().pipe(
            tap((p) => {
              // A profile that comes after another tab changed the session is not its own.
              if (tokenStillChecked()) {
                this.applyProfileFromApi(p);
              }
            }),
            catchError(() => {
              // Keep provisional/cached portal fields; do not wipe to empty permissions.
              return of(void 0);
            })
          );
        }),
        tap(() => {
          // Checked with the server: a cached login may stand in again on a later load. Not when
          // another tab's session came in since: that one is still to be checked.
          if (checked && tokenStillChecked() && !this.reloadRequested) {
            dropSessionFlag(CHECK_SESSION_FIRST_KEY);
          }
          if (answered) {
            this.provisionalSession.set(false);
          }
          this.bootstrapDone.set(true);
          this.redirectPrimed = true;
        }),
        map(() => void 0)
      )
    );
  }

  /**
   * App session first (fast path when `localStorage` token exists); browser session with
   * credentials when app session is not established (split-host cookie-backed auth).
   */
  /**
   * The session for bootstrap: the app session, else the browser session; `false` when neither
   * answered (network down, server failing).
   */
  private resolveBootstrapSession(): Observable<AuthenticatedOrChallenge | false> {
    if (this.signedOutBeforeReload && !localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY)) {
      return of({
        status: 401,
        data: { flows: [] },
        meta: { is_authenticated: false },
      } as AuthenticationResponse);
    }
    let appUnanswered = false;
    return this.headless.getAuth().pipe(
      catchError((err: unknown) => {
        this.authBootstrapFailed.set(true);
        appUnanswered = isUnanswered(err);
        return of(false as const);
      }),
      switchMap((appRes) => {
        if (appRes !== false && this.isOauthReturnSessionEstablished(appRes)) {
          return of(appRes);
        }
        return this.headless.getBrowserSession().pipe(
          catchError((err: unknown) =>
            appUnanswered && isUnanswered(err)
              ? of(false as const)
              : this.observableHeadlessEnvelopeFromSessionHttpFailure(err)
          ),
          map((browserRes) => {
            if (browserRes === false) {
              return false as const;
            }
            if (this.isOauthReturnSessionEstablished(browserRes)) {
              return browserRes;
            }
            return appRes !== false ? appRes : browserRes;
          })
        );
      })
    );
  }

  /**
   * Sync auth state when another tab sets or clears the shared session token. A signed-in tab
   * drops its account at once and reloads once a navigation under way has landed: nothing it
   * loaded or typed for its account stays on screen, and a page that holds off the reload
   * (unsaved edits) no longer acts as that account. A token cleared elsewhere (sign-out, or a
   * session that ended) is announced after the reload ({@link announceSignOutFromAnotherTab}).
   * A tab that wasn't signed in checks the token stored now, if any, and else clears quietly.
   */
  private handleCrossTabSessionTokenChange(event: StorageEvent): void {
    if (event.storageArea !== localStorage || event.key !== ALLAUTH_SESSION_TOKEN_STORAGE_KEY) {
      return;
    }
    if (this.reloadRequested) {
      // The reload is pending; a sign-out there since still holds for the reloaded page.
      if (!event.newValue) {
        writeSessionFlag(SIGNED_OUT_IN_ANOTHER_TAB_KEY);
        this.tokenStore.suppressSessionCookieFallback();
      }
      return;
    }
    if (this.loggingOut || event.oldValue === event.newValue) {
      return;
    }
    if (this.canActivateAsLoggedIn() || this.currentUser()) {
      this.reloadRequested = true;
      this.authStateSubject.next(false);
      this.currentUser.set(null);
      this.provisionalSession.set(false);
      this.authSnapshot.set(undefined);
      this.prevAuthForRedirect = undefined;
      this.afterNavigationSettles(() => this.reloadForAnotherTab());
      if (!event.newValue) {
        writeSessionFlag(SIGNED_OUT_IN_ANOTHER_TAB_KEY);
        // Signed out there: no browser session cookie brings the account back here.
        this.tokenStore.suppressSessionCookieFallback();
      }
      // The account saved in the browser may be this tab's, not the new session's: the
      // reloaded page checks with the server first, or, without that note, finds none saved.
      if (!writeSessionFlag(CHECK_SESSION_FIRST_KEY)) {
        localStorage.removeItem(this.USER_KEY);
      }
      return;
    }
    // A removal heard late, after the other tab stored a newer token: that token stays.
    const stored = localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY);
    if (!event.newValue && stored) {
      this.adoptCrossTabSession(stored);
      return;
    }
    if (!event.newValue) {
      this.tokenStore.blockSessionCookieFallback();
      this.clearLocalAuthUi({ preserveSessionStorageToken: false });
      this.authSnapshot.set(undefined);
      this.prevAuthForRedirect = undefined;
      return;
    }
    this.adoptCrossTabSession(event.newValue);
  }

  /**
   * Checks the session of a token another tab stored, in a tab that wasn't signed in, and adopts
   * it. An answer that comes after the token is gone (signed out again there) is dropped.
   */
  private adoptCrossTabSession(token: string): void {
    this.crossTabCheckToken = token;
    this.headless
      .getSession()
      .pipe(
        filter(() => localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY) === token),
        tap((res) => {
          this.authSnapshot.set(res);
          this.tokenStore.setFromMeta(res.meta);
          this.syncUserFromSnapshot(res);
          this.prevAuthForRedirect = res;
        }),
        switchMap((res) => {
          if (!this.isOauthReturnSessionEstablished(res)) {
            return of(void 0);
          }
          return this.getProfile().pipe(
            timeout(AUTH_BOOTSTRAP_TIMEOUT_MS),
            filter(() => localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY) === token),
            tap((p) => {
              this.applyProfileFromApi(p);
            }),
            catchError(() => of(void 0))
          );
        }),
        catchError(() => of(void 0)),
        finalize(() => {
          if (this.crossTabCheckToken === token) {
            this.crossTabCheckToken = null;
          }
        })
      )
      .subscribe();
  }

  /**
   * Whether this page is giving way to a session another tab changed: it must not clear that
   * session, send its changes with it, or read as that account.
   */
  isRetiringForAnotherTab(): boolean {
    return this.reloadRequested;
  }

  /** A change from this page was refused while it gives way: says once that it must reload. */
  noteRefusedWhileRetiring(): void {
    if (this.refusedWhileRetiringNoted) {
      return;
    }
    this.refusedWhileRetiringNoted = true;
    this.message.warning(this.translate.instant('AUTH.SESSION_CHANGED_IN_ANOTHER_TAB'));
  }

  /** Whether `token` is another tab's sign-in this tab is checking. */
  isCheckingCrossTabSession(token: string | null): boolean {
    return token !== null && this.crossTabCheckToken === token;
  }

  /**
   * After a reload for a sign-out in another tab, says so once: the login check of a page that
   * needs a login says it as it sends the visitor to sign in; a public page says it once loaded.
   */
  private announceSignOutFromAnotherTab(): void {
    if (!readSessionFlag(SIGNED_OUT_IN_ANOTHER_TAB_KEY)) {
      return;
    }
    dropSessionFlag(SIGNED_OUT_IN_ANOTHER_TAB_KEY);
    // Unless another tab has signed in since, the sign-out holds: no browser session (cookie)
    // signs this tab back in.
    if (!localStorage.getItem(ALLAUTH_SESSION_TOKEN_STORAGE_KEY)) {
      this.signedOutBeforeReload = true;
      this.tokenStore.suppressSessionCookieFallback();
    }
    this.sessionEndedNotice = { sessionExpired: false, signedOutInAnotherTab: true };
    this.afterNavigationSettles(() => {
      if (this.sessionEndedNotice?.signedOutInAnotherTab) {
        this.takeSessionEndedNotice();
        this.message.info(this.translate.instant('AUTH.SIGNED_OUT_IN_ANOTHER_TAB'));
      }
    });
  }

  /**
   * Reloads for another tab's session. Not onto the sign-out page: opened again, it would sign
   * that session out without the visitor having seen it.
   */
  private reloadForAnotherTab(): void {
    const onSignOutPage = this.router.url.split(/[?#]/)[0] === '/account/logout';
    if (onSignOutPage) {
      this.reloadPage(ALLAUTH_LOGOUT_REDIRECT_URL);
    } else {
      this.reloadPage();
    }
  }

  /** Reloads the page (or loads `url`), dropping everything loaded for the account it showed. */
  private reloadPage(url?: string): void {
    if (url) {
      window.location.replace(url);
    } else {
      window.location.reload();
    }
  }

  /** Restore last-good user from localStorage when a session token still exists. */
  private hydrateProvisionalSession(): void {
    if (this.currentUser()) {
      return;
    }
    // Reloaded for a session another tab stored: whose it is comes from the server.
    if (readSessionFlag(CHECK_SESSION_FIRST_KEY)) {
      return;
    }
    if (!this.tokenStore.getSessionToken()) {
      return;
    }
    const stored = this.getStoredUser();
    if (!stored?.id) {
      return;
    }
    this.currentUser.set(stored);
    this.authStateSubject.next(true);
    this.provisionalSession.set(true);
  }

  /** Cached token+user before (or without) a confirmed headless snapshot. */
  hasProvisionalSession(): boolean {
    return this.provisionalSession() && !!this.tokenStore.getSessionToken() && !!this.currentUser();
  }

  /** Guards: allow while provisional or after confirmed login. */
  canActivateAsLoggedIn(): boolean {
    return this.isLoggedIn() || this.hasProvisionalSession();
  }

  private syncUserFromSnapshot(msg: unknown): void {
    const info = authInfo(msg);
    if (info.isAuthenticated && info.user) {
      this.sessionEndedNotice = null;
      this.sessionEnded = false;
      const mapped = this.mapHeadlessToUser(info.user);
      // Only this same user's cache may stand in for the profile. Another user's
      // session (e.g. a login in another tab) gets none of the cached access fields,
      // and guards wait for its own profile instead of the provisional cache.
      const cached = this.currentUser();
      const prev = cached && String(cached.id) === mapped.id ? cached : null;
      if (cached && !prev) {
        this.provisionalSession.set(false);
      }
      // Headless user has no portal permissions — preserve cache until profile merge.
      const merged: User = {
        ...mapped,
        permissions: prev?.permissions?.length ? prev.permissions : mapped.permissions,
        is_staff: prev?.is_staff ?? mapped.is_staff,
        is_profile_completed: prev?.is_profile_completed ?? mapped.is_profile_completed,
        phone: prev?.phone || mapped.phone,
      };
      this.currentUser.set(merged);
      localStorage.setItem(this.USER_KEY, JSON.stringify(merged));
      this.authStateSubject.next(true);
      return;
    }
    if (
      msg &&
      typeof msg === 'object' &&
      'status' in msg &&
      (msg as { status: number }).status === 410
    ) {
      this.clearLocalAuthUi({ preserveSessionStorageToken: false });
      return;
    }
    if (!info.isAuthenticated) {
      // During bootstrap, an anonymous 401 envelope must not wipe cached portal permissions
      // before `bootstrapOnce` decides clear vs invalidate.
      if (this.provisionalSession() && !this.bootstrapDone()) {
        return;
      }
      localStorage.removeItem(this.USER_KEY);
      this.currentUser.set(null);
      this.provisionalSession.set(false);
      this.authStateSubject.next(false);
    }
  }

  private clearLocalAuthUi(opts?: { preserveSessionStorageToken?: boolean }): void {
    localStorage.removeItem(this.USER_KEY);
    if (!opts?.preserveSessionStorageToken) {
      this.tokenStore.clear();
      setCrossOriginDjangoCsrfToken(null);
      clearReadableDjangoAuthCookies();
    }
    this.authStateSubject.next(false);
    this.currentUser.set(null);
    this.provisionalSession.set(false);
  }

  /** Clears stale client auth without login redirect or session-expired toast (public browsing). */
  clearStaleClientSession(): void {
    // The session in storage now is another tab's; this page reloads to pick it up.
    if (this.reloadRequested) {
      return;
    }
    this.tokenStore.blockSessionCookieFallback();
    this.clearLocalAuthUi({ preserveSessionStorageToken: false });
    this.authSnapshot.set(undefined);
    this.prevAuthForRedirect = undefined;
  }

  /**
   * CMS API recovery after a 401/403: is the session still signed in? Requests that fail while
   * one recheck runs share it. It runs to the end even if every request waiting on it is
   * cancelled, so no later request waits on a recheck no one finishes. A recheck whose session
   * was replaced meanwhile (a sign-in in another tab) applies nothing and answers false; the
   * interceptor then sees the new session and retries with it.
   */
  sessionRecheckAfter401(): Observable<boolean> {
    const token = this.tokenStore.getSessionToken();
    // A recheck of an older session says nothing about this one.
    if (this.recheck && this.recheckToken === token) {
      return this.recheck;
    }
    const result = new AsyncSubject<boolean>();
    const recheck = result.asObservable();
    this.recheck = recheck;
    this.recheckToken = token;
    this.runSessionRecheck(token).subscribe((ok) => {
      if (this.recheck === recheck) {
        this.recheck = null;
        this.recheckToken = null;
      }
      result.next(ok);
      result.complete();
    });
    return recheck;
  }

  private runSessionRecheck(probedToken: string | null): Observable<boolean> {
    const refreshToken = this.tokenStore.getRefreshToken();
    if (refreshToken) {
      return this.headless.refreshToken({ refresh_token: refreshToken }).pipe(
        // Signed in again only if the refresh was stored: one that came back after a sign-out
        // or another refresh is discarded (see HeadlessAuthApiService.refreshToken).
        map(
          (res) => this.tokenStore.getRefreshToken() === (res.data?.refresh_token ?? refreshToken)
        ),
        catchError(() => of(false))
      );
    }

    if (!probedToken) {
      return of(false);
    }

    return this.headless.getSession().pipe(
      map((res) => {
        if (this.tokenStore.getSessionToken() !== probedToken) {
          return false;
        }
        const info = authInfo(res);
        if (!info.isAuthenticated || res.status !== 200 || !info.user) {
          return false;
        }
        this.tokenStore.unblockSessionCookieFallback();
        this.authSnapshot.set(res);
        this.tokenStore.setFromMeta(res.meta);
        this.syncUserFromSnapshot(res);
        return true;
      }),
      catchError(() => of(false))
    );
  }

  /**
   * Ends the client's sign-in. If someone was signed in and the page needs a login, goes to
   * the login page; a public page stays, signed out. `wasSignedIn`
   * says so for a caller that knew it before a session recheck cleared the signed-in state.
   */
  invalidateClientAuthAndGoLogin(options?: {
    sessionExpired?: boolean;
    wasSignedIn?: boolean;
  }): void {
    if (this.reloadRequested) {
      return;
    }
    const wasSignedIn =
      !!options?.wasSignedIn ||
      this.isLoggedIn() ||
      this.hasProvisionalSession() ||
      !!this.currentUser();
    this.clearStaleClientSession();
    if (!wasSignedIn) {
      return;
    }
    // One session end gives one notice; a request sent before it ended may report it again
    // later, and must not bring the notice back once it was used.
    if (!this.sessionEnded) {
      this.sessionEnded = true;
      this.sessionEndedNotice = { sessionExpired: !!options?.sessionExpired };
    }
    // Only a page that needs a login sends the visitor to sign in; a public one (landing,
    // gallery) stays, signed out. A page still loading is judged once it has landed.
    this.afterNavigationSettles(() => {
      if (
        this.goingToLogin ||
        this.canActivateAsLoggedIn() ||
        !routeRequiresLogin(this.router.routerState.snapshot.root)
      ) {
        return;
      }
      // Warns once; a later report retries only the redirect, e.g. after a page that held
      // unsaved edits kept the visitor from leaving.
      const notice = this.takeSessionEndedNotice();
      if (notice?.signedOutInAnotherTab) {
        this.message.info(this.translate.instant('AUTH.SIGNED_OUT_IN_ANOTHER_TAB'));
      } else if (notice?.sessionExpired) {
        this.message.warning(this.translate.instant('AUTH.SESSION_EXPIRED'));
      }
      this.startLoginRedirect();
    });
  }

  /**
   * Sends to sign in for an ended session, once at a time: a redirect already under way is not
   * started again. One that fails leaves the way open for a later try.
   */
  private startLoginRedirect(): void {
    if (this.goingToLogin) {
      return;
    }
    this.goingToLogin = true;
    void this.goToLoginAndComeBack().finally(() => (this.goingToLogin = false));
  }

  /**
   * Opens the login page; the next sign-in comes back to the page the visitor is on. A login
   * page that fails to open (e.g. its chunk didn't load) is logged; a later report can try again.
   */
  private goToLoginAndComeBack(): Promise<boolean> {
    return this.router
      .navigate([ALLAUTH_LOGIN_URL], { queryParams: { next: this.router.url } })
      .catch((err: unknown) => {
        console.error('[auth] Failed to open the login page', err);
        return false;
      });
  }

  /**
   * Takes the notice of a signed-in session that ended without the visitor being sent to sign
   * in yet: `null` when there is none or it was already used. The login check uses it to say why
   * it sends the visitor to sign in.
   */
  takeSessionEndedNotice(): SessionEndedNotice | null {
    const notice = this.sessionEndedNotice;
    this.sessionEndedNotice = null;
    return notice;
  }

  /**
   * Runs `fn` now, or once the navigation under way (the first one included) has ended. One
   * cancelled by a redirect or by a newer navigation hasn't: the page that loads instead is the
   * one to judge.
   */
  private afterNavigationSettles(fn: () => void): void {
    if (this.router.navigated && !this.router.getCurrentNavigation()) {
      fn();
      return;
    }
    this.router.events
      .pipe(
        filter(
          (e) =>
            e instanceof NavigationEnd ||
            e instanceof NavigationError ||
            e instanceof NavigationSkipped ||
            (e instanceof NavigationCancel &&
              e.code !== NavigationCancellationCode.Redirect &&
              e.code !== NavigationCancellationCode.SupersededByNewNavigation)
        ),
        take(1)
      )
      .subscribe(() => fn());
  }

  applyMetaTokens(meta: AuthenticationMeta | undefined): void {
    this.tokenStore.setFromMeta(meta);
  }

  bootstrapSessionFromServer(options?: {
    fetchProfile?: boolean;
  }): Observable<AuthenticatedOrChallenge> {
    return this.headless
      .getSession()
      .pipe(switchMap((res) => this.applyHeadlessSuccess(res, options)));
  }

  /**
   * After browser OAuth return: **`GET /auth/browser/…/session` first** (cookie + credentials)
   * so split-host setups work: `sessionid` lives on the API host and is not readable via JS
   * `getCookie` from the SPA origin. If the browser session is not established, fall back to
   * app `GET /auth/app/…/session` (e.g. existing `meta.session_token` / same-origin cookie seed).
   *
   * Same-origin deployments may still seed `X-Session-Token` from a readable `sessionid` below.
   *
   * `HttpClient` reports HTTP **401/403** on `GET …/session` as {@link HttpErrorResponse} — the
   * headless envelope can still be JSON in {@link HttpErrorResponse.error}; unwrap so fallback
   * can run.
   */
  bootstrapSessionAfterOAuthRedirect(options?: {
    fetchProfile?: boolean;
  }): Observable<AuthenticatedOrChallenge> {
    const fetchProfile = options?.fetchProfile;

    // Same-origin only: seed from readable `sessionid` when not in post-logout blocked state.
    if (!this.tokenStore.isSessionCookieFallbackBlocked() && !this.tokenStore.getSessionToken()) {
      const sessionId = getCookie('sessionid');
      if (sessionId) {
        this.tokenStore.setSessionToken(sessionId);
      }
    }

    return this.headless.getBrowserSession().pipe(
      catchError((err) => this.observableHeadlessEnvelopeFromSessionHttpFailure(err)),
      switchMap((browserRes) => {
        if (this.isOauthReturnSessionEstablished(browserRes)) {
          return this.applyHeadlessSuccess(browserRes, { fetchProfile });
        }
        return this.headless.getSession().pipe(
          catchError((err) => this.observableHeadlessEnvelopeFromSessionHttpFailure(err)),
          switchMap((appRes) =>
            this.applyHeadlessSuccess(
              this.isOauthReturnSessionEstablished(appRes) ? appRes : browserRes,
              { fetchProfile }
            )
          ),
          catchError(() => this.applyHeadlessSuccess(browserRes, { fetchProfile }))
        );
      })
    );
  }

  /** Map HTTP errors on app or browser session GET into a headless envelope so OAuth bootstrap can continue. */
  private observableHeadlessEnvelopeFromSessionHttpFailure(
    err: unknown
  ): Observable<AuthenticatedOrChallenge> {
    if (!(err instanceof HttpErrorResponse)) {
      return throwError(() => err);
    }
    const body = err.error;
    if (
      body &&
      typeof body === 'object' &&
      typeof (body as { status?: unknown }).status === 'number'
    ) {
      return of(body as AuthenticatedOrChallenge);
    }
    return of({
      status: 401,
      data: { flows: [] },
      meta: { is_authenticated: false },
    } as AuthenticationResponse);
  }

  /** True when OAuth callback should treat the user as logged in with a usable profile payload. */
  private isOauthReturnSessionEstablished(res: AuthenticatedOrChallenge): boolean {
    const info = authInfo(res);
    return !!(info.user && info.isAuthenticated && res.status === 200);
  }

  applyHeadlessSuccess(
    res: AuthenticatedOrChallenge,
    options?: { fetchProfile?: boolean; _depth?: number }
  ): Observable<AuthenticatedOrChallenge> {
    const depth = options?._depth ?? 0;
    if (depth > 5) {
      return of(res);
    }
    this.authSnapshot.set(res);
    if (authInfo(res).isAuthenticated && res.status === 200) {
      this.tokenStore.unblockSessionCookieFallback();
    }
    this.tokenStore.setFromMeta(res.meta);
    this.syncUserFromSnapshot(res);

    const fetchProfile = options?.fetchProfile !== false;

    const payloadUser =
      res.status === 200 && res.data && 'user' in res.data ? res.data.user : undefined;
    if (res.meta?.is_authenticated && !payloadUser) {
      return this.headless
        .getSession()
        .pipe(
          switchMap((s) =>
            this.applyHeadlessSuccess(s, { ...options, fetchProfile, _depth: depth + 1 })
          )
        );
    }

    if (
      fetchProfile &&
      authInfo(res).isAuthenticated &&
      res.status === 200 &&
      res.data &&
      'user' in res.data &&
      res.data.user
    ) {
      return this.getProfile().pipe(
        tap((p) => {
          const cur = this.currentUser();
          const base = cur ?? this.mapHeadlessToUser(res.data!.user);
          const merged: User = {
            ...base,
            ...p,
            id: String(p.id ?? base.id),
            permissions: normalizeProfilePermissionCodes(p.permissions),
          };
          this.currentUser.set(merged);
          localStorage.setItem(this.USER_KEY, JSON.stringify(merged));
        }),
        map(() => res),
        catchError(() => of(res))
      );
    }

    return of(res);
  }

  private mapHeadlessToUser(h: HeadlessUser): User {
    return {
      id: String(h.id),
      name: h.display,
      email: h.email ?? '',
      phone: '',
      is_active: true,
      is_profile_completed: false,
      permissions: [],
    };
  }

  login(credentials: LoginRequest): Observable<AuthenticatedOrChallenge> {
    this.isLoading.set(true);
    return this.headless.login(credentials).pipe(
      switchMap((response) => this.applyHeadlessSuccess(response, { fetchProfile: true })),
      finalize(() => this.isLoading.set(false)),
      catchError((error) => throwError(() => error))
    );
  }

  register(userData: RegisterRequest): Observable<AuthenticatedOrChallenge> {
    this.isLoading.set(true);
    const body: Record<string, unknown> = { email: userData.email, password: userData.password };
    if (userData.phone) {
      body['phone'] = userData.phone;
    }
    return this.headless.signup(body).pipe(
      switchMap((response) => this.applyHeadlessSuccess(response, { fetchProfile: true })),
      finalize(() => this.isLoading.set(false)),
      catchError((error) => throwError(() => error))
    );
  }

  /**
   * Signs out and opens the login page. With `next` (an in-app path), the next sign-in returns
   * there, e.g. to the consent request the user was looking at with the wrong account.
   * With `landing`, opens that page instead of the login page, but only if the user is still on
   * the page they signed out from (its query may change, as a tab switch does): one they moved
   * to meanwhile is left alone.
   */
  logout(next?: string, landing?: string): Observable<void> {
    // A page giving way to another tab's session has no session of its own to end: the one
    // stored is the other tab's. Reloading shows it, and it can be signed out of from there.
    if (this.reloadRequested) {
      this.reloadForAnotherTab();
      return of(void 0);
    }
    // The page, not its query: switching tabs inside it (`?tab=`) is still being on it.
    const pathOf = (url: string) => url.split(/[?#]/)[0];
    const startPath = pathOf(this.router.url);
    const toLogin = () => {
      if (landing) {
        return pathOf(this.router.url) === startPath
          ? this.router.navigate([landing])
          : Promise.resolve(false);
      }
      return next
        ? this.router.navigate([ALLAUTH_LOGIN_URL], { queryParams: { next } })
        : this.router.navigate([ALLAUTH_LOGIN_URL]);
    };
    this.loggingOut = true;
    this.tokenStore.blockSessionCookieFallback();
    this.clearLocalAuthUi({ preserveSessionStorageToken: false });
    this.authSnapshot.set(undefined);

    return forkJoin([
      this.headless.deleteSession().pipe(catchError(() => of(null))),
      this.headless.deleteBrowserSession().pipe(catchError(() => of(null))),
    ]).pipe(
      tap(() => {
        this.tokenStore.clearSessionToken();
        this.prevAuthForRedirect = undefined;
        void toLogin();
      }),
      catchError(() => {
        this.tokenStore.clearSessionToken();
        this.prevAuthForRedirect = undefined;
        void toLogin();
        return of(void 0);
      }),
      finalize(() => {
        this.loggingOut = false;
      }),
      map(() => void 0)
    );
  }

  getProfile(): Observable<UpdateProfileResponse> {
    return this.http.get<UpdateProfileResponse>(`${this.API_BASE_URL}/auth/profile/`);
  }

  /** Merges full CMS profile payload (including `permissions`) into {@link currentUser}. */
  applyProfileFromApi(profile: UpdateProfileResponse): void {
    const cur = this.currentUser();
    const base: User =
      cur ??
      ({
        id: String(profile.id),
        name: profile.name,
        email: profile.email,
        phone: profile.phone ?? '',
        is_active: profile.is_active,
        is_profile_completed: profile.is_profile_completed,
        permissions: [],
      } as User);
    const merged: User = {
      ...base,
      ...profile,
      id: String(profile.id ?? base.id),
      permissions: normalizeProfilePermissionCodes(profile.permissions),
    };
    this.currentUser.set(merged);
    localStorage.setItem(this.USER_KEY, JSON.stringify(merged));
    this.syncPreferredLanguage(profile);
  }

  /**
   * Keeps the language the backend emails the user in equal to the UI language.
   * The profile loads on boot and login, so a switch (which reloads the page) lands here.
   */
  private syncPreferredLanguage(profile: UpdateProfileResponse): void {
    const uiLang = this.translate.getCurrentLang();
    if (!profile.preferred_language || (uiLang !== 'en' && uiLang !== 'ar')) {
      return;
    }
    if (profile.preferred_language === uiLang) {
      return;
    }
    this.updateProfile({ preferred_language: uiLang }).subscribe({
      error: (err) => console.error('[auth] Failed to save preferred language', err),
    });
  }

  /** Full CMS profile payload for account hub (includes bio, URLs, etc.). */
  getProfileDetails(): Observable<UpdateProfileResponse> {
    return this.http.get<UpdateProfileResponse>(`${this.API_BASE_URL}/auth/profile/`);
  }

  updateProfile(profileData: UpdateProfileRequest): Observable<UpdateProfileResponse> {
    return this.http
      .put<UpdateProfileResponse>(`${this.API_BASE_URL}/auth/profile/`, profileData)
      .pipe(
        tap((response) => {
          const currentUser = this.currentUser();
          if (!currentUser) {
            return;
          }
          const updatedUser: User = {
            ...currentUser,
            ...profileData,
            is_profile_completed: response.is_profile_completed,
            permissions:
              response.permissions !== undefined
                ? normalizeProfilePermissionCodes(response.permissions)
                : currentUser.permissions,
          };
          this.currentUser.set(updatedUser);
          localStorage.setItem(this.USER_KEY, JSON.stringify(updatedUser));
        })
      );
  }

  /** Developer API keys (`SessionToken` security in OpenAPI). */
  listApiKeys(): Observable<ManagedApiKey[]> {
    return this.http
      .get<unknown>(`${this.API_BASE_URL}/api-keys/`)
      .pipe(map((body) => parseApiKeysList(body)));
  }

  createApiKey(payload: ApiKeyCreateIn): Observable<ApiKeyCreateResult> {
    return this.http
      .post<unknown>(`${this.API_BASE_URL}/api-keys/`, payload)
      .pipe(map((body) => parseApiKeyCreated(body)));
  }

  updateApiKey(id: string, patch: ApiKeyPatchIn): Observable<ManagedApiKey> {
    return this.http
      .patch<unknown>(`${this.API_BASE_URL}/api-keys/${encodeURIComponent(id)}/`, patch)
      .pipe(
        map((body) => {
          const row = normalizeApiKeyRow(body);
          if (!row) {
            throw new Error('[api-keys] Unexpected update response shape');
          }
          return row;
        })
      );
  }

  deleteApiKey(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.API_BASE_URL}/api-keys/${encodeURIComponent(id)}/`)
      .pipe(map(() => void 0));
  }

  /**
   * Starts Google OAuth via browser-mode navigational form POST
   * (`POST .../auth/browser/v1/auth/provider/redirect`).
   */
  async startGoogleOAuth(
    callbackUrl: string,
    process: 'login' | 'connect' = 'login'
  ): Promise<{ kind: 'redirecting' } | { kind: 'error'; message: string }> {
    return await this.startProviderOAuth(ALLAUTH_SOCIAL_PROVIDER_GOOGLE, callbackUrl, process);
  }

  /**
   * Starts GitHub OAuth via browser-mode navigational form POST
   * (`POST .../auth/browser/v1/auth/provider/redirect`).
   */
  async startGitHubOAuth(
    callbackUrl: string,
    process: 'login' | 'connect' = 'login'
  ): Promise<{ kind: 'redirecting' } | { kind: 'error'; message: string }> {
    return await this.startProviderOAuth(ALLAUTH_SOCIAL_PROVIDER_GITHUB, callbackUrl, process);
  }

  private async startProviderOAuth(
    providerId: string,
    callbackUrl: string,
    process: 'login' | 'connect'
  ): Promise<{ kind: 'redirecting' } | { kind: 'error'; message: string }> {
    // A page giving way to another tab's session clears nothing of it: it reloads, and the
    // provider sign-in can start again from there.
    if (this.reloadRequested) {
      this.reloadForAnotherTab();
      return { kind: 'redirecting' };
    }
    if (process === 'login') {
      this.tokenStore.blockSessionCookieFallback();
      this.tokenStore.clear();
      setCrossOriginDjangoCsrfToken(null);
      clearReadableDjangoAuthCookies();
      await firstValueFrom(this.headless.deleteBrowserSession().pipe(catchError(() => of(null))));
    }
    if (process === 'connect' && !this.tokenStore.getSessionToken()) {
      return {
        kind: 'error',
        message: this.translate.instant('AUTH.PROVIDERS.SESSION_TOKEN_REQUIRED'),
      };
    }
    if (!getDjangoCsrfTokenForRequest()) {
      await firstValueFrom(
        this.headless
          .getBrowserConfig()
          .pipe(catchError(() => of(undefined as ConfigurationResponse | undefined)))
      );
    }
    const result = await this.headless.redirectToProvider({
      provider: providerId,
      process,
      callbackUrl,
    });
    if (result.kind === 'error') {
      return { kind: 'error', message: result.message };
    }
    return { kind: 'redirecting' };
  }

  getStoredUser(): User | null {
    try {
      const userStr = localStorage.getItem(this.USER_KEY);
      return userStr ? (JSON.parse(userStr) as User) : null;
    } catch {
      return null;
    }
  }

  isLoggedIn(): boolean {
    return authInfo(this.authSnapshot()).isAuthenticated;
  }

  getCurrentUser(): User | null {
    return this.currentUser();
  }

  verifyEmailWithKey(key: string): Observable<AuthenticatedOrChallenge> {
    return this.headless
      .verifyEmail({ key })
      .pipe(switchMap((r) => this.applyHeadlessSuccess(r, { fetchProfile: true })));
  }

  resendEmailVerification(): Observable<unknown> {
    return this.headless.resendEmailVerification();
  }

  readonly headlessAuth = this.headless;

  private readNextQueryParam(): string {
    const tree = this.router.parseUrl(this.router.url);
    const params = tree.queryParams;
    // Support both the canonical `next` param and the legacy `returnUrl` alias.
    const raw = params['next'] || params['returnUrl'];
    return typeof raw === 'string' &&
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.startsWith('/\\')
      ? raw
      : ALLAUTH_LOGIN_REDIRECT_URL;
  }

  /**
   * While on headless social return routes, {@link OauthCallbackPage} owns post-OAuth navigation
   * (`next`, provider-signup). Skip global `LOGGED_IN` redirects here to avoid racing `/gallery`.
   */
  private isOAuthProviderCallbackRoute(): boolean {
    const path = this.router.url.split(/[?#]/)[0];
    return path.endsWith('/account/provider/callback') || path.endsWith('/auth/oauth/callback');
  }

  private async handleAuthChangeEvent(evt: AuthChangeEventType, auth: unknown): Promise<void> {
    switch (evt) {
      case AuthChangeEvent.LOGGED_OUT:
        await this.router.navigateByUrl(ALLAUTH_LOGOUT_REDIRECT_URL);
        break;
      case AuthChangeEvent.LOGGED_IN:
        if (this.isOAuthProviderCallbackRoute()) {
          break;
        }
        await this.router.navigateByUrl(this.readNextQueryParam());
        break;
      case AuthChangeEvent.REAUTHENTICATED: {
        const next = this.readNextQueryParam();
        await this.router.navigateByUrl(next);
        break;
      }
      case AuthChangeEvent.REAUTHENTICATION_REQUIRED: {
        const flows = (auth as { data?: { flows?: Flow[] } })?.data?.flows;
        const flow = flows?.[0];
        if (!flow) {
          break;
        }
        const path = pathForFlow(flow);
        await this.router.navigate([path], {
          queryParams: { next: this.router.url },
          state: { reauth: auth },
        });
        break;
      }
      case AuthChangeEvent.FLOW_UPDATED: {
        const p = pathForPendingFlow(auth);
        if (!p) {
          console.error('[auth] FLOW_UPDATED without pending flow route');
          break;
        }
        // Keep the return page (e.g. the OAuth consent page) through MFA and other steps.
        await this.router.navigateByUrl(withContinueUrl(p, currentContinueUrl(this.router)));
        break;
      }
      default:
        break;
    }
  }
}

/** An allauth answer saying the session is gone (410). */
/** Notes this tab keeps across a reload (sessionStorage); `false` when it can't write them. */
function writeSessionFlag(key: string): boolean {
  try {
    sessionStorage.setItem(key, '1');
    return true;
  } catch {
    return false;
  }
}

function readSessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function dropSessionFlag(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/** A request that got no answer about the session: no response, or a failing server. */
function isUnanswered(err: unknown): boolean {
  return !(err instanceof HttpErrorResponse) || err.status === 0 || err.status >= 500;
}

function isSessionGone(msg: unknown): boolean {
  return (msg as { status?: unknown } | null)?.status === 410;
}
