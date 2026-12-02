import { TranslateService } from '@ngx-translate/core';
import { IssueReportOut } from '../models/issues.models';

/**
 * Who sent the report: the reporter's name, else their email (staff only; the backend hides it
 * from publisher members), else "Reporter #id". A report an app sent has no reporter and is shown
 * as "Via <app>".
 */
export function reporterLabel(issue: IssueReportOut, translate: TranslateService): string {
  const reporter = issue.reporter;
  if (!reporter) {
    return issue.source_app
      ? translate.instant('ADMIN.ISSUES.REPORTED_VIA', { app: issue.source_app.name })
      : translate.instant('ADMIN.ISSUES.REPORTED_VIA_UNKNOWN_APP');
  }
  return (
    reporter.name?.trim() ||
    reporter.email ||
    translate.instant('ADMIN.ISSUES.DETAIL.REPORTER_FALLBACK', { id: reporter.id })
  );
}
