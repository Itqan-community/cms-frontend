import type { ActivatedRoute, ParamMap, Router } from '@angular/router';

/** An in-app path: starts with `/`, but not `//host` or `/\host`, which name another origin. */
function isInAppPath(raw: string): boolean {
  return raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\');
}

/** Official SPA uses `next`; legacy CMS used `returnUrl`. Only an in-app path is returned. */
export function readContinueUrl(params: ParamMap): string {
  const raw = params.get('next') || params.get('returnUrl') || '/gallery';
  return isInAppPath(raw) ? raw : '/gallery';
}

/**
 * The current page's `next` (or legacy `returnUrl`) when it is an in-app path, else `null`, so
 * a step the user is sent to mid-sign-in (MFA, …) can pass it on.
 */
export function currentContinueUrl(router: Pick<Router, 'url' | 'parseUrl'>): string | null {
  if (typeof router.url !== 'string' || typeof router.parseUrl !== 'function') {
    return null;
  }
  const params = router.parseUrl(router.url).queryParams;
  const raw: unknown = params['next'] || params['returnUrl'];
  return typeof raw === 'string' && isInAppPath(raw) ? raw : null;
}

/** `path` with `next` added, so the page at `path` sends the user on to `next` afterwards. */
export function withContinueUrl(path: string, next: string | null): string {
  if (!next) {
    return path;
  }
  return `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}`;
}

/**
 * Absolute `callback_url` for headless `RedirectToProviderForm` (django-allauth validates absolute URLs).
 * Preserves `next` / `returnUrl` from the current route so `/account/provider/callback` can resume flow.
 *
 * @param opts.origin — override `window.location.origin` (tests / non-browser without spying `location`).
 */
export function buildHeadlessOAuthCallbackUrl(
  route: ActivatedRoute | null,
  opts?: { origin?: string }
): string {
  const pathOnly = '/account/provider/callback';
  const win = typeof window !== 'undefined' ? window : undefined;
  const origin = opts?.origin ?? win?.location.origin;
  if (!origin) {
    return pathOnly;
  }
  const params = route?.snapshot?.queryParamMap;
  const next = params?.get('next') || params?.get('returnUrl');
  if (next && next.startsWith('/')) {
    const u = new URL(pathOnly, origin);
    u.searchParams.set('next', next);
    return u.toString();
  }
  return `${origin}${pathOnly}`;
}

/** Callback URL after linking a provider — return user to connected-accounts page. */
export function buildHeadlessConnectOAuthCallbackUrl(
  nextPath = '/account/providers',
  opts?: { origin?: string }
): string {
  const pathOnly = '/account/provider/callback';
  const win = typeof window !== 'undefined' ? window : undefined;
  const origin = opts?.origin ?? win?.location.origin;
  if (!origin) {
    return pathOnly;
  }
  const u = new URL(pathOnly, origin);
  if (nextPath.startsWith('/')) {
    u.searchParams.set('next', nextPath);
  }
  return u.toString();
}
