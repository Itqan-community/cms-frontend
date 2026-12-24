import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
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
import { UsageDashboardComponent } from '../../../usage/components/usage-dashboard/usage-dashboard.component';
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
    UsageDashboardComponent,
    AccessStatusChipComponent,
    ReportStatusChipComponent,
    RelativeTimePipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.less',
})
export class DeveloperDashboardPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private requests = new Subscription();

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
    const lang = this.lang();
    const number = (value: number | null | undefined) =>
      value == null ? '—' : new Intl.NumberFormat(locale(lang)).format(value);
    // API calls are the usage report's first headline card, for the range it shows.
    return [
      { key: 'ASSETS', value: number(counts?.assets_with_access) },
      { key: 'PENDING', value: number(counts?.pending_requests) },
      { key: 'REPORTS', value: number(counts?.open_reports) },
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

  /** The tab the URL names (`?tab=stats`); anything else is the overview. */
  readonly tab = signal<DashboardTab>('overview');
  readonly tabIndex = computed(() => TABS.indexOf(this.tab()));

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => this.requests.unsubscribe());
    this.load();
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.tab.set(params.get('tab') === 'stats' ? 'stats' : 'overview'));
  }

  /**
   * The open tab lives in the URL (`?tab=`), so a link, reload or back keeps it. The usage report
   * keeps its filters next to it; the overview leaves them there (the hidden report ignores the
   * URL), so the Statistics tab reopens on the same view, after a reload too.
   */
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
