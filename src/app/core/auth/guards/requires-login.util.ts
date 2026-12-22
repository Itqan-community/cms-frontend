import type { ActivatedRouteSnapshot, CanActivateFn } from '@angular/router';

/** Guards that send a visitor who isn't signed in to the login page. */
const loginGuards = new WeakSet<CanActivateFn>();

/** Marks `guard` as one that needs a signed-in user (see {@link routeRequiresLogin}). */
export function requiresLogin(guard: CanActivateFn): CanActivateFn {
  loginGuards.add(guard);
  return guard;
}

/**
 * Whether the page `root` shows needs a signed-in user: some route on its path is behind a
 * guard marked with {@link requiresLogin}. Public pages (landing, gallery, asset pages) aren't.
 */
export function routeRequiresLogin(root: ActivatedRouteSnapshot | null | undefined): boolean {
  for (let route = root; route; route = route.firstChild) {
    const guards = route.routeConfig?.canActivate ?? [];
    if (guards.some((g) => loginGuards.has(g as CanActivateFn))) {
      return true;
    }
  }
  return false;
}
