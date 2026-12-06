import type { AssetChannelFlags, AssetChannelFormFlags } from '../../utils/asset-channels.util';
import { Licenses } from '../../../../core/enums/licenses.enum';

export type AssetSortingQuery =
  | 'id'
  | '-id'
  | 'name'
  | '-name'
  | 'publisher_id'
  | '-publisher_id'
  | 'created_at'
  | '-created_at'
  | 'updated_at'
  | '-updated_at';

export type AssetLangFilter = 'ar' | 'en';

export interface PublisherRef {
  id: number;
  name: string;
}

export interface AssetVersion {
  id: number;
  asset_id?: number;
  name: string;
  summary?: string;
  file_url: string;
  size_bytes: number;
  created_at: string;
}

/** GET /portal/mushafs/ */
export interface MushafItem extends AssetChannelFlags {
  id: number;
  slug: string;
  name: string;
  description: string;
  publisher: PublisherRef;
  license: string;
  language?: string | null;
  is_external: boolean;
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  thumbnail_url?: string | null;
  created_at: string;
}

/** GET /portal/mushafs/{mushaf_slug}/ */
export interface MushafDetails extends AssetChannelFlags {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  long_description_ar: string;
  long_description_en: string;
  thumbnail_url: string | null;
  publisher: PublisherRef;
  license: string;
  language?: string | null;
  is_external: boolean;
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  external_url: string | null;
  versions: AssetVersion[];
  created_at: string;
}

export interface MushafsList {
  results: MushafItem[];
  count: number;
}

export interface MushafFilters {
  page: number;
  page_size: number;
  search?: string;
  publisher_id?: number;
  license_code?: string;
  language?: AssetLangFilter;
  is_external?: boolean;
  is_open_access?: boolean;
  ordering?: AssetSortingQuery;
}

export interface MushafFormValue extends AssetChannelFormFlags {
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  long_description_ar: string;
  long_description_en: string;
  license: Licenses;
  language: string;
  publisher_id: number;
  is_external: boolean;
  is_open_access: boolean;
  /** Draft assets stay in the portal but are hidden from consumers. */
  status?: AssetStatus;
  external_url?: string | null;
  thumbnail?: File;
  /** Create-only: first version metadata + content file. */
  version_name_en?: string;
  version_name_ar?: string;
  /** Starting version number ("major.minor") — required with a file. */
  version_number?: string;
  version_summary_en?: string;
  version_summary_ar?: string;
  /** Create-only: package slug suggested by `POST /portal/ai/slug/`. */
  slug?: string;
  file?: File;
}

/** `Asset.status`: a draft is hidden from the gallery, APIs and the quran-pm CLI. */
export type AssetStatus = 'draft' | 'ready';
