import { PORTAL_PERMISSIONS } from '../../constants/portal-permission.constants';
import type { AdminAuthService } from '../../services/admin-auth.service';
import type { IssueReportOut } from '../models/issues.models';

/** The parts of the signed-in user these rules read. */
export type IssueViewer = Pick<AdminAuthService, 'currentUser' | 'isStaff' | 'hasPermission'>;

const P = PORTAL_PERMISSIONS;

/**
 * Besides staff, a member holding one of these may change the status of reports on the asset's
 * category: whoever may edit the asset fixes it. Mirrors the backend's `TRIAGE_PERMISSIONS`.
 */
export const TRIAGE_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  recitation: [P.PORTAL_UPDATE_RECITATION],
  text: [P.PORTAL_UPDATE_TEXT_ASSET, P.PORTAL_EDIT_TEXT_ASSET_CONTENT],
  mushaf: [P.PORTAL_UPDATE_MUSHAF],
  font: [P.PORTAL_UPDATE_FONT],
};

/** Whether the signed-in user filed the report. */
export function isOwnIssue(issue: IssueReportOut, viewer: IssueViewer): boolean {
  const userId = viewer.currentUser()?.id;
  return issue.reporter != null && userId != null && String(issue.reporter.id) === String(userId);
}

/** Staff, or the reporter on their own report while it is pending (the backend's delete rule). */
export function canDeleteIssue(issue: IssueReportOut, viewer: IssueViewer): boolean {
  return viewer.isStaff() || (isOwnIssue(issue, viewer) && issue.status === 'pending');
}

/** Who may change the description and location: the same people who may delete it. */
export function canEditIssueText(issue: IssueReportOut, viewer: IssueViewer): boolean {
  return canDeleteIssue(issue, viewer);
}

/**
 * Who may change the status: staff, or a member who may edit the report's asset at the selected
 * publisher and can find the report there (the view permission, or their own report).
 */
export function canTriageIssue(issue: IssueReportOut, viewer: IssueViewer): boolean {
  if (viewer.isStaff()) return true;
  const needed = TRIAGE_PERMISSIONS[issue.asset_category ?? ''] ?? [];
  const mayFind = viewer.hasPermission(P.PORTAL_VIEW_ISSUE_REPORTS) || isOwnIssue(issue, viewer);
  return mayFind && needed.some((code) => viewer.hasPermission(code));
}

/** Whether the edit form has anything the user may change. */
export function canEditIssue(issue: IssueReportOut, viewer: IssueViewer): boolean {
  return canEditIssueText(issue, viewer) || canTriageIssue(issue, viewer);
}
