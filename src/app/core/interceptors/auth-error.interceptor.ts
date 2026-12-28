import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, switchMap, throwError } from 'rxjs';
import * as Sentry from '@sentry/angular';
import { ALLAUTH_REAUTHENTICATE_URL } from '../auth/headless/allauth-auth.hooks';
import { AllauthAuthChangeBus } from '../auth/headless/allauth-auth-change.bus';
import { applyAllauthEnvelopeSideEffects } from '../auth/headless/allauth-envelope.util';
import {
  isAnonymousHeadlessSessionProbe,
  isHeadlessAppAuthUrl,
  isHeadlessAccountWebAuthnAuthenticatorsUrl,
  isHeadlessAppSessionUrl,
  isPublicAnonymousCmsRead,
} from '../auth/headless/headless-api-path.util';
import {
  isReauthenticationBody,
  tryNavigateForAuth401,
} from '../auth/headless/headless-auth-flow.util';
import { HeadlessAppTokenService } from '../auth/headless/headless-app-token.service';
import { AuthService } from '../auth/services/auth.service';
import { shouldSuppressSentryForHeadlessHttpError } from './auth-error-sentry-suppress.util';
import { environment } from '../../../environments/environment';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function retryWithoutSessionToken(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> {
  const retryReq = req.headers.has('X-Session-Token')
    ? req.clone({ headers: req.headers.delete('X-Session-Token') })
    : req;
  return next(retryReq);
}

function retryWithSessionToken(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
  token: string
): Observable<HttpEvent<unknown>> {
  return next(req.clone({ setHeaders: { 'X-Session-Token': token } }));
}

/**
 * App-mode headless: sync envelope side-effects from JSON bodies.
 * CMS APIs: session recheck when user was logged in; anonymous/stale tokens clear without login redirect.
 */
export function authErrorInterceptor(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> {
  const authService = inject(AuthService);
  const router = inject(Router);
  const apiBase = environment.API_BASE_URL;
  const adminApiBase = (environment as unknown as { ADMIN_API_BASE_URL?: string })
    .ADMIN_API_BASE_URL;
  const isApiRequest =
    (apiBase && req.url.includes(apiBase)) || (adminApiBase && req.url.includes(adminApiBase));

  // A page giving way to a session another tab changed acts as no one: it reads without the
  // session and sends no change, so nothing it still shows runs as the other tab's account.
  if (isApiRequest && authService.isRetiringForAnotherTab()) {
    if (!SAFE_METHODS.has(req.method)) {
      authService.noteRefusedWhileRetiring();
      return throwError(
        () =>
          new HttpErrorResponse({
            status: 0,
            statusText: 'Session changed in another tab',
            url: req.url,
          })
      );
    }
    return next(
      req.headers.has('X-Session-Token')
        ? req.clone({ headers: req.headers.delete('X-Session-Token') })
        : req
    );
  }

  const tokenStore = inject(HeadlessAppTokenService);
  const authBus = inject(AllauthAuthChangeBus);
  const hadSessionToken = !!tokenStore.getSessionToken();
  const wasLoggedIn = authService.canActivateAsLoggedIn();
  // The session this request was sent with (set by appSessionTokenInterceptor). If another
  // session is stored when the answer comes, a sign-in happened meanwhile (perhaps in another
  // tab): the answer is about a session that is gone and must not change the new one. No
  // session stored is not a replacement: a recheck that found this one ended cleared it.
  const sentToken = req.headers.get('X-Session-Token');
  // Sent with another tab's sign-in this tab is still checking: that check, not this request,
  // decides whether the session holds.
  const sentWhileChecking = authService.isCheckingCrossTabSession(sentToken);
  const sessionReplaced = (): boolean => {
    const current = tokenStore.getSessionToken();
    return sentToken !== null && current !== null && current !== sentToken;
  };

  // Only a public read is sent again under the newer session: another request was the
  // previous account's action, which the newer one did not ask for, so it fails as it came.
  const retryUnderCurrentSession = (err: HttpErrorResponse): Observable<HttpEvent<unknown>> => {
    if (!isPublicAnonymousCmsRead(req.url, req.method)) {
      return throwError(() => err);
    }
    // A page giving way to another tab's session reads without it, retries included.
    const current = authService.isRetiringForAnotherTab() ? null : tokenStore.getSessionToken();
    return current
      ? retryWithSessionToken(req, next, current)
      : retryWithoutSessionToken(req, next);
  };

  const clearStaleAndMaybeRetry = (err: HttpErrorResponse): Observable<HttpEvent<unknown>> => {
    if (sessionReplaced()) {
      return retryUnderCurrentSession(err);
    }
    authService.clearStaleClientSession();
    if (isPublicAnonymousCmsRead(req.url, req.method)) {
      return retryWithoutSessionToken(req, next);
    }
    return throwError(() => err);
  };

  const runCmsSessionRecheck = (err: HttpErrorResponse): Observable<HttpEvent<unknown>> => {
    if (!hadSessionToken) {
      return throwError(() => err);
    }

    // Stale token without an established login — clear and retry public reads only.
    if (!wasLoggedIn) {
      if (sentWhileChecking || authService.isCheckingCrossTabSession(sentToken)) {
        return isPublicAnonymousCmsRead(req.url, req.method)
          ? retryWithoutSessionToken(req, next)
          : throwError(() => err);
      }
      return clearStaleAndMaybeRetry(err);
    }

    return authService.sessionRecheckAfter401().pipe(
      switchMap((stillAuthenticated) => {
        if (sessionReplaced()) {
          return retryUnderCurrentSession(err);
        }
        if (stillAuthenticated) {
          return next(req);
        }
        if (isPublicAnonymousCmsRead(req.url, req.method)) {
          return clearStaleAndMaybeRetry(err);
        }
        authService.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
        return throwError(() => err);
      })
    );
  };

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (
        error.error &&
        typeof error.error === 'object' &&
        isHeadlessAppAuthUrl(req.url) &&
        !sessionReplaced()
      ) {
        applyAllauthEnvelopeSideEffects(error.error, tokenStore, authBus);
      }

      if (error.status === 401 && isReauthenticationBody(error.error)) {
        if (!isHeadlessAccountWebAuthnAuthenticatorsUrl(req.url)) {
          void router.navigate([ALLAUTH_REAUTHENTICATE_URL], {
            queryParams: { next: router.url },
          });
        }
        return throwError(() => error);
      }

      if (error.status === 410 && isHeadlessAppAuthUrl(req.url)) {
        if (sessionReplaced()) {
          // About the session a newer sign-in replaced: nothing to clear.
          return throwError(() => error);
        }
        if (tokenStore.getSessionToken() || wasLoggedIn) {
          if (wasLoggedIn) {
            // The auth bus cleared the signed-in state just above; say it was there.
            authService.invalidateClientAuthAndGoLogin({ sessionExpired: true, wasSignedIn: true });
          } else {
            authService.clearStaleClientSession();
          }
        } else if (isHeadlessAppSessionUrl(req.url) && req.method === 'GET') {
          tokenStore.clearSessionToken();
        }
        return throwError(() => error);
      }

      if (error.status === 401 || error.status === 403) {
        if (isHeadlessAppAuthUrl(req.url)) {
          if (
            error.status === 401 &&
            !isAnonymousHeadlessSessionProbe(req.url, req.method, error)
          ) {
            tryNavigateForAuth401(router, error);
          }
          return throwError(() => error);
        }

        if (isApiRequest) {
          return runCmsSessionRecheck(error);
        }
      } else if (error.status !== 410) {
        const suppressSentry = shouldSuppressSentryForHeadlessHttpError(req.url, req.method, error);
        if (!suppressSentry) {
          Sentry.captureException(error, {
            extra: {
              url: req.url,
              method: req.method,
              status: error.status,
              statusText: error.statusText,
            },
          });
        }
      }

      return throwError(() => error);
    })
  );
}
