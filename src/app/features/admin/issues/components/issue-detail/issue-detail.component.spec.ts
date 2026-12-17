import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of } from 'rxjs';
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
    reporter: { id: 1, name: 'Amina', email: null },
    status: 'pending',
    description: 'The ayah audio is cut short.',
    context: null,
    context_label: '',
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as IssueReportOut;
  let current: IssueReportOut;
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
          useValue: { get: () => of(current), listComments: () => of([]) },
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
});
