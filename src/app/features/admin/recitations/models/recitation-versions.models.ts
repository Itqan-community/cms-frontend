/** GET /portal/recitations/{slug}/qualities/{quality}/versions/ — RecitationVersionOut. */
export interface RecitationVersion {
  id: number;
  /** Version number ("major.minor"), issued by the server and never editable. */
  name: string;
  label_en: string;
  label_ar: string;
  summary_en: string;
  summary_ar: string;
  created_by: string | null;
  created_at: string;
  /** Surahs in this version. */
  tracks_count: number;
  /** Surahs whose audio is still being copied to the version's own files (0 once done). */
  unfrozen_count: number;
  is_latest: boolean;
  /** Only the newest version of a quality can be deleted. */
  delete_blocked_reason: 'version_not_latest' | null;
}

/** One surah's difference between two states of a quality. */
export interface RecitationSurahChange {
  surah_number: number;
  change: 'added' | 'removed' | 'modified';
  audio_changed: boolean;
  timings_changed: boolean;
}

/** GET …/versions/pending/ — what "Publish version" would freeze. */
export interface RecitationPendingChanges {
  latest_version: string | null;
  next_minor: string;
  next_major: string;
  changes: RecitationSurahChange[];
}

export type RecitationVersionBump = 'minor' | 'major';

export interface RecitationVersionTextIn {
  label_en?: string;
  label_ar?: string;
  summary_en?: string;
  summary_ar?: string;
}

export interface RecitationVersionPublishIn extends RecitationVersionTextIn {
  bump: RecitationVersionBump;
}
