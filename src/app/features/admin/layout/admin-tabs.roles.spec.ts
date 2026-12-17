import { PORTAL_PERMISSIONS } from '../constants/portal-permission.constants';
import {
  buildAuthorizedAdminTabs,
  TAB_ISSUES,
  TAB_MEMBERS,
  TAB_ROLES,
  TAB_SHELVES,
} from './admin-sidebar.component';

describe('buildAuthorizedAdminTabs roles tab', () => {
  const tabsFor = (codes: string[]) =>
    buildAuthorizedAdminTabs({
      hasPermission: (code: string) => codes.includes(code),
    });

  it('shows the roles tab to users who can read groups', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_READ_GROUP])).toContain(TAB_ROLES);
  });

  it('hides the roles tab from everyone else', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_VIEW_PUBLISHER_MEMBERS])).not.toContain(TAB_ROLES);
  });

  it('places the roles tab right after the members tab', () => {
    const tabs = tabsFor([
      PORTAL_PERMISSIONS.PORTAL_VIEW_PUBLISHER_MEMBERS,
      PORTAL_PERMISSIONS.PORTAL_VIEW_ACCESS_REQUESTS,
      PORTAL_PERMISSIONS.PORTAL_READ_GROUP,
    ]);

    expect(tabs.indexOf(TAB_ROLES)).toBe(tabs.indexOf(TAB_MEMBERS) + 1);
  });
});

describe('buildAuthorizedAdminTabs shelves tab', () => {
  const tabsFor = (codes: string[]) =>
    buildAuthorizedAdminTabs({
      hasPermission: (code: string) => codes.includes(code),
    });

  it('shows the shelves tab to users who can manage shelves', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES])).toContain(TAB_SHELVES);
  });

  it('hides the shelves tab from everyone else', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_READ_MUSHAF])).not.toContain(TAB_SHELVES);
  });
});

describe('buildAuthorizedAdminTabs issues tab', () => {
  const tabsFor = (codes: string[]) =>
    buildAuthorizedAdminTabs({
      hasPermission: (code: string) => codes.includes(code),
    });

  it('shows the issues tab to users who can view issue reports', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS])).toContain(TAB_ISSUES);
  });

  it('hides the issues tab from everyone else', () => {
    expect(tabsFor([PORTAL_PERMISSIONS.PORTAL_READ_RECITATION])).not.toContain(TAB_ISSUES);
  });
});
