import { Component, DestroyRef, Injector, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { Subscription, distinctUntilChanged, skip } from 'rxjs';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { QuranPmAddCommandComponent } from '../../../gallery/components/quran-pm-add-command/quran-pm-add-command.component';
import type { AssetPackage } from '../../../gallery/models/assets.model';
import { LangSwitchComponent } from '../../../../shared/components/lang-switch/lang-switch.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { AccessStatusChipComponent } from '../../components/access-status-chip/access-status-chip.component';
import { AccessStatus, DeveloperAccess } from '../../models/developer-dashboard.models';
import { RelativeTimePipe } from '../../pipes/relative-time.pipe';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';

export const ACCESS_PAGE_SIZE = 10;
const STATUSES: AccessStatus[] = ['pending', 'approved', 'rejected'];

/** `/account/access`: every access request the developer made, filterable by status. */
@Component({
  selector: 'app-developer-access-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzPaginationModule,
    NzSkeletonModule,
    LangSwitchComponent,
    AccessStatusChipComponent,
    RelativeTimePipe,
    QuranPmAddCommandComponent,
  ],
  templateUrl: './access.page.html',
  styleUrl: './access.page.less',
})
export class DeveloperAccessPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);
  /** Whose rows these are: another account taking over the tab must not see them. */
  private readonly accountKey = computed(() => `${this.auth.currentUser()?.id ?? ''}`);
  private request: Subscription | null = null;

  readonly pageSize = ACCESS_PAGE_SIZE;
  readonly filters: (AccessStatus | null)[] = [null, ...STATUSES];
  readonly lang = signal(this.translate.currentLang || 'ar');
  readonly status = signal<AccessStatus | null>(null);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly rows = signal<DeveloperAccess[]>([]);
  readonly total = signal(0);
  readonly empty = computed(() => !this.loading() && !this.error() && this.rows().length === 0);

  /** The install name as the CLI command block expects it: the source language, no shelf prefix to add. */
  packageOf(installName: string): AssetPackage {
    return { slug: installName, languages: [] };
  }

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
    // Another account took over this tab: drop the previous one's rows and any request still
    // answering for it, then load the new account's (none while a sign-out is finishing).
    toObservable(this.accountKey, { injector: this.injector })
      .pipe(skip(1), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((account) => {
        this.request?.unsubscribe();
        this.rows.set([]);
        this.total.set(0);
        this.error.set('');
        this.loading.set(false);
        if (account) {
          this.page.set(1);
          this.load();
        }
      });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const raw = params.get('status');
      this.status.set(STATUSES.includes(raw as AccessStatus) ? (raw as AccessStatus) : null);
      this.page.set(1);
      this.load();
    });
  }

  /** The filter lives in the URL (`?status=`), so a link or reload keeps it. */
  setStatus(status: AccessStatus | null): void {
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
      .access({
        status: this.status() ?? undefined,
        page: this.page(),
        pageSize: ACCESS_PAGE_SIZE,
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
              { fallbackKey: 'DEVELOPER_DASHBOARD.ACCESS_PAGE.LOAD_ERROR' },
              this.translate
            )
          );
          this.loading.set(false);
        },
      });
  }
}
