import { ManagedApiKey } from '../../../core/auth/models/api-keys.model';

/** Developer dashboard payloads, snake_case as `/cms-api/developers/*` returns them. */

export type AccessStatus = 'pending' | 'approved' | 'rejected';
export type ReportStatus = 'pending' | 'under_review' | 'resolved' | 'dismissed';

export interface Page<T> {
  results: T[];
  count: number;
}

export interface DeveloperAsset {
  id: number;
  name: string;
  category: string;
  publisher_name: string;
  thumbnail_url?: string | null;
}

export interface DeveloperAccessGrant {
  granted_at: string;
  expires_at: string | null;
  is_active: boolean;
  is_expired: boolean;
  effective_license: string | null;
}

export interface DeveloperAccess {
  id: number;
  status: AccessStatus;
  intended_use: 'commercial' | 'non-commercial';
  purpose: string;
  created_at: string;
  decided_at: string | null;
  rejection_reason: string | null;
  asset: DeveloperAsset;
  access: DeveloperAccessGrant | null;
  latest_version: { name: string; published_at: string | null } | null;
  updated_since_grant: boolean;
  /** The asset's name for `quran-pm add <name>`; null when the CLI can't install it. */
  install_name: string | null;
}

export interface DeveloperReport {
  id: number;
  status: ReportStatus;
  /** First 200 characters of the description. */
  description: string;
  context_label: string;
  created_at: string;
  last_activity_at: string;
  comment_count: number;
  awaiting_reply: boolean;
  asset: Omit<DeveloperAsset, 'thumbnail_url'> | null;
}

export interface DeveloperReportComment {
  id: number;
  body: string;
  created_at: string;
  is_mine: boolean;
  /** Null when mine (the UI says "You"); the publisher name or "Fanar" otherwise. */
  author_label: string | null;
}

export interface DeveloperReportDetail extends DeveloperReport {
  comments: DeveloperReportComment[];
}

export type AttentionType =
  | 'access_rejected'
  | 'report_reply'
  | 'key_expiring'
  | 'key_expired'
  | 'asset_updated';

export interface AttentionItem {
  type: AttentionType;
  created_at: string;
  asset?: { id: number; name: string } | null;
  report_id?: number | null;
  key?: { id: string | number; name: string } | null;
  rejection_reason?: string | null;
  version_name?: string | null;
  expires_at?: string | null;
}

export interface DeveloperChecklist {
  profile_completed: boolean;
  has_api_key: boolean;
  has_access: boolean;
  made_api_call: boolean;
  installed_with_cli: boolean;
}

export interface FailedRequestRow {
  endpoint: string;
  status_class: 'client_error' | 'server_error';
  count: number;
  last_seen_at: string;
}

export interface DeveloperDashboard {
  counts: {
    assets_with_access: number;
    pending_requests: number;
    open_reports: number;
    active_keys: number;
  };
  checklist: DeveloperChecklist;
  attention: AttentionItem[];
  recent_access: DeveloperAccess[];
  recent_reports: DeveloperReport[];
  keys: ManagedApiKey[];
  failed_requests: { total: number; top: FailedRequestRow[] };
}

/** Raw dashboard response; `keys` are normalized by the service. */
export interface DeveloperDashboardResponse extends Omit<DeveloperDashboard, 'keys'> {
  keys: unknown[];
}

export interface ListParams<S extends string> {
  status?: S;
  page: number;
  pageSize: number;
}
