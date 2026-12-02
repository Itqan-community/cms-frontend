import {
  formatDrift,
  formatNudgeStep,
  formatTimestamp,
  formatRulerLabel,
  parseTimestamp,
} from './timestamp-format.util';

describe('formatTimestamp', () => {
  it('always shows milliseconds, because milliseconds are what is edited', () => {
    expect(formatTimestamp(201_480)).toBe('00:03:21.480');
  });

  it('pads every field', () => {
    expect(formatTimestamp(1)).toBe('00:00:00.001');
  });

  it('carries into hours for a long surah', () => {
    expect(formatTimestamp(7_384_120)).toBe('02:03:04.120');
  });

  it('rounds sub-millisecond values', () => {
    expect(formatTimestamp(1_000.6)).toBe('00:00:01.001');
  });

  it('clamps a negative value to zero rather than printing a negative clock', () => {
    expect(formatTimestamp(-5_000)).toBe('00:00:00.000');
  });

  it('shows an em dash when there is nothing to show', () => {
    expect(formatTimestamp(null)).toBe('—');
    expect(formatTimestamp(undefined)).toBe('—');
    expect(formatTimestamp(Number.NaN)).toBe('—');
  });
});

describe('formatDrift', () => {
  it('signs a forward move', () => {
    expect(formatDrift(120)).toBe('+120 ms');
  });

  it('keeps the minus on a backward move', () => {
    expect(formatDrift(-120)).toBe('-120 ms');
  });

  it('shows no sign at rest', () => {
    expect(formatDrift(0)).toBe('0 ms');
  });
});

describe('formatNudgeStep', () => {
  it('signs the step shown on the control', () => {
    expect(formatNudgeStep(10)).toBe('+10');
    expect(formatNudgeStep(-100)).toBe('-100');
  });
});

describe('parseTimestamp', () => {
  it('reads hh:mm:ss.mmm, mm:ss.mmm and plain seconds', () => {
    expect(parseTimestamp('00:01:19.800')).toBe(79_800);
    expect(parseTimestamp('1:19.8')).toBe(79_800);
    expect(parseTimestamp('79.8')).toBe(79_800);
    expect(parseTimestamp(' 79,812 ')).toBe(79_812);
    expect(parseTimestamp('٧٩٫٨')).toBe(79_800);
  });

  it('refuses anything else', () => {
    expect(parseTimestamp('')).toBeNull();
    expect(parseTimestamp('abc')).toBeNull();
    expect(parseTimestamp('1:75')).toBeNull();
    expect(parseTimestamp('-3')).toBeNull();
  });
});

describe('formatRulerLabel', () => {
  it('shows m:ss, with tenths when ticks are under a second apart', () => {
    expect(formatRulerLabel(79_000, 1_000)).toBe('1:19');
    expect(formatRulerLabel(79_500, 500)).toBe('1:19.5');
    expect(formatRulerLabel(3_600_000, 60_000)).toBe('60:00');
  });
});
