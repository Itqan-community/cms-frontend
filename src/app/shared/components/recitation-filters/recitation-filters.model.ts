import type { TimingLevel } from '../timing-level-badge/timing-level-badge.component';

/** `?timing_level=` value: a level the recitation has, or `none` for no timings. */
export type TimingLevelFilter = TimingLevel | 'none';

/** The gallery's recitation filters (B48). Empty arrays / null mean "any". */
export interface RecitationFilters {
  timingLevels: TimingLevelFilter[];
  riwayahIds: number[];
  qiraahIds: number[];
  bitrateKbps: number[];
}

export const EMPTY_RECITATION_FILTERS: RecitationFilters = {
  timingLevels: [],
  riwayahIds: [],
  qiraahIds: [],
  bitrateKbps: [],
};

export const TIMING_LEVEL_FILTERS: readonly TimingLevelFilter[] = [
  'ayah',
  'sentence',
  'word',
  'none',
];

/** `GET /recitation-filters/`: riwayahs, qiraahs and track bitrates (highest first) the gallery's recitations use. */
export interface RecitationFilterOptions {
  riwayahs: { id: number; name: string; qiraah_id: number; count: number }[];
  qiraahs: { id: number; name: string; count: number }[];
  bitrates: { kbps: number; count: number }[];
}

export function hasRecitationFilters(f: RecitationFilters): boolean {
  return (
    f.timingLevels.length > 0 ||
    f.riwayahIds.length > 0 ||
    f.qiraahIds.length > 0 ||
    f.bitrateKbps.length > 0
  );
}

function ids(values: string[]): number[] {
  return [...new Set(values.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

/** Reads the filters from the URL (`timing_level`, `riwayah`, `qiraah`, `kbps`), dropping bad values. */
export function recitationFiltersFromParams(params: {
  getAll(name: string): string[];
  get(name: string): string | null;
}): RecitationFilters {
  const levels = params
    .getAll('timing_level')
    .filter((v): v is TimingLevelFilter => (TIMING_LEVEL_FILTERS as readonly string[]).includes(v));
  return {
    timingLevels: [...new Set(levels)],
    riwayahIds: ids(params.getAll('riwayah')),
    qiraahIds: ids(params.getAll('qiraah')),
    bitrateKbps: ids(params.getAll('kbps')),
  };
}

/** The URL query params for the filters; null clears a param. */
export function recitationFiltersToParams(
  f: RecitationFilters
): Record<string, string[] | string | null> {
  return {
    timing_level: f.timingLevels.length ? f.timingLevels : null,
    riwayah: f.riwayahIds.length ? f.riwayahIds.map(String) : null,
    qiraah: f.qiraahIds.length ? f.qiraahIds.map(String) : null,
    kbps: f.bitrateKbps.length ? f.bitrateKbps.map(String) : null,
  };
}
