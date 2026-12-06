/** Why a version cannot be deleted: the error a delete would return. */
export type VersionDeleteBlockedReason = 'version_not_latest' | 'version_is_published';

/** Portal asset version (tafsir / translation). */
export interface AssetVersion {
  id: number;
  asset_id: number;
  /** Language code of this version (e.g. 'ar', 'fr'). */
  language?: string;
  /** True when this is the latest commit (head) for its language — what the editor builds on. */
  is_active?: boolean;
  /** True when this is the version consumers are served for its language (translations/tafsirs). */
  is_published?: boolean;
  /** Translations/tafsirs: publishing it goes back to an earlier version, which needs a reason. */
  publishing_rolls_back?: boolean;
  /** Availability in the quran-pm CLI (tafsirs, translations, mushafs, fonts). */
  package_status?: PackageVersionStatus;
  /** Why the publisher rolled back past this version (shown by the CLI). */
  withdrawal_reason?: string;
  /** Why an Itqan admin removed this version. */
  removal_reason?: string;
  /** True when every change in this version is approved, so it can be published. */
  is_approved?: boolean;
  /** Unapproved changes still listed on the review page (unreviewed or needing changes). */
  pending_review_count?: number;
  /** First committed version of its language: everything in it is listed as added. */
  is_first?: boolean;
  /** Why the version cannot be deleted (the error a delete would return), or null. Only
   *  the newest version of a language can be deleted; a published one only while it is
   *  the language's first and only version (deleting it unpublishes the language). */
  delete_blocked_reason?: VersionDeleteBlockedReason | null;
  /** Translations/tafsirs: the version number ("major.minor"), issued by the server and
   *  never editable. Other kinds: a free-text version name. */
  name: string;
  /** Translations/tafsirs: the human-readable version name, per language. */
  label_en?: string;
  label_ar?: string;
  /** Translations/tafsirs: the summary, per language. */
  summary_en?: string;
  summary_ar?: string;
  /** Other kinds: the single summary. */
  summary?: string;
  /** Commit author (version creator) display name. */
  created_by?: string | null;
  /** Per-type change tallies for this commit (null for legacy/pre-feature versions). */
  change_counts?: { added: number; modified: number; removed: number } | null;
  /** Changes in this version a reviewer left a comment on (translations/tafsirs). */
  review_comments_count?: number;
  file_url: string;
  size_bytes: number;
  created_at: string;
}

export interface AssetVersionsListResponse {
  results: AssetVersion[];
  count: number;
}

export interface AssetVersionsListParams {
  page: number;
  page_size: number;
  search?: string;
  /** Filter to a single language's versions (translations/tafsirs). */
  language?: string;
}

/** How the next tafsir/translation version number is derived from the latest one. */
export type VersionBump = 'minor' | 'major';

/** Payload for create/update multipart requests. */
export interface AssetVersionFormPayload {
  asset_id: number;
  /** Free-text version name (mushafs, fonts, programs). */
  name?: string;
  /** Translations/tafsirs: version name and summary, per language. */
  label_en?: string;
  label_ar?: string;
  summary_en?: string;
  summary_ar?: string;
  /** Translations/tafsirs, create only: starts the language's number sequence. */
  version_number?: string;
  /** Translations/tafsirs, create only: how the next number is derived. */
  bump?: VersionBump;
  /** Other kinds: the single summary. */
  summary?: string;
  file?: File | null;
  /** Language this uploaded version belongs to (translations/tafsirs). */
  language?: string | null;
  /** Translations/tafsirs, create only: approve the uploaded changes now (reviewers only). */
  pre_approved?: boolean;
  /** Mushafs/fonts, create only: publish the upload right away (needs the publish permission). */
  publish?: boolean;
  /** Translations/tafsirs with a file: field key -> file column index, overriding header matching. */
  column_mapping?: ImportColumnMapping | null;
}

/** A text column of an asset being created, as the create form sends it. */
export interface ImportColumnInput {
  key: string;
  label_en: string;
  label_ar: string;
}

/** Field key -> 0-based column index of the file's header row (null: not in the file). */
export type ImportColumnMapping = Record<string, number | null>;

export interface ImportColumnField {
  key: string;
  /** `unit`: where a row sits (surah, ayah, …); `text`: one of the asset's text columns. */
  kind: 'unit' | 'text';
  label_en: string;
  label_ar: string;
}

/** `POST text-assets/{slug}/import-columns/`: a content file's header row, read from its start. */
export interface ImportColumnsPreview {
  /** 1-based row number of the header row. */
  header_row: number;
  headers: string[];
  samples: string[][];
  fields: ImportColumnField[];
  /** Mapping every field of any one list is enough to import. */
  required: string[][];
  /** Fields matched by header name. */
  mapping: Record<string, number>;
  complete: boolean;
  /** 1-based rows between the header and the data that the import will report as
   *  errors; judged by the sent `column_mapping`, else by the matched headers. */
  attention_rows: number[];
}

export type AssetVersionParentKind = 'text' | 'mushaf' | 'font' | 'program';

/**
 * A version's availability in the package manager (quran-pm CLI).
 * - released: new installs may get it.
 * - withdrawn: the publisher rolled back past it; only projects that locked it still install it.
 * - removed: removed by an Itqan admin; never installed or served again.
 * - not_released: never published.
 */
export type PackageVersionStatus = 'released' | 'withdrawn' | 'removed' | 'not_released';
