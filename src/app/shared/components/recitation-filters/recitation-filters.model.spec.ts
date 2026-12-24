import { convertToParamMap } from '@angular/router';
import {
  EMPTY_RECITATION_FILTERS,
  recitationFiltersFromParams,
  recitationFiltersToParams,
} from './recitation-filters.model';

describe('recitation filters model', () => {
  it('reads valid URL values and drops the rest', () => {
    const params = convertToParamMap({
      timing_level: ['word', 'word', 'letter', 'none'],
      riwayah: ['3', '0', 'x', '3'],
      qiraah: '2',
      kbps: ['192', '-1', 'x', '192'],
    });

    expect(recitationFiltersFromParams(params)).toEqual({
      timingLevels: ['word', 'none'],
      riwayahIds: [3],
      qiraahIds: [2],
      bitrateKbps: [192],
    });
  });

  it('round-trips through the URL params', () => {
    const filters = {
      timingLevels: ['ayah' as const],
      riwayahIds: [1, 2],
      qiraahIds: [],
      bitrateKbps: [128, 320],
    };

    const params = recitationFiltersToParams(filters);

    expect(params).toEqual({
      timing_level: ['ayah'],
      riwayah: ['1', '2'],
      qiraah: null,
      kbps: ['128', '320'],
    });
    expect(
      recitationFiltersFromParams(convertToParamMap(params as Record<string, string[]>))
    ).toEqual(filters);
  });

  it('clears every param for empty filters', () => {
    expect(Object.values(recitationFiltersToParams(EMPTY_RECITATION_FILTERS))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});
