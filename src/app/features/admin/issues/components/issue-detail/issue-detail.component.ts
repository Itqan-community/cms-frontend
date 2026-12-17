import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { IssueReportOut, IssueReportStatus } from '../../models/issues.models';
import { IssuesService } from '../../services/issues.service';
import {
  IssueCommentsComponent,
  IssueReplyReach,
} from '../issue-comments/issue-comments.component';
import { formatIssueContext } from '../../utils/issue-context.util';
import { reporterLabel } from '../../utils/issue-reporter.util';
import { canDeleteIssue, canEditIssue, isOwnIssue } from '../../utils/issue-permissions.util';

@Component({
  selector: 'app-issue-detail',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    NgIcon,
    NzModalModule,
    NzButtonModule,
    NzSkeletonModule,
    NzTagModule,
    TranslateModule,
    IssueCommentsComponent,
  ],
  templateUrl: './issue-detail.component.html',
  styleUrl: './issue-detail.component.less',
})
export class IssueDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly issuesService = inject(IssuesService);
  private readonly modal = inject(NzModalService);
  private readonly message = inject(NzMessageService);
  private readonly translate = inject(TranslateService);
  private readonly adminAuth = inject(AdminAuthService);

  readonly issue = signal<IssueReportOut | null>(null);
  readonly loading = signal(true);

  /**
   * Edit shows when the form has something the user may change, as the backend allows: the text
   * and location (staff, or the reporter while pending) or the status (staff, or a member who may
   * edit the asset and view reports).
   */
  readonly canUpdateIssue = computed(() => {
    const issue = this.issue();
    return issue != null && canEditIssue(issue, this.adminAuth);
  });

  /** Delete shows to staff, and to the reporter on their own report while it is pending. */
  readonly canDeleteIssue = computed(() => {
    const issue = this.issue();
    return issue != null && canDeleteIssue(issue, this.adminAuth);
  });

  /**
   * Whether the issues list is open to the viewer: PORTAL_VIEW_ISSUE_REPORTS, exactly as the list
   * route guard checks it (staff get no bypass there either). A reporter
   * without it reaches only their own reports, so the page offers no way back to the list.
   */
  readonly canViewList = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS)
  );

  /**
   * Whether the comment box shows: with PORTAL_REPLY_ISSUE_REPORTS (staff always), or on the
   * viewer's own report, as the backend allows.
   */
  readonly canComment = computed(() => {
    const issue = this.issue();
    if (!issue) {
      return false;
    }
    if (
      this.adminAuth.isStaff() ||
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_REPLY_ISSUE_REPORTS)
    ) {
      return true;
    }
    return isOwnIssue(issue, this.adminAuth);
  });

  private issueId!: number;

  /** Who the thread's comments reach by email; an older backend without the flag means the reporter. */
  replyReach(issue: IssueReportOut): IssueReplyReach {
    if (issue.can_reply_by_email === false) return 'none';
    return issue.reporter ? 'reporter' : 'app_user';
  }

  reporterLabel(issue: IssueReportOut): string {
    return reporterLabel(issue, this.translate);
  }

  /** "Al-Baqarah 2:255", "Page 12", …; empty when the report has no location. */
  contextLabel(issue: IssueReportOut): string {
    return formatIssueContext(issue.context, this.translate);
  }

  ngOnInit(): void {
    const raw = this.route.snapshot.params['id'];
    this.issueId = Number(raw);
    if (!Number.isFinite(this.issueId)) {
      this.loading.set(false);
      return;
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.issuesService.get(this.issueId).subscribe({
      next: (data) => {
        this.issue.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.issue.set(null);
        this.loading.set(false);
      },
    });
  }

  statusTagColor(status: IssueReportStatus): string {
    switch (status) {
      case 'pending':
        return 'gold';
      case 'under_review':
        return 'processing';
      case 'resolved':
        return 'success';
      case 'dismissed':
        return 'default';
      default:
        return 'default';
    }
  }

  onEdit(): void {
    void this.router.navigate(['/admin/issues', this.issueId, 'edit']);
  }

  onDelete(): void {
    const issue = this.issue();
    const label = issue?.asset_name ?? this.translate.instant('ADMIN.ISSUES.DELETE.DEFAULT_LABEL');
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.ISSUES.DELETE.CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.ISSUES.DELETE.CONFIRM_BODY', { name: label }),
      nzOkText: this.translate.instant('ADMIN.ISSUES.DELETE.OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.ISSUES.DELETE.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        this.issuesService.delete(this.issueId).subscribe({
          next: () => {
            this.message.success(this.translate.instant('ADMIN.ISSUES.MESSAGES.DELETE_SUCCESS'));
            void this.router.navigate([this.canViewList() ? '/admin/issues' : '/admin']);
          },
          error: () => {
            this.message.error(this.translate.instant('ADMIN.ISSUES.MESSAGES.DELETE_ERROR'));
          },
        }),
    });
  }
}
