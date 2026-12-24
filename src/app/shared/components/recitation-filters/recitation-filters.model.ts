import type { TimingLevel } from '../timing-level-badge/timing-level-badge.component';

/** `?timing_level=` value: a level the recitation has, or `none` for no timings. */
export type TimingLevelFilter = TimingLevel | 'none';

/** The gallery's recitation filters (B48). Empty arrays / null mean "any". */
export interface RecitationFilters {
  timingLevels: TimingLevelFilter[];
  riwayahIds: number[];
  qiraahIds: number[];
  minBitrateKbps: number | null;
}

export const EMPTY_RECITATION_FILTERS: RecitationFilters = {
  timingLevels: [],
  riwayahIds: [],
  qiraahIds: [],
  minBitrateKbps: null,
};

export const TIMING_LEVEL_FILTERS: readonly TimingLevelFilter[] = [
  'ayah',
  'sentence',
  'word',
  'none',
];
export const MIN_BITRATE_OPTIONS: readonly number[] = [192, 256, 320];

/** `GET /recitation-filters/`: riwayahs and qiraahs the gallery's recitations use. */
export interface RecitationFilterOptions {
  riwayahs: { id: number; name: string; qiraah_id: number; count: number }[];
  qiraahs: { id: number; name: string; count: number }[];
}

export function hasRecitationFilters(f: RecitationFilters): boolean {
  return (
    f.timingLevels.length > 0 ||
    f.riwayahIds.length > 0 ||
    f.qiraahIds.length > 0 ||
    f.minBitrateKbps !== null
  );
}

function ids(values: string[]): number[] {
  return [...new Set(values.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

/** Reads the filters from the URL (`timing_level`, `riwayah`, `qiraah`, `min_kbps`), dropping bad values. */
export function recitationFiltersFromParams(params: {
  getAll(name: string): string[];
  get(name: string): string | null;
}): RecitationFilters {
  const levels = params
    .getAll('timing_level')
    .filter((v): v is TimingLevelFilter => (TIMING_LEVEL_FILTERS as readonly string[]).includes(v));
  const kbps = Number(params.get('min_kbps'));
  return {
    timingLevels: [...new Set(levels)],
    riwayahIds: ids(params.getAll('riwayah')),
    qiraahIds: ids(params.getAll('qiraah')),
    minBitrateKbps: MIN_BITRATE_OPTIONS.includes(kbps) ? kbps : null,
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
    min_kbps: f.minBitrateKbps !== null ? String(f.minBitrateKbps) : null,
  };
}
