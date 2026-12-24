import { relativeTime } from './relative-time.pipe';

describe('relativeTime', () => {
  const now = new Date('2026-12-24T12:00:00Z');

  it('names a past time in the largest whole unit', () => {
    expect(relativeTime('2026-12-24T10:00:00Z', 'en', now)).toBe('2 hours ago');
    expect(relativeTime('2026-12-21T12:00:00Z', 'en', now)).toBe('3 days ago');
    expect(relativeTime('2026-12-24T11:59:50Z', 'en', now)).toBe('now');
  });

  it('names a future time', () => {
    expect(relativeTime('2026-12-29T12:00:00Z', 'en', now)).toBe('in 5 days');
  });

  it('keeps Western digits in Arabic', () => {
    expect(relativeTime('2026-12-19T12:00:00Z', 'ar', now)).toMatch(/5/);
  });

  it('returns an empty string for a missing or invalid date', () => {
    expect(relativeTime(null, 'en', now)).toBe('');
    expect(relativeTime('not a date', 'en', now)).toBe('');
  });
});
