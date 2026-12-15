import { HttpErrorResponse } from '@angular/common/http';
import { DefaultUrlSerializer, Router } from '@angular/router';
import type { Flow } from './headless-api.types';
import {
  getPendingFlow,
  isReauthenticationBody,
  tryNavigateForAuth401,
} from './headless-auth-flow.util';

describe('headless-auth-flow.util', () => {
  function stubRouter(): { router: Router; urls: string[] } {
    const urls: string[] = [];
    const router = {
      navigateByUrl: (url: string) => {
        urls.push(url);
        return Promise.resolve(true);
      },
    } as unknown as Router;
    return { router, urls };
  }

  it('getPendingFlow returns first pending', () => {
    const f = getPendingFlow([
      { id: 'login' },
      { id: 'login_by_code', is_pending: true },
    ] as Flow[]);
    expect(f?.id).toBe('login_by_code');
  });

  it('isReauthenticationBody detects reauth 401', () => {
    const ok = isReauthenticationBody({
      status: 401,
      meta: { is_authenticated: true },
      data: { flows: [{ id: 'reauthenticate' }] },
    });
    expect(ok).toBe(true);
  });

  it('isReauthenticationBody detects mfa_reauthenticate 401', () => {
    const ok = isReauthenticationBody({
      status: 401,
      meta: { is_authenticated: true },
      data: { flows: [{ id: 'mfa_reauthenticate' }] },
    });
    expect(ok).toBe(true);
  });

  it('tryNavigateForAuth401 navigates for verify_email', () => {
    const { router, urls } = stubRouter();
    const err = new HttpErrorResponse({
      status: 401,
      error: {
        status: 401,
        data: { flows: [{ id: 'verify_email', is_pending: true }] },
        meta: { is_authenticated: false },
      },
    });
    const done = tryNavigateForAuth401(router, err);
    expect(done).toBe(true);
    expect(urls[0]).toBe('/account/verify-email');
  });

  it('tryNavigateForAuth401 navigates for password_reset_by_code', () => {
    const { router, urls } = stubRouter();
    const err = new HttpErrorResponse({
      status: 401,
      error: {
        status: 401,
        data: { flows: [{ id: 'password_reset_by_code', is_pending: true }] },
        meta: { is_authenticated: false },
      },
    });
    const done = tryNavigateForAuth401(router, err);
    expect(done).toBe(true);
    expect(urls[0]).toBe('/account/password/reset/confirm');
  });

  it('tryNavigateForAuth401 does not navigate when password_reset_by_code is listed but not pending', () => {
    const { router, urls } = stubRouter();
    const err = new HttpErrorResponse({
      status: 401,
      error: {
        status: 401,
        data: {
          flows: [{ id: 'reauthenticate' }, { id: 'password_reset_by_code', is_pending: false }],
        },
        meta: { is_authenticated: true },
      },
    });
    const done = tryNavigateForAuth401(router, err);
    expect(done).toBe(false);
    expect(urls.length).toBe(0);
  });

  it('tryNavigateForAuth401 navigates for provider_signup', () => {
    const { router, urls } = stubRouter();
    const err = new HttpErrorResponse({
      status: 401,
      error: {
        status: 401,
        data: { flows: [{ id: 'provider_signup', is_pending: true }] },
        meta: { is_authenticated: false },
      },
    });
    const done = tryNavigateForAuth401(router, err);
    expect(done).toBe(true);
    expect(urls[0]).toBe('/account/provider/signup');
  });

  describe('return page through a pending step', () => {
    const serializer = new DefaultUrlSerializer();
    const CONSENT =
      '/oauth/authorize?response_type=code&client_id=https:%2F%2Fclaude.ai%2Fx&state=a%26b';
    const mfaRequired = new HttpErrorResponse({
      status: 401,
      error: {
        status: 401,
        data: { flows: [{ id: 'mfa_authenticate', is_pending: true, types: ['totp'] }] },
        meta: { is_authenticated: false },
      },
    });

    /** A router sitting on `/account/login?next=<next>`, as the auth guard leaves it. */
    function routerOnLogin(next: string): { router: Router; urls: string[] } {
      const urls: string[] = [];
      const url = serializer.serialize(
        serializer.parse(`/account/login?next=${encodeURIComponent(next)}`)
      );
      const router = {
        url,
        parseUrl: (u: string) => serializer.parse(u),
        navigateByUrl: (u: string) => {
          urls.push(u);
          return Promise.resolve(true);
        },
      } as unknown as Router;
      return { router, urls };
    }

    it('keeps next when login needs MFA', () => {
      const { router, urls } = routerOnLogin(CONSENT);

      expect(tryNavigateForAuth401(router, mfaRequired)).toBeTrue();

      const target = serializer.parse(urls[0]);
      expect(urls[0].split('?')[0]).toBe('/account/authenticate/totp');
      expect(target.queryParams['next']).toBe(CONSENT);
    });

    it('drops a next that names another origin', () => {
      const { router, urls } = routerOnLogin('//evil.example/cb');

      tryNavigateForAuth401(router, mfaRequired);

      expect(urls[0]).toBe('/account/authenticate/totp');
    });
  });
});
