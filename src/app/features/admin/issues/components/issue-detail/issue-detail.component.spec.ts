import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
import { IssueReportOut } from '../../models/issues.models';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { IssuesService } from '../../services/issues.service';
import { IssueCommentsComponent } from '../issue-comments/issue-comments.component';
import { IssueDetailComponent } from './issue-detail.component';

describe('IssueDetailComponent', () => {
  const issue = {
    id: 42,
    asset_id: 7,
    asset_name: 'Warsh & Hafs',
    asset_category: 'recitation',
    reporter: { id: 1, name: 'Amina', email: null },
    status: 'pending',
    description: 'The ayah audio is cut short.',
    context: null,
    context_label: '',
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as IssueReportOut;
  let current: IssueReportOut | null;
  let permissions: string[];
  let staff: boolean;
  const currentUser = signal<{ id: string } | null>({ id: '99' });

  beforeEach(() => {
    current = issue;
    permissions = [PORTAL_PERMISSIONS.PORTAL_REPLY_ISSUE_REPORTS];
    staff = false;
    currentUser.set({ id: '99' });
    TestBed.configureTestingModule({
      imports: [IssueDetailComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { id: '42' } } } },
        {
          provide: IssuesService,
          useValue: {
            get: () => (current ? of(current) : throwError(() => new Error('not found'))),
            listComments: () => of([]),
            delete: () => of(void 0),
          },
        },
        {
          provide: AdminAuthService,
          useValue: {
            currentUser,
            hasPermission: (code: string) => permissions.includes(code),
            isStaff: () => staff,
          },
        },
      ],
    });
    TestBed.overrideProvider(NzModalService, { useValue: {} });
  });

  it('shows the comment thread for the issue in place of a mailto link', () => {
    // Arrange
    const fixture = TestBed.createComponent(IssueDetailComponent);

    // Act
    fixture.detectChanges();

    // Assert
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('app-issue-comments')).not.toBeNull();
    expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(el.querySelector('.issue-detail__reporter')?.textContent).toContain('Amina');
  });

  it('names the app that sent a report and shows staff the address its user left', () => {
    // Arrange
    current = {
      ...issue,
      reporter: null,
      source_app: { name: 'Quran Player', slug: 'quran-player' },
      contact_email: 'listener@example.com',
      can_reply_by_email: true,
    };
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { ADMIN: { ISSUES: { REPORTED_VIA: 'Via {{app}}' } } });
    translate.use('en');
    const fixture = TestBed.createComponent(IssueDetailComponent);

    // Act
    fixture.detectChanges();

    // Assert
    const reporter = (fixture.nativeElement as HTMLElement).querySelector(
      '.issue-detail__reporter'
    );
    expect(reporter?.textContent).toContain('Via Quran Player');
    expect(reporter?.querySelector('.issue-detail__contact')?.textContent).toContain(
      'listener@example.com'
    );
  });

  it('shows no address to publisher members, for whom the backend hides it', () => {
    // Arrange
    current = {
      ...issue,
      reporter: null,
      source_app: { name: 'Quran Player', slug: 'quran-player' },
      contact_email: null,
    };
    const fixture = TestBed.createComponent(IssueDetailComponent);

    // Act
    fixture.detectChanges();

    // Assert
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.issue-detail__contact')
    ).toBeNull();
  });

  it('tells the comment box who a reply reaches', () => {
    // Arrange
    const fixture = TestBed.createComponent(IssueDetailComponent);
    const component = fixture.componentInstance;
    const app = { name: 'Quran Player', slug: 'quran-player' };

    // Act
    const reaches = [
      component.replyReach(issue),
      component.replyReach({ ...issue, reporter: null, source_app: app, can_reply_by_email: true }),
      component.replyReach({
        ...issue,
        reporter: null,
        source_app: app,
        can_reply_by_email: false,
      }),
    ];

    // Assert
    expect(reaches).toEqual(['reporter', 'app_user', 'none']);
  });

  describe('reply box', () => {
    function canComment(): boolean {
      const fixture = TestBed.createComponent(IssueDetailComponent);
      fixture.detectChanges();
      const comments = fixture.debugElement.query(By.directive(IssueCommentsComponent));
      return (comments.componentInstance as IssueCommentsComponent).canComment();
    }

    it('lets a member who may reply answer any report', () => {
      // Arrange
      permissions = [
        PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS,
        PORTAL_PERMISSIONS.PORTAL_REPLY_ISSUE_REPORTS,
      ];

      // Act & Assert
      expect(canComment()).toBeTrue();
    });

    it('hides it from a member who may only view', () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];

      // Act & Assert
      expect(canComment()).toBeFalse();
    });

    it('keeps it for the reporter on their own report without the reply right', () => {
      // Arrange
      permissions = [];
      currentUser.set({ id: '1' });

      // Act & Assert
      expect(canComment()).toBeTrue();
    });

    it('hides it on an app report from a member without the reply right', () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];
      current = { ...issue, reporter: null, source_app: { name: 'App', slug: 'app' } };

      // Act & Assert
      expect(canComment()).toBeFalse();
    });

    it('keeps it for staff, whom the backend lets reply anywhere', () => {
      // Arrange
      permissions = [];
      staff = true;

      // Act & Assert
      expect(canComment()).toBeTrue();
    });
  });

  describe('links to the issues list', () => {
    function listLinks(): number {
      const fixture = TestBed.createComponent(IssueDetailComponent);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelectorAll('a[href="/admin/issues"]')
        .length;
    }

    it('shows the breadcrumb and back link to a member who may view reports', () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];

      // Act & Assert
      expect(listLinks()).toBe(2);
    });

    it('hides them from a reporter on their own report without the view right', () => {
      // Arrange
      permissions = [];
      currentUser.set({ id: '1' });

      // Act & Assert
      expect(listLinks()).toBe(0);
    });

    it('hides them from staff without the view right, as the list guard turns staff away too', () => {
      // Arrange
      permissions = [];
      staff = true;

      // Act & Assert
      expect(listLinks()).toBe(0);
    });

    it('leaves a deleted report for home when staff lack the view right', () => {
      // Arrange
      permissions = [];
      staff = true;
      TestBed.overrideProvider(NzModalService, {
        useValue: { confirm: (options: { nzOnOk: () => void }) => options.nzOnOk() },
      });
      TestBed.overrideProvider(NzMessageService, { useValue: { success: () => void 0 } });
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const fixture = TestBed.createComponent(IssueDetailComponent);
      fixture.detectChanges();

      // Act
      fixture.componentInstance.onDelete();

      // Assert
      expect(navigate).toHaveBeenCalledOnceWith(['/admin']);
    });

    it('hides them on the not-found page without the view right', () => {
      // Arrange
      permissions = [];
      current = null;

      // Act & Assert
      expect(listLinks()).toBe(0);
    });

    it('leaves a deleted report for the issues list, or home without the view right', () => {
      // Arrange
      TestBed.overrideProvider(NzModalService, {
        useValue: { confirm: (options: { nzOnOk: () => void }) => options.nzOnOk() },
      });
      TestBed.overrideProvider(NzMessageService, { useValue: { success: () => void 0 } });
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const deleteAs = (granted: string[]) => {
        permissions = granted;
        const fixture = TestBed.createComponent(IssueDetailComponent);
        fixture.detectChanges();
        fixture.componentInstance.onDelete();
      };

      // Act
      deleteAs([PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS]);
      deleteAs([]);

      // Assert
      expect(navigate.calls.allArgs()).toEqual([[['/admin/issues']], [['/admin']]]);
    });
  });

  describe('edit and delete', () => {
    function actions(): { edit: boolean; delete: boolean } {
      const fixture = TestBed.createComponent(IssueDetailComponent);
      fixture.detectChanges();
      const component = fixture.componentInstance;
      return { edit: component.canUpdateIssue(), delete: component.canDeleteIssue() };
    }

    it("offers neither on someone else's report to a member who may only view", () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];

      // Act & Assert
      expect(actions()).toEqual({ edit: false, delete: false });
    });

    it('offers both to the reporter on their own pending report', () => {
      // Arrange
      permissions = [];
      currentUser.set({ id: '1' });

      // Act & Assert
      expect(actions()).toEqual({ edit: true, delete: true });
    });

    it('offers neither to the reporter once their report left pending', () => {
      // Arrange
      permissions = [];
      currentUser.set({ id: '1' });
      current = { ...issue, status: 'under_review' };

      // Act & Assert
      expect(actions()).toEqual({ edit: false, delete: false });
    });

    it('offers edit only to a triager who may edit the asset and view reports', () => {
      // Arrange
      permissions = [
        PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS,
        PORTAL_PERMISSIONS.PORTAL_UPDATE_RECITATION,
      ];
      current = { ...issue, status: 'resolved' };

      // Act & Assert
      expect(actions()).toEqual({ edit: true, delete: false });
    });

    it("offers neither when the edit permission is for another category's assets", () => {
      // Arrange
      permissions = [
        PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS,
        PORTAL_PERMISSIONS.PORTAL_UPDATE_MUSHAF,
      ];

      // Act & Assert
      expect(actions()).toEqual({ edit: false, delete: false });
    });

    it('offers both to staff', () => {
      // Arrange
      permissions = [];
      staff = true;
      current = { ...issue, status: 'resolved' };

      // Act & Assert
      expect(actions()).toEqual({ edit: true, delete: true });
    });

    it('shows the buttons only when allowed', () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];
      const fixture = TestBed.createComponent(IssueDetailComponent);

      const buttons = () =>
        Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).map((b) =>
          b.textContent?.trim()
        );

      // Act
      fixture.detectChanges();
      const asViewer = buttons();
      currentUser.set({ id: '1' });
      fixture.detectChanges();
      const asReporter = buttons();

      // Assert
      expect(asViewer).not.toContain('ADMIN.COMMON.EDIT');
      expect(asViewer).not.toContain('ADMIN.COMMON.DELETE');
      expect(asReporter).toContain('ADMIN.COMMON.EDIT');
      expect(asReporter).toContain('ADMIN.COMMON.DELETE');
    });
  });
});
