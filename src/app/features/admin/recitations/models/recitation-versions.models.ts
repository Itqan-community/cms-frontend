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
  is_latest: boolean;
  /** Where the version is in review → publish. */
  status: RecitationVersionStatus;
  /** True for the version apps get now. */
  is_published: boolean;
  first_published_at: string | null;
  /** Surah changes recorded for review, and how many of them are approved. */
  changes_count: number;
  approved_count: number;
  /** Publishing this version would roll apps back past a newer published one (needs a reason). */
  publishing_rolls_back: boolean;
  /** Only the newest version, never published, can be deleted. */
  delete_blocked_reason: 'version_not_latest' | 'version_published' | null;
}

export type RecitationVersionStatus =
  | 'awaiting_review'
  | 'approved'
  | 'published'
  | 'previously_published';

export type RecitationChangeReviewState = 'approved' | 'commented';

/** One surah's difference between two states of a quality. */
export interface RecitationSurahChange {
  surah_number: number;
  change: 'added' | 'removed' | 'modified';
  audio_changed: boolean;
  timings_changed: boolean;
  /** Review fields: set on a version's changes, null on the draft's pending changes. */
  change_id?: number | null;
  review_state?: RecitationChangeReviewState | null;
  comment?: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

/** GET …/versions/pending/ — the draft's changes since the newest version ("Create version"). */
export interface RecitationPendingChanges {
  latest_version: string | null;
  /** The version apps get; null while nothing of the quality is published. */
  published_version: string | null;
  next_minor: string;
  next_major: string;
  changes: RecitationSurahChange[];
  /** New or remade lower-quality copies (generated qualities) the next version would publish. */
  copies_changed?: boolean;
}

export type RecitationVersionBump = 'minor' | 'major';

export interface RecitationVersionTextIn {
  label_en?: string;
  label_ar?: string;
  summary_en?: string;
  summary_ar?: string;
}

export interface RecitationVersionCreateIn extends RecitationVersionTextIn {
  bump: RecitationVersionBump;
}

/** Stop serving the quality (B40-249): apps get nothing until a version is published again. */
export interface RecitationQualityUnpublishIn {
  reason: string;
}

export interface RecitationVersionPublishIn {
  /** Required when publishing rolls back past a newer published version. */
  reason?: string;
}

export interface RecitationChangeReviewIn {
  state: RecitationChangeReviewState;
  comment: string;
}
