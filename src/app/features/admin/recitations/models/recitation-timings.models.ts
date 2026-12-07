/**
 * POST /portal/timing/upload/
 * multipart/form-data: asset_id (integer), files[] (binary, repeated)
 * Response: OpenAPI `TimingUploadOut`
 */
export interface RecitationTimingUploadOut {
  asset_id: number;
  quality_id?: number;
  created_total: number;
  updated_total: number;
  skipped_total: number;
  missing_tracks: number[];
  file_errors: string[];
  /** Uploaded but worth a look, e.g. timings running past the audio (MP3 without a length header). */
  warnings?: string[];
  synced_file_url: string | null;
  synced_filename: string;
}

/**
 * DELETE /portal/timing/?asset_id=&quality_id=
 * Response: removed ayah timings of one quality.
 */
export interface RecitationTimingDeleteOut {
  asset_id: number;
  quality_id: number;
  deleted_total: number;
  synced_file_url: string | null;
  synced_filename: string;
}

/** `upload_failed` error body `extra` — see OpenAPI `ResultDict`. */
export interface TimingUploadResultDict {
  created_total: number;
  updated_total: number;
  skipped_total: number;
  missing_tracks: number[];
  file_errors: string[];
}
