/** Matches portal API `StatusChoice`. */
export type IssueReportStatus = 'pending' | 'under_review' | 'resolved' | 'dismissed';

export interface IssueReportReporter {
  id: number;
  name: string;
  /** Staff only; null for publisher members, who reach the reporter through comments. */
  email: string | null;
}

/**
 * Where in the asset the issue is; which keys apply depends on the asset category
 * (see {@link issueContextKind}). Null on description-only and older reports.
 */
export interface IssueReportContext {
  surah?: number;
  ayah?: number;
  /** The word's position in the ayah (word-based text assets). */
  word?: number;
  page?: number;
  glyph?: string;
}

/** An asset a report can be filed against (the selected publisher's). */
export interface IssueReportAsset {
  id: number;
  name: string;
  category: string;
  /** The row template of a text asset; it narrows the location fields. */
  template?: string | null;
  mushaf_layout: { page_count: number } | null;
}

export interface PagedIssueReportAssets {
  results: IssueReportAsset[];
  count: number;
}

/** The app that sent a report through the public API on behalf of one of its users. */
export interface IssueReportSourceApp {
  name: string;
  slug: string;
}

export interface IssueReportOut {
  id: number;
  /** Null for a report an app sent; see {@link source_app}. */
  reporter: IssueReportReporter | null;
  /** The app that sent the report; null for reports made on Fanar. */
  source_app?: IssueReportSourceApp | null;
  /** Staff only: the address an app's user left for replies ('' when none); null for members. */
  contact_email?: string | null;
  /** Whether a comment reaches the reporter by email (their account, or an app user's address). */
  can_reply_by_email?: boolean;
  asset_id: number;
  asset_name: string;
  asset_category: string | null;
  asset_template?: string | null;
  description: string;
  context: IssueReportContext | null;
  /** The backend's wording of `context` in the request language; empty when none. */
  context_label: string;
  status: IssueReportStatus;
  created_at: string;
  updated_at: string;
}

export interface IssueReportCommentAuthor {
  id: number;
  name: string;
  /** True on the reporter's own comments. */
  is_reporter: boolean;
}

/** A message on a report's thread; the backend emails other members' comments to the reporter. */
export interface IssueReportComment {
  id: number;
  /** Null when the author's account was deleted. */
  author: IssueReportCommentAuthor | null;
  body: string;
  created_at: string;
}

export interface IssueReportCommentIn {
  body: string;
}

export interface PagedIssueReportOut {
  results: IssueReportOut[];
  count: number;
}

export interface IssueReportCreateIn {
  asset_id: number;
  description: string;
  context?: IssueReportContext | null;
}

export interface IssueReportUpdateIn {
  description?: string | null;
  status?: IssueReportStatus | null;
  /** Omit to keep the report's context; null clears it. */
  context?: IssueReportContext | null;
}

/** Filters persisted in URL query (see {@link IssuesListComponent}). */
/** `fanar`: made on Fanar by a signed-in user; `app`: sent by an app through the public API. */
export type IssueReportSource = 'fanar' | 'app';

export interface IssueReportUrlFilters {
  status?: string;
  reporter_id?: string | number;
  source?: string;
}

export interface IssueReportListFilters {
  page: number;
  page_size: number;
  ordering?: string | null;
  status?: IssueReportStatus[];
  reporter_id?: number | null;
  source?: IssueReportSource | null;
}
