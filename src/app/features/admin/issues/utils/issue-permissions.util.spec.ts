import { PORTAL_PERMISSIONS } from '../../constants/portal-permission.constants';
import type { IssueReportOut } from '../models/issues.models';
import {
  canDeleteIssue,
  canEditIssue,
  canEditIssueText,
  canTriageIssue,
  type IssueViewer,
} from './issue-permissions.util';

const P = PORTAL_PERMISSIONS;

function report(partial: Partial<IssueReportOut> = {}): IssueReportOut {
  return {
    id: 1,
    reporter: { id: 1, name: 'Amina', email: null },
    asset_id: 7,
    asset_name: 'Asset',
    asset_category: 'recitation',
    status: 'pending',
    ...partial,
  } as IssueReportOut;
}

function viewer(permissions: string[], options: { id?: string; staff?: boolean } = {}) {
  return {
    currentUser: () => ({ id: options.id ?? '99' }),
    isStaff: () => options.staff ?? false,
    hasPermission: (code: string) => permissions.includes(code),
  } as unknown as IssueViewer;
}

describe('issue permissions', () => {
  describe('canDeleteIssue', () => {
    it('lets staff delete any report', () => {
      expect(
        canDeleteIssue(report({ status: 'resolved' }), viewer([], { staff: true }))
      ).toBeTrue();
    });

    it('lets the reporter delete their own pending report only', () => {
      const own = viewer([], { id: '1' });

      expect(canDeleteIssue(report(), own)).toBeTrue();
      expect(canDeleteIssue(report({ status: 'under_review' }), own)).toBeFalse();
    });

    it("refuses someone else's report whatever the member's permissions", () => {
      const everything = viewer(Object.values(P));

      expect(canDeleteIssue(report(), everything)).toBeFalse();
      expect(canDeleteIssue(report({ reporter: null }), everything)).toBeFalse();
    });
  });

  describe('canEditIssueText', () => {
    it('lets staff and the reporter on their own pending report change text and location', () => {
      expect(canEditIssueText(report({ status: 'resolved' }), viewer([], { staff: true }))).toBe(
        true
      );
      expect(canEditIssueText(report(), viewer([], { id: '1' }))).toBeTrue();
      expect(canEditIssueText(report({ status: 'dismissed' }), viewer([], { id: '1' }))).toBe(
        false
      );
      expect(
        canEditIssueText(
          report(),
          viewer([P.PORTAL_VIEW_ISSUE_REPORTS, P.PORTAL_UPDATE_RECITATION])
        )
      ).toBeFalse();
    });
  });

  describe('canTriageIssue', () => {
    it("needs the asset category's edit permission and the view permission", () => {
      const triager = viewer([P.PORTAL_VIEW_ISSUE_REPORTS, P.PORTAL_UPDATE_RECITATION]);

      expect(canTriageIssue(report({ status: 'resolved' }), triager)).toBeTrue();
      expect(canTriageIssue(report(), viewer([P.PORTAL_UPDATE_RECITATION]))).toBeFalse();
      expect(canTriageIssue(report(), viewer([P.PORTAL_VIEW_ISSUE_REPORTS]))).toBeFalse();
    });

    it('follows the asset category', () => {
      const view = P.PORTAL_VIEW_ISSUE_REPORTS;
      const cases: [string, string, boolean][] = [
        ['text', P.PORTAL_UPDATE_TEXT_ASSET, true],
        ['text', P.PORTAL_EDIT_TEXT_ASSET_CONTENT, true],
        ['text', P.PORTAL_UPDATE_RECITATION, false],
        ['mushaf', P.PORTAL_UPDATE_MUSHAF, true],
        ['font', P.PORTAL_UPDATE_FONT, true],
        ['program', P.PORTAL_UPDATE_RECITATION, false],
      ];

      for (const [category, permission, expected] of cases) {
        expect(canTriageIssue(report({ asset_category: category }), viewer([view, permission])))
          .withContext(`${category} with ${permission}`)
          .toBe(expected);
      }
    });

    it('lets a reporter who may edit the asset triage their own report without the view right', () => {
      expect(
        canTriageIssue(
          report({ status: 'resolved' }),
          viewer([P.PORTAL_UPDATE_RECITATION], { id: '1' })
        )
      ).toBeTrue();
    });

    it('lets staff triage any report', () => {
      expect(canTriageIssue(report({ asset_category: null }), viewer([], { staff: true }))).toBe(
        true
      );
    });
  });

  describe('canEditIssue', () => {
    it('opens the form to whoever may change the text or the status', () => {
      expect(canEditIssue(report(), viewer([], { id: '1' }))).toBeTrue();
      expect(
        canEditIssue(
          report({ status: 'resolved' }),
          viewer([P.PORTAL_VIEW_ISSUE_REPORTS, P.PORTAL_UPDATE_RECITATION])
        )
      ).toBeTrue();
      expect(canEditIssue(report(), viewer([P.PORTAL_VIEW_ISSUE_REPORTS]))).toBeFalse();
      expect(canEditIssue(report({ status: 'resolved' }), viewer([], { id: '1' }))).toBeFalse();
    });
  });
});
