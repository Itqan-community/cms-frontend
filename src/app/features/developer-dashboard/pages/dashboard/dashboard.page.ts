import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { Subscription } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { LangSwitchComponent } from '../../../../shared/components/lang-switch/lang-switch.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { isPublisherHost } from '../../../../shared/utils/publisherhost.util';
import { pluralKey } from '../../../../shared/utils/plural.util';
import {
  UsageChartComponent,
  UsageTableRow,
} from '../../../usage/components/usage-chart/usage-chart.component';
import { MetricValue, UsageBreakdown, UsageTimeseries } from '../../../usage/models/usage.models';
import { UsageApiService } from '../../../usage/services/usage-api.service';
import { buildTrendOptions, formatPeriod } from '../../../usage/utils/usage-chart-options';
import { formatChange, presetRange } from '../../../usage/utils/usage-filters.util';
import { AccessStatusChipComponent } from '../../components/access-status-chip/access-status-chip.component';
import { ReportStatusChipComponent } from '../../components/report-status-chip/report-status-chip.component';
import {
  AttentionItem,
  DeveloperChecklist,
  DeveloperDashboard,
} from '../../models/developer-dashboard.models';
import { RelativeTimePipe, relativeTime } from '../../pipes/relative-time.pipe';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';

type Tone = 'success' | 'warning' | 'danger' | 'info';

interface ChecklistStep {
  key: keyof DeveloperChecklist;
  /** An in-app route (with an optional fragment), or `href` for an external URL. */
  route?: string;
  fragment?: string;
  href?: string;
  /** Lives on the public site, which publisher hosts cannot open in-app. */
  publicSite?: boolean;
}

interface AttentionRow {
  tone: Tone;
  labelKey: string;
  textKey: string;
  params: Record<string, string>;
  reason: string | null;
  link: (string | number)[];
  queryParams: Record<string, string> | null;
  actionKey: string;
}

interface Tile {
  key: string;
  value: string;
  change: ReturnType<typeof formatChange>;
}

/** A usage request: `error` holds the resolved backend message. */
interface UsageState<T> {
  loading: boolean;
  error: string;
  data: T | null;
}

interface TopAsset {
  id: string | null;
  label: string;
  value: string;
}

const CHECKLIST: ChecklistStep[] = [
  { key: 'profile_completed', route: '/account/profile' },
  { key: 'has_api_key', route: '/account/api-keys' },
  { key: 'has_access', route: '/gallery' },
  { key: 'made_api_call', href: environment.API_DOCS_URL },
  { key: 'installed_with_cli', route: '/for-developers', fragment: 'try', publicSite: true },
];

/** The page's tabs; the URL names the open one in `tab` (none for the overview). */
const TABS = ['overview', 'stats'] as const;
type DashboardTab = (typeof TABS)[number];

const CHART_HEIGHT = 160;
const TOP_ASSETS = 3;
const QUIET = { callerShowsErrors: true };

function loadingState<T>(): UsageState<T> {
  return { loading: true, error: '', data: null };
}

/** `/account`: the signed-in developer's overview (access, reports, keys, usage, security). */
@Component({
  selector: 'app-developer-dashboard-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzSkeletonModule,
    NzTabsModule,
    LangSwitchComponent,
    UsageChartComponent,
    AccessStatusChipComponent,
    ReportStatusChipComponent,
    RelativeTimePipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.less',
})
export class DeveloperDashboardPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly usageApi = inject(UsageApiService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  /** Usage is requested the first time the Statistics tab opens, not on page load. */
  private usageOpened = false;
  private requests = new Subscription();
  private usageRequests = new Subscription();

  /** Publisher sites can't open /for-developers (publisherHostGuard); they link to the public site. */
  readonly onPublisherHost = signal(isPublisherHost());
  readonly pluralKey = pluralKey;
  /** A count formatted like the tiles (grouping, Western digits in Arabic). */
  readonly count = (value: number, lang: string) =>
    new Intl.NumberFormat(locale(lang)).format(value);
  readonly lang = signal(this.translate.currentLang || 'ar');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly data = signal<DeveloperDashboard | null>(null);
  /** API calls in the last 30 days; `null` until (or unless) the summary loads. */
  readonly calls = signal<MetricValue | null>(null);
  readonly trend = signal<UsageState<UsageTimeseries>>(loadingState());
  readonly topAssets = signal<UsageState<UsageBreakdown>>(loadingState());

  readonly userName = computed(() => this.auth.currentUser()?.name?.trim() ?? '');

  readonly checklist = computed(() => {
    const done = this.data()?.checklist;
    if (!done) {
      return [];
    }
    const publisher = this.onPublisherHost();
    return CHECKLIST.map((step) => {
      const toPublicSite = publisher && step.publicSite;
      const href = toPublicSite
        ? environment.SITE_URL
          ? `${environment.SITE_URL}${step.route}#${step.fragment}`
          : environment.API_DOCS_URL
        : step.href;
      return { ...step, done: done[step.key], href, external: !!href };
    });
  });
  readonly checklistDone = computed(() => this.checklist().filter((step) => step.done).length);
  readonly showChecklist = computed(() => this.checklist().some((step) => !step.done));

  readonly attention = computed(() => {
    const lang = this.lang();
    return (this.data()?.attention ?? []).map((item) => this.attentionRow(item, lang));
  });

  readonly tiles = computed<Tile[]>(() => {
    const counts = this.data()?.counts;
    const calls = this.calls();
    const lang = this.lang();
    const number = (value: number | null | undefined) =>
      value == null ? '—' : new Intl.NumberFormat(locale(lang)).format(value);
    return [
      { key: 'CALLS', value: number(calls?.value), change: formatChange(calls?.change, lang) },
      { key: 'ASSETS', value: number(counts?.assets_with_access), change: null },
      { key: 'PENDING', value: number(counts?.pending_requests), change: null },
      { key: 'REPORTS', value: number(counts?.open_reports), change: null },
    ];
  });

  /** Unrevoked keys; `expired` when their expiry has passed (the API still lists them). */
  readonly activeKeys = computed(() => {
    const now = Date.now();
    return (this.data()?.keys ?? [])
      .filter((key) => !key.isRevoked)
      .map((key) => ({
        ...key,
        expired: !!key.expiresAt && Date.parse(key.expiresAt) < now,
      }));
  });

  readonly trendPoints = computed(() => this.trend().data?.series[0]?.points ?? []);
  readonly trendEmpty = computed(() => !this.trendPoints().some((point) => (point.value ?? 0) > 0));
  readonly trendOptions = computed<EChartsCoreOption | null>(() => {
    const series = this.trend().data?.series ?? [];
    if (!series.length) {
      return null;
    }
    const lang = this.lang();
    const label = this.translate.instant('USAGE.METRICS.api_calls');
    const times = series[0].points.map((point) => point.t);
    const options = buildTrendOptions([{ ...series[0], label }], {
      rtl: lang === 'ar',
      lang,
      labels: {
        other: this.translate.instant('USAGE.OTHER'),
        unknown: this.translate.instant('USAGE.UNKNOWN'),
        previous: '',
      },
      // The card is half the page: day and month on the axis, the full date in the tooltip.
      buckets: {
        axis: times.map((time) => shortDay(time, lang)),
        titles: times.map((time) => formatPeriod(time, lang)),
      },
    });
    const xAxis = options['xAxis'] as { axisLabel: Record<string, unknown> };
    // One series in a small card: no legend, a tighter frame, and no overlapping dates.
    return {
      ...options,
      legend: { show: false },
      grid: { top: 8, bottom: 8, left: 8, right: 8, containLabel: true },
      xAxis: { ...xAxis, axisLabel: { ...xAxis.axisLabel, hideOverlap: true } },
    };
  });
  readonly trendRows = computed<UsageTableRow[]>(() => {
    const lang = this.lang();
    return this.trendPoints().map((point) => ({
      label: formatPeriod(point.t, lang),
      value: point.value == null ? '—' : new Intl.NumberFormat(locale(lang)).format(point.value),
    }));
  });

  readonly topAssetRows = computed<TopAsset[]>(() => {
    const lang = this.lang();
    return (this.topAssets().data?.items ?? []).map((item) => ({
      id: item.key || null,
      label: item.label || this.translate.instant('USAGE.UNKNOWN'),
      // "<3" (privacy floor) is shown as the API sends it.
      value:
        typeof item.value === 'number'
          ? new Intl.NumberFormat(locale(lang)).format(item.value)
          : item.value,
    }));
  });

  readonly chartHeight = CHART_HEIGHT;
  /** The tab the URL names (`?tab=stats`); anything else is the overview. */
  readonly tab = signal<DashboardTab>('overview');
  readonly tabIndex = computed(() => TABS.indexOf(this.tab()));

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => {
      this.requests.unsubscribe();
      this.usageRequests.unsubscribe();
    });
    this.load();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const tab: DashboardTab = params.get('tab') === 'stats' ? 'stats' : 'overview';
      this.tab.set(tab);
      if (tab === 'stats' && !this.usageOpened) {
        this.usageOpened = true;
        this.loadUsage();
      }
    });
  }

  /** The open tab lives in the URL (`?tab=`), so a link, reload or back keeps it. */
  onTabChange(index: number): void {
    const tab = TABS[index] ?? 'overview';
    if (tab === this.tab()) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'overview' ? null : tab },
      queryParamsHandling: 'merge',
    });
  }

  load(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.loading.set(true);
    this.error.set('');
    this.requests.add(
      this.api.dashboard().subscribe({
        next: (data) => {
          this.data.set(data);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'DEVELOPER_DASHBOARD.LOAD_ERROR' },
              this.translate
            )
          );
          this.loading.set(false);
        },
      })
    );
    if (this.usageOpened) {
      this.loadUsage();
    }
  }

  /** Every usage request shows its own error here (no global toast); a failed summary shows "—". */
  loadUsage(): void {
    const filters = presetRange('30d');
    const failed = (err: unknown) =>
      resolveApiErrorMessage(err, { fallbackKey: 'USAGE.LOAD_ERROR' }, this.translate);
    this.usageRequests.unsubscribe();
    this.usageRequests = new Subscription();
    this.calls.set(null);
    this.trend.set(loadingState());
    this.topAssets.set(loadingState());
    this.usageRequests.add(
      this.usageApi.summary('developer', filters, QUIET).subscribe({
        next: (summary) => this.calls.set(summary.metrics.api_calls ?? null),
        error: () => this.calls.set(null),
      })
    );
    this.usageRequests.add(
      this.usageApi
        .timeseries('developer', filters, { metric: 'api_calls', granularity: 'day' }, QUIET)
        .subscribe({
          next: (data) => this.trend.set({ loading: false, error: '', data }),
          error: (err: unknown) =>
            this.trend.set({ loading: false, error: failed(err), data: null }),
        })
    );
    this.usageRequests.add(
      this.usageApi
        .breakdown(
          'developer',
          filters,
          { metric: 'api_calls', by: 'asset', limit: TOP_ASSETS },
          QUIET
        )
        .subscribe({
          next: (data) => this.topAssets.set({ loading: false, error: '', data }),
          error: (err: unknown) =>
            this.topAssets.set({ loading: false, error: failed(err), data: null }),
        })
    );
  }

  private attentionRow(item: AttentionItem, lang: string): AttentionRow {
    const asset = item.asset?.name ?? '';
    const base = `DEVELOPER_DASHBOARD.ATTENTION.${item.type}`;
    const row = {
      labelKey: `${base}.LABEL`,
      textKey: asset ? `${base}.TEXT` : `${base}.TEXT_NO_ASSET`,
      actionKey: `${base}.ACTION`,
      reason: null,
      queryParams: null,
    };
    switch (item.type) {
      case 'access_rejected':
        return {
          ...row,
          tone: 'danger',
          params: { asset },
          reason: item.rejection_reason || null,
          link: ['/account/access'],
          queryParams: { status: 'rejected' },
        };
      case 'report_reply':
        return {
          ...row,
          tone: 'info',
          params: { asset },
          link: item.report_id ? ['/account/reports', item.report_id] : ['/account/reports'],
        };
      case 'key_expiring':
      case 'key_expired':
        return {
          ...row,
          textKey: `${base}.TEXT`,
          tone: item.type === 'key_expired' ? 'danger' : 'warning',
          params: { name: item.key?.name ?? '', when: relativeTime(item.expires_at, lang) },
          link: ['/account/api-keys'],
        };
      case 'asset_updated':
        return {
          ...row,
          tone: 'info',
          params: { asset, version: item.version_name ?? '' },
          link: item.asset ? ['/gallery/asset', item.asset.id] : ['/account/access'],
        };
    }
  }
}

function locale(lang: string): string {
  return lang === 'ar' ? 'ar-u-nu-latn' : 'en';
}

/** "Dec 1" for an API day (`2026-12-01`), in the same calendar and digits as `formatPeriod`. */
function shortDay(day: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
