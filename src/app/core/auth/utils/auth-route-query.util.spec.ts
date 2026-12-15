import { convertToParamMap } from '@angular/router';
import type { ActivatedRoute } from '@angular/router';
import {
  buildHeadlessConnectOAuthCallbackUrl,
  buildHeadlessOAuthCallbackUrl,
  readContinueUrl,
  withContinueUrl,
} from './auth-route-query.util';

describe('auth-route-query.util (OAuth callback)', () => {
  it('buildHeadlessOAuthCallbackUrl preserves next query param', () => {
    const route = {
      snapshot: { queryParamMap: convertToParamMap({ next: '/custom' }) },
    } as ActivatedRoute;

    expect(buildHeadlessOAuthCallbackUrl(route, { origin: 'https://cms.example' })).toBe(
      'https://cms.example/account/provider/callback?next=%2Fcustom'
    );
  });

  it('buildHeadlessConnectOAuthCallbackUrl defaults next to providers page', () => {
    expect(
      buildHeadlessConnectOAuthCallbackUrl('/account/providers', { origin: 'https://cms.example' })
    ).toBe('https://cms.example/account/provider/callback?next=%2Faccount%2Fproviders');
  });
});

describe('readContinueUrl (return url after login)', () => {
  const read = (next: string) => readContinueUrl(convertToParamMap({ next }));

  it('returns the oauth consent path with its whole query', () => {
    const next = '/oauth/authorize?response_type=code&client_id=https:%2F%2Fclaude.ai%2Fx&state=a';
    expect(read(next)).toBe(next);
  });

  it('never returns another origin', () => {
    expect(read('https://evil.example/cb')).toBe('/gallery');
    expect(read('//evil.example/cb')).toBe('/gallery');
    expect(read('/\\evil.example/cb')).toBe('/gallery');
  });
});

describe('withContinueUrl', () => {
  it('adds next, encoded, and leaves the path alone without one', () => {
    expect(withContinueUrl('/account/authenticate/totp', '/oauth/authorize?a=1&b=2')).toBe(
      '/account/authenticate/totp?next=%2Foauth%2Fauthorize%3Fa%3D1%26b%3D2'
    );
    expect(withContinueUrl('/x?y=1', '/z')).toBe('/x?y=1&next=%2Fz');
    expect(withContinueUrl('/account/authenticate/totp', null)).toBe('/account/authenticate/totp');
  });
});
