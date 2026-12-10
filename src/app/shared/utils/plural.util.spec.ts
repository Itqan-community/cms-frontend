import { pluralKey } from './plural.util';

describe('pluralKey', () => {
  it('uses one / other in English', () => {
    expect(pluralKey('X.AYAHS', 1, 'en')).toBe('X.AYAHS.one');
    expect(pluralKey('X.AYAHS', 0, 'en')).toBe('X.AYAHS.other');
    expect(pluralKey('X.AYAHS', 25, 'en')).toBe('X.AYAHS.other');
  });

  it('uses the six Arabic forms: 1, 2, 3-10, 11-99, 100+ and 0', () => {
    expect(pluralKey('X.AYAHS', 1, 'ar')).toBe('X.AYAHS.one');
    expect(pluralKey('X.AYAHS', 2, 'ar')).toBe('X.AYAHS.two');
    expect(pluralKey('X.AYAHS', 3, 'ar')).toBe('X.AYAHS.few');
    expect(pluralKey('X.AYAHS', 10, 'ar')).toBe('X.AYAHS.few');
    expect(pluralKey('X.AYAHS', 11, 'ar')).toBe('X.AYAHS.many');
    expect(pluralKey('X.AYAHS', 99, 'ar')).toBe('X.AYAHS.many');
    expect(pluralKey('X.AYAHS', 100, 'ar')).toBe('X.AYAHS.other');
    expect(pluralKey('X.AYAHS', 0, 'ar')).toBe('X.AYAHS.zero');
  });

  it('treats an unknown language as English', () => {
    expect(pluralKey('X.AYAHS', 2, '')).toBe('X.AYAHS.other');
  });
});
