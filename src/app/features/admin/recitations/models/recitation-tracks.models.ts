/**
 * Portal recitation tracks upload/delete API contracts.
 * @see .temp/CMS Portal - Bulk Upload Recitations - Implementation Plan.md
 */

import type { TimingCoverage } from './recitations.models';

export type RecitationTrackValidateFileStatus = 'valid' | 'skip' | 'invalid';

export type RecitationTrackValidateUploadStatus = 'valid' | 'invalid';

/** POST /portal/recitation-tracks/validate-upload/ */
export interface RecitationTrackValidateUploadIn {
  asset_id: number;
  filenames: string[];
  quality_id?: number | null;
}

export interface RecitationTrackValidateFileOut {
  filename: string;
  status: RecitationTrackValidateFileStatus;
}

export interface RecitationTrackValidateUploadOut {
  asset_id: number;
  quality_id?: number;
  status: RecitationTrackValidateUploadStatus;
  message: string;
  files: RecitationTrackValidateFileOut[];
}

/** DELETE /portal/recitation-tracks/ */
export interface RecitationTrackDeleteTracksIn {
  asset_id: number;
  track_ids: number[];
}

/** POST /portal/recitation-tracks/uploads/start/ */
export interface RecitationTrackUploadStartIn {
  asset_id: number;
  filename: string;
  duration_ms?: number | null;
  size_bytes?: number | null;
  quality_id?: number | null;
}

export interface RecitationTrackUploadStartOut {
  key: string;
  upload_id: string;
  content_type: string;
  surah_number: number;
  quality_id?: number;
}

/** POST /portal/recitation-tracks/uploads/sign-part/ */
export interface RecitationTrackUploadSignPartIn {
  key: string;
  upload_id: string;
  part_number: number;
}

export interface RecitationTrackUploadSignPartOut {
  url: string;
}

/** Multipart finish parts — ETags as returned by R2 */
export interface RecitationTrackUploadFinishPart {
  ETag: string;
  PartNumber: number;
}

/** POST /portal/recitation-tracks/uploads/finish/ */
export interface RecitationTrackUploadFinishIn {
  asset_id: number;
  filename: string;
  key: string;
  upload_id: string;
  parts: RecitationTrackUploadFinishPart[];
  duration_ms?: number | null;
  size_bytes?: number | null;
  quality_id?: number | null;
}

export interface RecitationTrackUploadFinishOut {
  track_id: number;
  asset_id: number;
  quality_id?: number;
  surah_number: number;
  size_bytes: number;
  finished_at: string;
  key: string;
}

/** POST /portal/recitation-tracks/uploads/abort/ */
export interface RecitationTrackUploadAbortIn {
  key: string;
  upload_id: string;
}

export interface RecitationTrackUploadAbortOut {
  key: string;
  upload_id: string;
  aborted: boolean;
}

// --- UI / orchestration ---

export type RecitationTrackRowPhase =
  | 'idle'
  | 'pending_validation'
  | 'skipped_validation'
  | 'invalid_validation'
  | 'ready'
  | 'queued'
  | 'uploading'
  | 'success'
  | 'failed'
  | 'cancelled';

export interface RecitationTrackUploadRowState {
  file: File;
  filename: string;
  validateStatus?: RecitationTrackValidateFileStatus;
  phase: RecitationTrackRowPhase;
  /** 0–1 overall progress for this file */
  progress: number;
  uploadedBytes: number;
  totalBytes: number;
  errorMessage?: string;
  surahNumber?: number;
  trackId?: number;
}

/**
 * GET /portal/recitations/{recitation_slug}/recitation-tracks/ — single row (OpenAPI RecitationTrackOut).
 */
export interface RecitationTrackOut extends TimingCoverage {
  id: number;
  surah_number: number;
  audio_url: string | null;
  duration_ms: number;
  size_bytes: number;
  filename: string | null;
  /** Direct URL to this track's ayah timing JSON. Null until timings are uploaded for it. */
  available_ayah_timings_url?: string | null;
  /** Server-computed waveform (signed 8-bit min/max pairs). Null until the backend has computed it. */
  waveform_peaks_url?: string | null;
  /** Min/max pairs per second in `waveform_peaks_url`. */
  waveform_peaks_per_second?: number;
  /** Ayah timings approved in the timing review editor. */
  reviewed_ayahs_count?: number;
}

/** Paginated list response for recitation-scoped tracks. */
export interface PagedRecitationTrackOut {
  results: RecitationTrackOut[];
  count: number;
}

/** Normalized row for the admin tracks table + audio preview. */
export interface RecitationSurahTrackListItem extends TimingCoverage {
  id: number;
  asset_id: number;
  surah_number: number;
  filename: string | null;
  duration_ms: number | null;
  size_bytes: number | null;
  audio_url: string;
  /** Where the timestamp editor reads this track's boundaries from. Null when none exist yet. */
  available_ayah_timings_url: string | null;
  /** Server-computed waveform the timestamp editor draws. Null until the backend has computed it. */
  waveform_peaks_url?: string | null;
  /** Min/max pairs per second in `waveform_peaks_url`. */
  waveform_peaks_per_second?: number | null;
  /** Ayah timings approved in the timing review editor. */
  reviewed_ayahs_count?: number;
}
