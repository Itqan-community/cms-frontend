import { isSessionsEnvelope } from './headless-account-data.util';

describe('isSessionsEnvelope', () => {
  it('recognises both session list shapes, empty included', () => {
    expect(isSessionsEnvelope({ data: [] })).toBeTrue();
    expect(isSessionsEnvelope({ data: [{ id: 'a' }] })).toBeTrue();
    expect(isSessionsEnvelope({ data: { sessions: [] } })).toBeTrue();
  });

  it('rejects anything else', () => {
    expect(isSessionsEnvelope(null)).toBeFalse();
    expect(isSessionsEnvelope('x')).toBeFalse();
    expect(isSessionsEnvelope({})).toBeFalse();
    expect(isSessionsEnvelope({ data: null })).toBeFalse();
    expect(isSessionsEnvelope({ data: { unexpected: true } })).toBeFalse();
  });
});
