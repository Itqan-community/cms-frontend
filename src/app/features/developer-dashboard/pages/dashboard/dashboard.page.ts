import { Component, DestroyRef, Injector, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideFingerprint,
  lucideLockKeyhole,
  lucideMonitorSmartphone,
  lucideShieldCheck,
} from '@ng-icons/lucide';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { Subscription, distinctUntilChanged, skip } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import {
  isSessionsEnvelope,
  parseSessionsEnvelope,
} from '../../../../core/auth/headless/headless-account-data.util';
import { ConnectedAppsComponent } from '../../../../core/auth/pages/profile/connected-apps/connected-apps.component';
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

/** A key expiring within this many days reads "Expiring soon" (the backend's attention window). */
const KEY_EXPIRY_WARNING_MS = 14 * 86_400_000;
/** Keys the overview lists; the rest are on /account/api-keys. */
const KEYS_SHOWN = 3;

/** What the sign-in and security list knows about two-factor sign-in (null until it loads). */
interface TwoFactorStatus {
  on: boolean;
  passkeys: number;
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

/** `/account`: the signed-in developer's overview (access, reports, keys, agents, security) and usage. */
@Component({
  selector: 'app-developer-dashboard-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzSkeletonModule,
    NzTabsModule,
    NgIcon,
    LangSwitchComponent,
    ConnectedAppsComponent,
    UsageDashboardComponent,
    AccessStatusChipComponent,
    ReportStatusChipComponent,
    RelativeTimePipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.less',
  viewProviders: [
    provideIcons({
      lucideFingerprint,
      lucideLockKeyhole,
      lucideMonitorSmartphone,
      lucideShieldCheck,
    }),
  ],
})
export class DeveloperDashboardPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private requests = new Subscription();
  private securityRequests = new Subscription();
  private readonly injector = inject(Injector);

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

  /** The signed-in account: another tab may replace it while this page stays open. */
  readonly accountKey = computed(() => `${this.auth.currentUser()?.id ?? ''}`);
  readonly userName = computed(() => this.auth.currentUser()?.name?.trim() ?? '');
  readonly userEmail = computed(() => this.auth.currentUser()?.email?.trim() ?? '');

  /** Two-factor and passkeys from the account's authenticators; null until (or unless) known. */
  readonly twoFactor = signal<TwoFactorStatus | null>(null);
  /** Signed-in sessions; null until (or unless) known. */
  readonly sessionCount = signal<number | null>(null);
  /** False once the backend says MCP is off: the agents card goes and the keys card widens. */
  readonly agentsAvailable = signal(true);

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

  /**
   * Unrevoked keys, each with a status: `expired` once its expiry has passed (the API still lists
   * them), `expiring` within the backend's warning window, else `active`.
   */
  readonly activeKeys = computed(() => {
    const now = Date.now();
    return (this.data()?.keys ?? [])
      .filter((key) => !key.isRevoked)
      .map((key) => {
        const expiry = key.expiresAt ? Date.parse(key.expiresAt) : null;
        const status: 'active' | 'expiring' | 'expired' =
          expiry == null
            ? 'active'
            : expiry < now
              ? 'expired'
              : expiry - now <= KEY_EXPIRY_WARNING_MS
                ? 'expiring'
                : 'active';
        return { ...key, status };
      });
  });
  readonly shownKeys = computed(() => this.activeKeys().slice(0, KEYS_SHOWN));
  readonly hiddenKeyCount = computed(() => this.activeKeys().length - this.shownKeys().length);

  /** The tab the URL names (`?tab=stats`); anything else is the overview. */
  readonly tab = signal<DashboardTab>('overview');
  readonly tabIndex = computed(() => TABS.indexOf(this.tab()));

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => {
      this.requests.unsubscribe();
      this.securityRequests.unsubscribe();
    });
    this.load();
    this.loadSecurityStatus();
    // Another account took over this tab: drop everything shown for the previous one and reload.
    // The template re-creates its account-scoped children (agents, usage) on the same key. No
    // account (a sign-out still finishing) only drops it: there is no one to load for.
    toObservable(this.accountKey, { injector: this.injector })
      .pipe(skip(1), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((account) => {
        this.requests.unsubscribe();
        this.securityRequests.unsubscribe();
        this.data.set(null);
        this.error.set('');
        this.loading.set(false);
        this.twoFactor.set(null);
        this.sessionCount.set(null);
        this.agentsAvailable.set(true);
        if (account) {
          this.load();
          this.loadSecurityStatus();
        }
      });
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

  /**
   * Signs out, then opens the reset-by-email form (it is for signed-out users only). The new
   * navigation replaces the sign-out's own one to the sign-in page.
   */
  resetPassword(): void {
    // Not tied to this page's lifetime: leaving it must not cancel revoking the server session.
    // The auth service opens the reset form only if the user is still here when it finishes.
    this.auth.logout(undefined, '/account/password/reset').subscribe();
  }

  /**
   * The security list's statuses, once per page and in parallel. They only add a word to rows
   * that work without them, so a failure leaves the row as it is: headless auth errors raise no
   * toast, and none is shown here.
   */
  private loadSecurityStatus(): void {
    this.securityRequests.unsubscribe();
    this.securityRequests = new Subscription();
    const headless = this.auth.headlessAuth;
    this.securityRequests.add(
      headless.listAuthenticators().subscribe({
        next: (res) => {
          const list = res.data ?? [];
          const passkeys = list.filter((a) => a.type === 'webauthn').length;
          this.twoFactor.set({ on: passkeys > 0 || list.some((a) => a.type === 'totp'), passkeys });
        },
        error: () => this.twoFactor.set(null),
      })
    );
    this.securityRequests.add(
      headless.getSessions().subscribe({
        // A response the parser can't read is unknown, not "0 devices".
        next: (raw) =>
          this.sessionCount.set(isSessionsEnvelope(raw) ? parseSessionsEnvelope(raw).length : null),
        error: () => this.sessionCount.set(null),
      })
    );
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
