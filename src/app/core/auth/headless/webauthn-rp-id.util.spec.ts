import {
  assertOrPatchCreationRpId,
  assertOrPatchRequestRpId,
  WebAuthnRpIdMismatchError,
  isRpIdAllowedForHostname,
  RELATED_ORIGIN_HOSTS,
} from './webauthn-rp-id.util';

describe('webauthn-rp-id.util', () => {
  it('isRpIdAllowedForHostname allows exact match', () => {
    expect(isRpIdAllowedForHostname('localhost', 'localhost')).toBe(true);
    expect(isRpIdAllowedForHostname('cms.itqan.dev', 'cms.itqan.dev')).toBe(true);
  });

  it('isRpIdAllowedForHostname allows subdomain of rpId', () => {
    expect(isRpIdAllowedForHostname('itqan.dev', 'app.itqan.dev')).toBe(true);
  });

  it('isRpIdAllowedForHostname rejects unrelated domains', () => {
    expect(isRpIdAllowedForHostname('cms.itqan.dev', 'localhost')).toBe(false);
    expect(isRpIdAllowedForHostname('itqan.dev', 'localhost')).toBe(false);
  });

  it('isRpIdAllowedForHostname allows the Fanar hosts to use cms.itqan.dev passkeys', () => {
    expect(isRpIdAllowedForHostname('cms.itqan.dev', 'fanar.itqan.dev')).toBe(true);
    expect(isRpIdAllowedForHostname('cms.itqan.dev', 'staging.fanar.itqan.dev')).toBe(true);
    expect(isRpIdAllowedForHostname('cms.itqan.dev', 'other.fanar.itqan.dev')).toBe(false);
    expect(isRpIdAllowedForHostname('localhost', 'fanar.itqan.dev')).toBe(false);
  });

  it('the published related origins match the hosts the app allows', async () => {
    const response = await fetch('/.well-known/webauthn');
    const { origins } = (await response.json()) as { origins: string[] };
    expect(origins).toEqual(
      RELATED_ORIGIN_HOSTS['cms.itqan.dev'].map((hostname) => `https://${hostname}`)
    );
  });

  it('assertOrPatchCreationRpId throws when mismatch and not replacing', () => {
    const o = {
      rp: { id: 'cms.itqan.dev', name: 'x' },
      challenge: 'x',
      user: { id: '1', name: 'u' },
    };
    expect(() =>
      assertOrPatchCreationRpId(o as unknown as Record<string, unknown>, 'localhost', false)
    ).toThrowError(WebAuthnRpIdMismatchError);
  });

  it('assertOrPatchCreationRpId patches rp.id when replacing', () => {
    const o = {
      rp: { id: 'cms.itqan.dev', name: 'x' },
      challenge: 'x',
      user: { id: '1', name: 'u' },
    };
    assertOrPatchCreationRpId(o as unknown as Record<string, unknown>, 'localhost', true);
    expect((o.rp as { id: string }).id).toBe('localhost');
  });

  it('assertOrPatchRequestRpId patches rpId when replacing', () => {
    const o = { rpId: 'cms.itqan.dev', challenge: 'x' };
    assertOrPatchRequestRpId(o as Record<string, unknown>, 'localhost', true);
    expect(o['rpId']).toBe('localhost');
  });
});
