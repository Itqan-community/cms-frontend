import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import type { TimingCoverage } from './recitations.models';

/** GET /portal/recitations/{slug}/qualities/ — OpenAPI QualityOut (portal qualities router). */
export interface RecitationQualityOut extends Partial<TimingCoverage> {
  id: number;
  name: string;
  name_ar: string | null;
  name_en: string | null;
  slug: string;
  is_default: boolean;
  tracks_count: number;
  created_at: string;
  updated_at: string;
  /**
   * Whether the quality is served publicly. Optional because the portal API does not
   * return it yet; absent is read as visible, matching the current backend behaviour
   * where every quality is public. Gated by `environment.recitationQualityVisibility`.
   */
  is_visible?: boolean;
  /** The version apps get (B40); null until a first version is approved and published. */
  published_version?: string | null;
  /** Set on a quality the server generated (lower-bitrate copies): the source quality's id. */
  generated_from_id?: number | null;
  generated_bitrate_kbps?: number | null;
  /**
   * Source quality: the highest measured bitrate of its uploaded tracks. Copies are offered only
   * below it; null for a generated quality or before any file is measured.
   */
  source_bitrate_kbps?: number | null;
  /** Timing levels the quality's draft tracks hold, coarsest first. */
  timing_levels?: TimingLevel[];
  /** Source quality: tracks whose lower-bitrate copies are still being made. */
  generating_tracks_count?: number;
  /** Source quality: tracks whose lower-bitrate copies failed. */
  failed_generation_tracks_count?: number;
}

/** POST /portal/recitations/{slug}/qualities/{quality_slug}/generate-lower-qualities/ body. */
export interface RecitationQualityGenerateLowerIn {
  bitrates_kbps: number[];
  /** Only count what would be queued (for the confirmation). */
  dry_run?: boolean;
}

/** Answer of generate-lower-qualities: how many tracks were (or would be) queued, and why others were not. */
export interface RecitationQualityGenerateLowerOut {
  queued: number;
  skipped_in_progress: number;
  skipped_existing: number;
  skipped_upscale: number;
  dry_run: boolean;
}

/** Nested on GET /portal/recitations/{slug}/ — lighter QualityOut on RecitationDetailOut. */
export interface RecitationDetailQualityRef {
  id: number;
  name: string;
  slug: string;
  is_default: boolean;
  /** The version apps get (B40); null until a first version is approved and published. */
  published_version?: string | null;
  generated_from_id?: number | null;
  generated_bitrate_kbps?: number | null;
}

/** POST/PATCH quality name fields — at least one non-empty name is required by the API. */
export interface RecitationQualityWriteIn {
  name_ar?: string;
  name_en?: string;
  /** Only sent once the API accepts it; see `is_visible` on `RecitationQualityOut`. */
  is_visible?: boolean;
  /** Only true is sent when promoting a quality to the public default. */
  is_default?: boolean;
}

/**
 * Audio quality axis of a quality variant. Values double as the English name fragment,
 * so `128kbps` yields the `128kbps` quality name and the `128kbps` slug.
 *
 * `ORIGINAL` means "the quality the publisher uploaded", which the auto-created default
 * quality implicitly holds — it is offered only in combination with effects.
 */
export enum RecitationQualityBitrate {
  ORIGINAL = 'original',
  KBPS_64 = '64kbps',
  KBPS_128 = '128kbps',
  KBPS_192 = '192kbps',
  KBPS_320 = '320kbps',
}

/**
 * A quality's identity: the same recitation re-rendered at a given quality, with or
 * without added sound effects. The quality name is derived from this pair, never typed.
 */
export interface RecitationQualityVariant {
  quality: RecitationQualityBitrate;
  hasFx: boolean;
}
