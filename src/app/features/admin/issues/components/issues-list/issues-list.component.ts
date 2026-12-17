import { DatePipe, UpperCasePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { AdminTitleCountComponent } from '../../../components/admin-title-count/admin-title-count.component';
import { AdminTablePaginationComponent } from '../../../components/admin-table-pagination/admin-table-pagination.component';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { AdminListBase } from '../../../utils/admin-list-base';
import {
  IssueFiltersComponent,
  IssueFiltersPayload,
} from '../issue-filters/issue-filters.component';
import {
  IssueReportOut,
  IssueReportSource,
  IssueReportStatus,
  IssueReportUrlFilters,
} from '../../models/issues.models';
import { IssuesService } from '../../services/issues.service';
import { formatIssueContext } from '../../utils/issue-context.util';
import { canEditIssue } from '../../utils/issue-permissions.util';
import { reporterLabel } from '../../utils/issue-reporter.util';

@Component({
  selector: 'app-issues-list',
  standalone: true,
  imports: [
    DatePipe,
    UpperCasePipe,
    RouterLink,
    NgIcon,
    NzAlertModule,
    NzButtonModule,
    AdminTitleCountComponent,
    AdminTablePaginationComponent,
    NzSpinModule,
    NzTableModule,
    NzTagModule,
    NzToolTipModule,
    TranslateModule,
    IssueFiltersComponent,
  ],
  templateUrl: './issues-list.component.html',
  styleUrl: './issues-list.component.less',
})
export class IssuesListComponent extends AdminListBase<IssueReportOut, IssueReportUrlFilters> {
  private readonly issuesService = inject(IssuesService);

  /** Placeholder until backend seeds portal_*_issue_report permissions. */
  readonly canCreateIssue = computed(() => {
    void PORTAL_PERMISSIONS.PORTAL_CREATE_ISSUE_REPORT;
    // TODO(backend-permissions): inject AdminAuthService and check PORTAL_CREATE_ISSUE_REPORT
    return true;
  });

  private readonly adminAuth = inject(AdminAuthService);

  /** The row's edit link, where the form has something the user may change (as on its page). */
  canUpdateIssue(row: IssueReportOut): boolean {
    return canEditIssue(row, this.adminAuth);
  }

  readonly loadFailed = signal(false);

  readonly issuesTableStorageKey = 'admin-list-issues';

  constructor() {
    super();
    this.initList(this.issuesTableStorageKey);
  }

  onIssueFiltersChange(filters: IssueFiltersPayload): void {
    const statusParam = filters.status?.length ? filters.status.join(',') : null;
    const rid =
      filters.reporter_id != null && Number.isFinite(filters.reporter_id)
        ? filters.reporter_id
        : null;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: null,
        status: statusParam,
        reporter_id: rid,
        source: filters.source ?? null,
        page_size: this.pageSize() !== 10 ? this.pageSize() : null,
        ordering: this.ordering || null,
      },
      queryParamsHandling: 'merge',
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);

    const status = this.parseStatusesFromActiveFilters();
    const reporterRaw = this.activeFilters['reporter_id'];
    const reporterId = reporterRaw != null && reporterRaw !== '' ? Number(reporterRaw) : undefined;
    const reporter_id = reporterId != null && Number.isFinite(reporterId) ? reporterId : null;

    this.issuesService
      .list({
        page: this.page(),
        page_size: this.pageSize(),
        ordering: this.ordering ?? undefined,
        status: status,
        reporter_id,
        source: this.parseSourceFromActiveFilters(),
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.results);
          this.total.set(res.count);
          this.loading.set(false);
        },
        error: () => {
          this.items.set([]);
          this.total.set(0);
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  private parseSourceFromActiveFilters(): IssueReportSource | null {
    const raw = this.activeFilters['source'];
    return raw === 'fanar' || raw === 'app' ? raw : null;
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

  reporterLabel(row: IssueReportOut): string {
    return reporterLabel(row, this.translate);
  }

  /** "Al-Baqarah 2:255", "Page 12", …; an em dash on description-only reports. */
  contextLabel(row: IssueReportOut): string {
    return (
      formatIssueContext(row.context, this.translate) || this.translate.instant('COMMON.EM_DASH')
    );
  }

  truncate(text: string | null | undefined, max = 120): string {
    if (text == null || text === '') {
      return this.translate.instant('COMMON.EM_DASH');
    }
    const t = text.trim();
    if (t.length <= max) {
      return t;
    }
    return `${t.slice(0, max)}…`;
  }

  private parseStatusesFromActiveFilters(): IssueReportStatus[] | undefined {
    const raw = this.activeFilters['status'];
    if (raw == null || raw === '') {
      return undefined;
    }
    const parts = Array.isArray(raw)
      ? raw.flatMap((x) => String(x).split(','))
      : String(raw).split(',');
    const cleaned = parts.map((s) => s.trim()).filter(Boolean) as IssueReportStatus[];
    return cleaned.length ? cleaned : undefined;
  }
}
