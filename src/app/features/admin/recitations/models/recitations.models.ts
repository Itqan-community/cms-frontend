import type { AssetChannelFlags, AssetChannelFormFlags } from '../../utils/asset-channels.util';
import { PublisherRef } from '../../text-assets/models/text-assets.models';
import type { RecitationDetailQualityRef } from './recitation-qualities.models';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';

export enum MaddLevel {
  TWASSUT = 'twassut',
  QASR = 'qasr',
}

export enum MeemBehavior {
  SILAH = 'silah',
  SKOUN = 'skoun',
}

export interface MinimalReciter {
  id: number;
  slug: string;
  name: string;
}

export interface MinimalQiraah {
  id: number;
  name: string;
  bio: string;
}

export interface MinimalRiwayah {
  id: number;
  name: string;
  bio: string;
  qiraah_id?: number;
}

/** Ayah-timing coverage: ayahs of the uploaded surahs vs those with a timing. */
export type TimingStatus = 'none' | 'partial' | 'full';

export interface TimingCoverage {
  timing_status: TimingStatus;
  timed_ayahs_count: number;
  ayahs_count: number;
}

/** GET /portal/recitations/ row (timing coverage summed over every quality) */
export interface RecitationListItem extends AssetChannelFlags, TimingCoverage {
  id: number;
  slug?: string;
  name: string;
  description: string;
  publisher: PublisherRef;
  license: string;
  created_at: string;
  reciter: MinimalReciter;
  qiraah: MinimalQiraah;
  riwayah: MinimalRiwayah | null;
  madd_level: MaddLevel | null;
  meem_behaviour: MeemBehavior | null;
  year: number | null;
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  /** Whether any quality has a published version (B40): false means apps get nothing yet. */
  is_published?: boolean;
  /** Finest timing across every quality; null without timings. */
  timing_level?: TimingLevel | null;
}

export interface RecitationDetails extends AssetChannelFlags {
  id: number;
  slug?: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  publisher: PublisherRef & { description?: string };
  reciter: MinimalReciter;
  qiraah: MinimalQiraah;
  riwayah: MinimalRiwayah | null;
  madd_level: MaddLevel | null;
  meem_behaviour: MeemBehavior | null;
  year: number | null;
  license: string;
  ayah_timings_url?: string | null;
  /** Default-quality export only; per-quality URLs are not on this field. */
  qualities?: RecitationDetailQualityRef[];
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  /** Finest timing across every quality; null without timings. */
  timing_level?: TimingLevel | null;
  /** Upload default: make lower-bitrate copies of each uploaded track on the server. */
  generate_lower_qualities?: boolean;
  /** Upload default: bitrates (kbps) for those copies. */
  generated_bitrates_kbps?: number[];
  created_at: string;
  updated_at: string;
}

/** PATCH /portal/recitations/{slug}/ — the upload defaults for generated qualities. */
export interface RecitationGenerationDefaultsIn {
  generate_lower_qualities: boolean;
  generated_bitrates_kbps: number[];
}

export interface RecitationFormValue extends AssetChannelFormFlags {
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  publisher_id: number;
  reciter_id: number;
  qiraah_id: number;
  riwayah_id: number | null;
  madd_level: MaddLevel | null;
  meem_behaviour: MeemBehavior | null;
  year: number | null;
  license: string;
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  /** Create-only: package slug suggested by `POST /portal/ai/slug/`. */
  slug?: string;
}

export interface RecitationsListResponse {
  results: RecitationListItem[];
  count: number;
}

export type RecitationSorting =
  | 'name'
  | '-name'
  | 'reciter_name'
  | '-reciter_name'
  | 'qiraah_name'
  | '-qiraah_name'
  | 'riwayah_name'
  | '-riwayah_name'
  | 'madd_level'
  | '-madd_level'
  | 'meem_behaviour'
  | '-meem_behaviour'
  | 'year'
  | '-year'
  | 'license'
  | '-license'
  | 'created_at'
  | '-created_at'
  | 'updated_at'
  | '-updated_at';

export interface RecitationListFilters {
  page: number;
  page_size: number;
  search?: string;
  publisher_id?: number;
  reciter_id?: number;
  qiraah_id?: number;
  riwayah_id?: number;
  madd_level?: MaddLevel;
  meem_behaviour?: MeemBehavior;
  year?: number;
  license_code?: string;
  is_open_access?: boolean;
  ordering?: RecitationSorting;
}

export interface NamedId {
  id: number;
  name: string;
}

/** `Asset.status`: a draft is hidden from the gallery, APIs and the quran-pm CLI. */
export type AssetStatus = 'draft' | 'ready';
