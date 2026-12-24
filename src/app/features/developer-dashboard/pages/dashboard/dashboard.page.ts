import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { Subscription } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { LangSwitchComponent } from '../../../../shared/components/lang-switch/lang-switch.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { pluralKey } from '../../../../shared/utils/plural.util';
import {
  UsageChartComponent,
  UsageTableRow,
} from '../../../usage/components/usage-chart/usage-chart.component';
import { MetricValue, UsageTimeseries } from '../../../usage/models/usage.models';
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
  /** An in-app route (with an optional fragment) or an external URL. */
  link: { route: string; fragment?: string } | { href: string };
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

interface TrendState {
  loading: boolean;
  error: boolean;
  data: UsageTimeseries | null;
}

const CHECKLIST: ChecklistStep[] = [
  { key: 'profile_completed', link: { route: '/account/profile' } },
  { key: 'has_api_key', link: { route: '/account/api-keys' } },
  { key: 'has_access', link: { route: '/gallery' } },
  { key: 'made_api_call', link: { href: environment.API_DOCS_URL } },
  { key: 'installed_with_cli', link: { route: '/for-developers', fragment: 'try' } },
];

const CHART_HEIGHT = 160;

/** `/account`: the signed-in developer's overview (access, reports, keys, usage, security). */
@Component({
  selector: 'app-developer-dashboard-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzSkeletonModule,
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
  private requests = new Subscription();

  readonly pluralKey = pluralKey;
  readonly lang = signal(this.translate.currentLang || 'ar');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly data = signal<DeveloperDashboard | null>(null);
  /** API calls in the last 30 days; `null` until (or unless) the summary loads. */
  readonly calls = signal<MetricValue | null>(null);
  readonly trend = signal<TrendState>({ loading: true, error: false, data: null });

  readonly userName = computed(() => this.auth.currentUser()?.name?.trim() ?? '');

  readonly checklist = computed(() => {
    const done = this.data()?.checklist;
    return done ? CHECKLIST.map((step) => ({ ...step, done: done[step.key] })) : [];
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

  readonly activeKeys = computed(() => (this.data()?.keys ?? []).filter((key) => !key.isRevoked));

  readonly trendPoints = computed(() => this.trend().data?.series[0]?.points ?? []);
  readonly trendEmpty = computed(() => !this.trendPoints().some((point) => (point.value ?? 0) > 0));
  readonly trendOptions = computed<EChartsCoreOption | null>(() => {
    const series = this.trend().data?.series ?? [];
    if (!series.length) {
      return null;
    }
    const lang = this.lang();
    const label = this.translate.instant('USAGE.METRICS.api_calls');
    const options = buildTrendOptions([{ ...series[0], label }], {
      rtl: lang === 'ar',
      lang,
      labels: {
        other: this.translate.instant('USAGE.OTHER'),
        unknown: this.translate.instant('USAGE.UNKNOWN'),
        previous: '',
      },
    });
    // One series in a small card: no legend, a tighter frame.
    return {
      ...options,
      legend: { show: false },
      grid: { top: 8, bottom: 8, left: 8, right: 8, containLabel: true },
    };
  });
  readonly trendRows = computed<UsageTableRow[]>(() => {
    const lang = this.lang();
    return this.trendPoints().map((point) => ({
      label: formatPeriod(point.t, lang),
      value: point.value == null ? '—' : new Intl.NumberFormat(locale(lang)).format(point.value),
    }));
  });

  readonly chartHeight = CHART_HEIGHT;

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => this.requests.unsubscribe());
    this.load();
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
    this.loadUsage();
  }

  /** The usage requests report their own failures (global toast + the chart's error state). */
  loadUsage(): void {
    const filters = presetRange('30d');
    this.calls.set(null);
    this.trend.set({ loading: true, error: false, data: null });
    this.requests.add(
      this.usageApi.summary('developer', filters).subscribe({
        next: (summary) => this.calls.set(summary.metrics.api_calls ?? null),
        error: () => this.calls.set(null),
      })
    );
    this.requests.add(
      this.usageApi
        .timeseries('developer', filters, { metric: 'api_calls', granularity: 'day' })
        .subscribe({
          next: (data) => this.trend.set({ loading: false, error: false, data }),
          error: () => this.trend.set({ loading: false, error: true, data: null }),
        })
    );
  }

  isExternal(link: ChecklistStep['link']): link is { href: string } {
    return 'href' in link;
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
