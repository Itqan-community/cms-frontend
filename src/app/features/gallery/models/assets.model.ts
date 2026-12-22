import { Categories } from '../../../core/enums/categories.enum';
import { Licenses } from '../../../core/enums/licenses.enum';
import type { AssetTemplate } from '../../admin/models/asset-content.models';
import type { TimingLevel } from '../../../shared/components/timing-level-badge/timing-level-badge.component';
import type { AssetShelf } from '../../../shared/components/community-badge/community-badge.component';

export type AssetAccessStatus = 'not_requested' | 'pending' | 'approved' | 'rejected';

export interface ApiAssets {
  results: Asset[];
  count: number;
}

/** What kind of text a text asset holds; `name` follows the request language. */
export interface AssetTagRef {
  slug: string;
  name: string;
}

export interface Asset {
  id: number;
  category: Categories;
  /** Text assets only: tafsir, translation, … */
  tags: AssetTagRef[];
  name: string;
  description: string;
  publisher: {
    id: number;
    name: string;
  };
  license: Licenses;
  is_open_access?: boolean;
  template: AssetTemplate | null;
  mushaf_layout: { id: number; name: string; page_count: number } | null;
  /** True when a recitation has per-ayah timings in a visible quality. */
  has_ayah_timings: boolean;
  /** Finest timing of a recitation (visible qualities); null without timings. */
  timing_level?: TimingLevel | null;
  /** Every timing level of a recitation, coarsest first (visible qualities); empty without timings. */
  timing_levels?: TimingLevel[];
  /** Recitations only. */
  reciter?: { id: number; name: string } | null;
  /** Set for a community package (on a publisher's shelf, not reviewed by Itqan). */
  shelf?: AssetShelf | null;
}

export interface AssetDetails {
  id: number;
  category: string;
  /** Text assets only: tafsir, translation, … */
  tags: AssetTagRef[];
  name: string;
  description: string;
  long_description: string;
  thumbnail_url: string;
  publisher: {
    id: number;
    name: string;
    description: string;
  };
  resource: {
    id: number;
  };
  license: string;
  is_open_access?: boolean;
  access_status?: AssetAccessStatus | null;
  snapshots: AssetSnapshot[];
  /** Language codes with at least one published version (multi-language assets). */
  available_languages?: string[];
  template: AssetTemplate | null;
  mushaf_layout: { id: number; name: string; page_count: number } | null;
  /** How the quran-pm CLI installs the asset; null when it can't. */
  package?: AssetPackage | null;
  /** Finest timing of a recitation (visible qualities); null without timings. */
  timing_level?: TimingLevel | null;
  /** Every timing level of a recitation, coarsest first (visible qualities); empty without timings. */
  timing_levels?: TimingLevel[];
  /** Set for a community package (on a publisher's shelf, not reviewed by Itqan). */
  shelf?: AssetShelf | null;
}

export interface AssetPackage {
  slug: string;
  /** Installable languages, source first. */
  languages: { language: string; is_source: boolean }[];
}

interface AssetSnapshot {
  image_url: string;
  title: string;
  description: string;
}

/** What a translation / tafsir download looks like: its CSV layout and a few rows. */
export interface AssetFileStructure {
  format: 'csv';
  /** What one row is: surah, ayah, word or page. */
  template: AssetTemplate;
  /** The CSV header: unit columns, then one per text column. */
  header: string[];
  /** The text columns, with their display labels. */
  columns: { key: string; label_en: string; label_ar: string }[];
  /** Up to three sample rows, as in the file. */
  rows: string[][];
}

/** A recitation's first tracks, to play on its gallery page. */
export interface RecitationPreview {
  tracks: {
    /** The recording, sent back to ask for its timings (absent from older backends). */
    track_id?: number;
    surah_number: number;
    surah_name: string;
    surah_name_en: string;
    audio_url: string;
    duration_ms: number;
    /** Timing levels this surah has, coarsest first; empty without timings. */
    timing_levels: TimingLevel[];
  }[];
}

/** One timed unit of a preview surah. Word entries carry `ayah_key` + `position` (the word's
 *  place in the ayah's text) and `repetition_type` when recited again; sentence entries carry
 *  their ayah range. All are in play order. */
export interface TimingEntry {
  start_ms: number;
  end_ms: number;
  ayah_key?: string;
  order?: number;
  /** Word: first written word covered (1-based in the ayah); null when it could not be placed. */
  position?: number | null;
  /** Word: last written word covered. Sentence: its last word, in `end_ayah_key`. */
  end_position?: number | null;
  /** Fanar's Quran text of what the entry covers. */
  text?: string;
  repetition_type?: string | null;
  index?: number;
  start_ayah_key?: string;
  /** Sentence: its first word, in `start_ayah_key`. */
  start_position?: number | null;
  end_ayah_key?: string;
}

/** A preview surah's timings at one level, with its ayahs' text. */
export interface RecitationPreviewTimings {
  surah_number: number;
  level: TimingLevel;
  levels: TimingLevel[];
  entries: TimingEntry[];
  ayahs: { ayah_key: string; text: string }[];
}

/** A font's file and Al-Fatiha's ayahs, to render in it on its gallery page. */
export interface FontPreview {
  font_url: string;
  file_name: string;
  /** The CSS @font-face format of `font_url`. */
  format: 'woff2' | 'woff' | 'truetype' | 'opentype';
  sample: { ayah: number; text: string }[];
}
