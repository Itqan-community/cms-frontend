import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { Subscription } from 'rxjs';
import { LangSwitchComponent } from '../../../../shared/components/lang-switch/lang-switch.component';
import { pluralKey } from '../../../../shared/utils/plural.util';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { ReportStatusChipComponent } from '../../components/report-status-chip/report-status-chip.component';
import { DeveloperReport, ReportStatus } from '../../models/developer-dashboard.models';
import { RelativeTimePipe } from '../../pipes/relative-time.pipe';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';

export const REPORTS_PAGE_SIZE = 10;
const STATUSES: ReportStatus[] = ['pending', 'under_review', 'resolved', 'dismissed'];

/** `/account/reports`: every issue report the developer filed, filterable by status. */
@Component({
  selector: 'app-developer-reports-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzPaginationModule,
    NzSkeletonModule,
    LangSwitchComponent,
    ReportStatusChipComponent,
    RelativeTimePipe,
  ],
  templateUrl: './reports.page.html',
  styleUrl: './reports.page.less',
})
export class DeveloperReportsPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;

  readonly pluralKey = pluralKey;
  readonly pageSize = REPORTS_PAGE_SIZE;
  readonly filters: (ReportStatus | null)[] = [null, ...STATUSES];
  readonly lang = signal(this.translate.currentLang || 'ar');
  readonly status = signal<ReportStatus | null>(null);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly rows = signal<DeveloperReport[]>([]);
  readonly total = signal(0);
  readonly empty = computed(() => !this.loading() && !this.error() && this.rows().length === 0);

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const raw = params.get('status');
      this.status.set(STATUSES.includes(raw as ReportStatus) ? (raw as ReportStatus) : null);
      this.page.set(1);
      this.load();
    });
  }

  /** The filter lives in the URL (`?status=`), so a link or reload keeps it. */
  setStatus(status: ReportStatus | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status },
      queryParamsHandling: 'merge',
    });
  }

  setPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.request = this.api
      .reports({
        status: this.status() ?? undefined,
        page: this.page(),
        pageSize: REPORTS_PAGE_SIZE,
      })
      .subscribe({
        next: (res) => {
          this.rows.set(res.results);
          this.total.set(res.count);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.rows.set([]);
          this.total.set(0);
          this.error.set(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'DEVELOPER_DASHBOARD.REPORTS_PAGE.LOAD_ERROR' },
              this.translate
            )
          );
          this.loading.set(false);
        },
      });
  }
}
