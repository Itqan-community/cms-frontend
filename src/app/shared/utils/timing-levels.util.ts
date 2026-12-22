import type { TimingLevel } from '../components/timing-level-badge/timing-level-badge.component';

/** Every timing level of a recitation, coarsest first; falls back to the single finest level
 *  from a backend that doesn't send `timing_levels` yet. */
export function timingLevelsOf(asset: {
  timing_levels?: TimingLevel[] | null;
  timing_level?: TimingLevel | null;
}): TimingLevel[] {
  if (asset.timing_levels) return asset.timing_levels;
  return asset.timing_level ? [asset.timing_level] : [];
}
