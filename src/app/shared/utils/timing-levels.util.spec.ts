import { timingLevelsOf } from './timing-levels.util';

describe('timingLevelsOf', () => {
  it('lists every timing level, falling back to the finest one from an older backend', () => {
    expect(timingLevelsOf({ timing_levels: ['ayah', 'word'], timing_level: 'word' })).toEqual([
      'ayah',
      'word',
    ]);
    expect(timingLevelsOf({ timing_level: 'sentence' })).toEqual(['sentence']);
    expect(timingLevelsOf({ timing_level: null })).toEqual([]);
  });
});
