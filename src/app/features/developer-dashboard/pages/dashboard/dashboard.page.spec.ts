import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { BehaviorSubject, Subject, finalize, of, throwError } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { McpConsentService } from '../../../../core/services/mcp-consent.service';
import { UsageApiService } from '../../../usage/services/usage-api.service';
import { DeveloperDashboard } from '../../models/developer-dashboard.models';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';
import { DeveloperDashboardPage } from './dashboard.page';

function emptyDashboard(): DeveloperDashboard {
  return {
    counts: { assets_with_access: 0, pending_requests: 0, open_reports: 0, active_keys: 0 },
    checklist: {
      profile_completed: false,
      has_api_key: false,
      has_access: false,
      made_api_call: false,
      installed_with_cli: false,
    },
    attention: [],
    recent_access: [],
    recent_reports: [],
    keys: [],
    failed_requests: { total: 0, top: [] },
  };
}

const ALL_DONE = {
  profile_completed: true,
  has_api_key: true,
  has_access: true,
  made_api_call: true,
  installed_with_cli: true,
};

describe('DeveloperDashboardPage', () => {
  let fixture: ComponentFixture<DeveloperDashboardPage>;
  let dashboard: jasmine.Spy;
  let summary: jasmine.Spy;
  let timeseries: jasmine.Spy;
  let breakdown: jasmine.Spy;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let listAuthenticators: jasmine.Spy;
  let currentUser: WritableSignal<{ id: string; name: string; email: string } | null>;
  let getSessions: jasmine.Spy;
  let logout: jasmine.Spy;
  let listConnections: jasmine.Spy;
  let message: jasmine.SpyObj<NzMessageService>;

  /** Opens the dashboard on a tab, as `?tab=` would (call before rendering). */
  function openTab(tab: string | null): void {
    queryParams.next(convertToParamMap(tab ? { tab } : {}));
  }

  function render(data: DeveloperDashboard): HTMLElement {
    dashboard.and.returnValue(of(data));
    fixture = TestBed.createComponent(DeveloperDashboardPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function links(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '');
  }

  beforeEach(async () => {
    queryParams = new BehaviorSubject(convertToParamMap({}));
    dashboard = jasmine.createSpy('dashboard');
    summary = jasmine.createSpy('summary').and.returnValue(
      of({
        metrics: { api_calls: { value: 12430, previous: 11500, change: 0.08 } },
        definitions: {},
        disclaimers: [],
        data_updated_at: null,
      })
    );
    timeseries = jasmine.createSpy('timeseries').and.returnValue(
      of({
        metric: 'api_calls',
        granularity: 'day',
        partial_buckets: [],
        series: [{ key: 'all', label: null, points: [{ t: '2026-12-23', value: 0 }] }],
        previous: null,
        data_updated_at: null,
      })
    );

    breakdown = jasmine.createSpy('breakdown').and.returnValue(
      of({
        metric: 'api_calls',
        by: 'asset',
        items: [
          { key: '7', label: 'Tafsir Al-Sadi', value: 120, previous: null },
          { key: '', label: null, value: '<3', previous: null },
        ],
        other: null,
        total: null,
        data_updated_at: null,
      })
    );

    currentUser = signal<{ id: string; name: string; email: string } | null>({
      id: 'u1',
      name: 'Abdullah',
      email: 'abdullah@example.com',
    });
    listAuthenticators = jasmine
      .createSpy('listAuthenticators')
      .and.returnValue(of({ status: 200, data: [] }));
    getSessions = jasmine
      .createSpy('getSessions')
      .and.returnValue(of({ status: 200, data: [{ id: 's1', is_current: true }] }));
    logout = jasmine.createSpy('logout').and.returnValue(of(undefined));
    listConnections = jasmine.createSpy('listConnections').and.returnValue(of([]));
    message = jasmine.createSpyObj<NzMessageService>('NzMessageService', [
      'success',
      'error',
      'warning',
    ]);

    await TestBed.configureTestingModule({
      imports: [DeveloperDashboardPage, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams } },
        { provide: DeveloperDashboardApiService, useValue: { dashboard } },
        { provide: UsageApiService, useValue: { summary, timeseries, breakdown } },
        {
          provide: AuthService,
          useValue: {
            currentUser,
            headlessAuth: { listAuthenticators, getSessions },
            logout,
          },
        },
        { provide: McpConsentService, useValue: { listConnections } },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).use('en');
  });

  it('reloads everything for the new account when another tab signs in as someone else', () => {
    render(emptyDashboard());
    listAuthenticators.and.returnValue(of({ status: 200, data: [{ type: 'totp' }] }));
    dashboard.and.returnValue(
      of({ ...emptyDashboard(), counts: { ...emptyDashboard().counts, active_keys: 4 } })
    );

    currentUser.set({ id: 'u2', name: 'Maryam', email: 'maryam@example.com' });
    fixture.detectChanges();

    expect(dashboard).toHaveBeenCalledTimes(2);
    expect(listAuthenticators).toHaveBeenCalledTimes(2);
    expect(getSessions).toHaveBeenCalledTimes(2);
    expect(listConnections).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.twoFactor()?.on).toBeTrue();
    expect(fixture.componentInstance.data()?.counts.active_keys).toBe(4);
  });

  it('only clears the page, with no new requests or error, while a sign-out is finishing', () => {
    render(emptyDashboard());
    dashboard.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

    currentUser.set(null);
    fixture.detectChanges();

    expect(dashboard).toHaveBeenCalledTimes(1);
    expect(listAuthenticators).toHaveBeenCalledTimes(1);
    expect(getSessions).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.data()).toBeNull();
    expect(fixture.componentInstance.error()).toBe('');
    expect(fixture.nativeElement.querySelector('.dev-dash__container')).toBeNull();
  });

  it('shows the full developer usage report on the Statistics tab', () => {
    openTab('stats');
    const root = render(emptyDashboard());
    const usage = root.querySelector('app-usage-dashboard[data-test="usage"]');
    expect(usage).not.toBeNull();
    expect(summary.calls.mostRecent().args[0]).toBe('developer');
    const panels = breakdown.calls.allArgs().map((args) => args[2].by);
    expect(panels).toEqual(
      jasmine.arrayContaining(['asset', 'country', 'channel', 'hour_of_week'])
    );
  });

  it('formats the failed-request counts like the tiles', () => {
    openTab('stats');
    const root = render({
      ...emptyDashboard(),
      failed_requests: {
        total: 12345,
        top: [
          {
            endpoint: '/api/v1/assets/',
            status_class: 'client_error',
            count: 4321,
            last_seen_at: '2026-12-01T10:00:00Z',
          },
        ],
      },
    });
    const failed = root.querySelector('[data-test="failed"]') as HTMLElement;
    expect(failed.querySelector('[data-test="failed-total"]')?.textContent?.trim()).toBe('12,345');
    expect(failed.querySelector('li')?.textContent).toContain('4,321');
  });

  it('renders each attention item with its action link', () => {
    const root = render({
      ...emptyDashboard(),
      checklist: ALL_DONE,
      attention: [
        {
          type: 'access_rejected',
          created_at: '2026-12-20T10:00:00Z',
          asset: { id: 4, name: 'Mushaf Madinah' },
          rejection_reason: 'Commercial use is not allowed',
        },
        { type: 'report_reply', created_at: '2026-12-20T10:00:00Z', report_id: 9 },
        {
          type: 'key_expiring',
          created_at: '2026-12-20T10:00:00Z',
          key: { id: 'k', name: 'prod-app' },
          expires_at: '2026-12-29T10:00:00Z',
        },
        {
          type: 'asset_updated',
          created_at: '2026-12-20T10:00:00Z',
          asset: { id: 7, name: 'Tafsir' },
          version_name: '2.1',
        },
      ],
    });
    const section = root.querySelector('[data-test="attention"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(section.querySelectorAll('li').length).toBe(4);
    expect(section.textContent).toContain('Commercial use is not allowed');
    expect(links(section)).toEqual([
      '/account/access?status=rejected',
      '/account/reports/9',
      '/account/api-keys',
      '/gallery/asset/7',
    ]);
  });

  it('labels failed requests without an endpoint as file downloads', () => {
    openTab('stats');
    const root = render({
      ...emptyDashboard(),
      failed_requests: {
        total: 3,
        top: [
          {
            endpoint: '',
            status_class: 'client_error',
            count: 2,
            last_seen_at: '2026-12-23T10:00:00Z',
          },
          {
            endpoint: '/packages/',
            status_class: 'server_error',
            count: 1,
            last_seen_at: '2026-12-23T10:00:00Z',
          },
        ],
      },
    });
    const failed = root.querySelector('[data-test="failed"]') as HTMLElement;
    expect(failed.querySelector('[data-test="file-endpoint"]')?.textContent).toContain(
      'DEVELOPER_DASHBOARD.FAILED.FILE_DOWNLOADS'
    );
    expect(failed.querySelectorAll('code').length).toBe(1);
  });

  it('words an expiring key from its expires_at, not created_at', () => {
    const root = render({
      ...emptyDashboard(),
      attention: [
        {
          type: 'key_expiring',
          created_at: '2020-01-01T00:00:00Z',
          key: { id: 'k', name: 'prod-app' },
          expires_at: new Date(Date.now() + 5 * 86_400_000 + 3_600_000).toISOString(),
        },
      ],
    });
    // Translate keys are untranslated in this spec, so assert on the computed params instead.
    const rows = (root.querySelector('[data-test="attention"]') as HTMLElement).textContent;
    expect(rows).toContain('DEVELOPER_DASHBOARD.ATTENTION.key_expiring.TEXT');
    const row = fixture.componentInstance.attention()[0];
    expect(row.params['when']).toBe('in 5 days');
  });

  it('words an expired key in danger from its expires_at', () => {
    render({
      ...emptyDashboard(),
      attention: [
        {
          type: 'key_expired',
          created_at: '2020-01-01T00:00:00Z',
          key: { id: 'k', name: 'old-app' },
          expires_at: new Date(Date.now() - 3 * 86_400_000 - 3_600_000).toISOString(),
        },
      ],
    });
    const row = fixture.componentInstance.attention()[0];
    expect(row.tone).toBe('danger');
    expect(row.textKey).toBe('DEVELOPER_DASHBOARD.ATTENTION.key_expired.TEXT');
    expect(row.params).toEqual({ name: 'old-app', when: '3 days ago' });
    expect(row.link).toEqual(['/account/api-keys']);
  });

  it('gives each key a status dot and word: active, expiring soon or expired', () => {
    const day = 86_400_000;
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const root = render({
      ...emptyDashboard(),
      keys: [
        { id: '1', name: 'old-app', maskedKey: 'm', isRevoked: false, expiresAt: at(-3 * day) },
        { id: '2', name: 'soon-app', maskedKey: 'm', isRevoked: false, expiresAt: at(5 * day) },
        { id: '3', name: 'prod-app', maskedKey: 'm', isRevoked: false, expiresAt: at(60 * day) },
      ],
    });
    const rows = root.querySelectorAll('[data-test="keys"] li');
    const expired = rows[0].querySelector('[data-test="key-expired"]') as HTMLElement;
    expect(expired.classList).toContain('dev-dash__status--danger');
    expect(expired.querySelector('.dev-dash__dot')).not.toBeNull();
    expect(expired.textContent).toContain('DEVELOPER_DASHBOARD.KEYS.STATUS.expired');
    expect(rows[0].textContent).toContain('DEVELOPER_DASHBOARD.KEYS.EXPIRED');
    expect(rows[0].textContent).not.toContain('DEVELOPER_DASHBOARD.KEYS.EXPIRES');
    const expiring = rows[1].querySelector('[data-test="key-expiring"]') as HTMLElement;
    expect(expiring.classList).toContain('dev-dash__status--warning');
    expect(rows[1].textContent).toContain('DEVELOPER_DASHBOARD.KEYS.EXPIRES');
    const active = rows[2].querySelector('[data-test="key-active"]') as HTMLElement;
    expect(active.classList).toContain('dev-dash__status--success');
    expect(active.textContent).toContain('DEVELOPER_DASHBOARD.KEYS.STATUS.active');
  });

  it('lists at most three keys, counts the rest and links to create and manage them', () => {
    const keys = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
      id,
      name: `key-${id}`,
      maskedKey: 'm',
      isRevoked: false,
    }));
    const root = render({ ...emptyDashboard(), keys });
    const card = root.querySelector('[data-test="keys"]') as HTMLElement;
    expect(card.querySelectorAll('[data-test="key"]').length).toBe(3);
    expect(card.querySelector('[data-test="keys-more"]')?.textContent).toContain(
      'DEVELOPER_DASHBOARD.KEYS.MORE.other'
    );
    expect(links(card)).toEqual(['/account/api-keys', '/account/api-keys']);
    const head = card.querySelector('.dev-dash__card-head') as HTMLElement;
    expect(head.querySelector('[data-test="create-key"]')?.textContent).toContain(
      'DEVELOPER_DASHBOARD.KEYS.CREATE'
    );
    expect(head.querySelector('[data-test="create-key"]')?.className).toContain('ant-btn-primary');
    expect(head.querySelector('[data-test="manage-keys"]')?.textContent).toContain(
      'DEVELOPER_DASHBOARD.KEYS.MANAGE'
    );
    expect(card.querySelectorAll('[data-test="create-key"]').length).toBe(1);
    expect(card.querySelector('.dev-dash__card-foot')).toBeNull();
  });

  it('shows the description of each recent report on one dir=auto line', () => {
    const root = render({
      ...emptyDashboard(),
      recent_reports: [
        {
          id: 5,
          status: 'pending',
          description: 'The ayah text is missing a word',
          context_label: 'Al-Mulk, ayah 3',
          created_at: '2026-12-01T10:00:00Z',
          last_activity_at: '2026-12-02T10:00:00Z',
          comment_count: 0,
          awaiting_reply: false,
          asset: null,
        },
      ],
    });
    const line = root.querySelector('[data-test="report-summary"]') as HTMLElement;
    expect(line.getAttribute('dir')).toBe('auto');
    expect(line.textContent?.trim()).toBe('The ayah text is missing a word');
    expect(getComputedStyle(line).whiteSpace).toBe('nowrap');
  });

  it('falls back to the generic report title when a recent report has no asset or context', () => {
    const root = render({
      ...emptyDashboard(),
      recent_reports: [
        {
          id: 5,
          status: 'pending',
          description: '',
          context_label: '',
          created_at: '2026-12-01T10:00:00Z',
          last_activity_at: '2026-12-02T10:00:00Z',
          comment_count: 0,
          awaiting_reply: false,
          asset: null,
        },
      ],
    });
    const link = root.querySelector('[data-test="reports"] li a') as HTMLElement;
    expect(link.textContent?.trim()).toBe('DEVELOPER_DASHBOARD.REPORT_DETAIL.TITLE');
  });

  it('labels a report awaiting a reply like the reports list does', () => {
    const root = render({
      ...emptyDashboard(),
      recent_reports: [
        {
          id: 5,
          status: 'under_review',
          description: '',
          context_label: 'Al-Mulk, ayah 3',
          created_at: '2026-12-01T10:00:00Z',
          last_activity_at: '2026-12-02T10:00:00Z',
          comment_count: 1,
          awaiting_reply: true,
          asset: null,
        },
      ],
    });
    const reports = root.querySelector('[data-test="reports"]')?.textContent ?? '';
    expect(reports).toContain('DEVELOPER_DASHBOARD.REPORTS_PAGE.AWAITING');
  });

  it('hides the attention section when nothing needs attention', () => {
    const root = render(emptyDashboard());
    expect(root.querySelector('[data-test="attention"]')).toBeNull();
  });

  it('hides the checklist once every step is done', () => {
    const root = render({ ...emptyDashboard(), checklist: ALL_DONE });
    expect(root.querySelector('[data-test="checklist"]')).toBeNull();
  });

  it('links every unfinished checklist step to where to do it', () => {
    const root = render({
      ...emptyDashboard(),
      checklist: { ...ALL_DONE, has_api_key: false, installed_with_cli: false },
    });
    const checklist = root.querySelector('[data-test="checklist"]') as HTMLElement;
    expect(checklist.querySelectorAll('li').length).toBe(5);
    expect(links(checklist)).toEqual(['/account/api-keys', '/for-developers#try']);
  });

  it('sends publisher-host users to the public site for the CLI step', () => {
    dashboard.and.returnValue(
      of({ ...emptyDashboard(), checklist: { ...ALL_DONE, installed_with_cli: false } })
    );
    fixture = TestBed.createComponent(DeveloperDashboardPage);
    fixture.componentInstance.onPublisherHost.set(true);
    fixture.detectChanges();
    const checklist = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-test="checklist"]'
    ) as HTMLElement;
    expect(links(checklist)).toEqual([`${environment.SITE_URL}/for-developers#try`]);
  });

  it('tells a user with no failed requests so on the Statistics tab', () => {
    openTab('stats');
    const root = render(emptyDashboard());
    expect(root.textContent).toContain('DEVELOPER_DASHBOARD.FAILED.EMPTY');
  });

  it('teaches a brand-new user what to do next', () => {
    const root = render(emptyDashboard());
    const text = root.textContent ?? '';
    expect(text).toContain('DEVELOPER_DASHBOARD.ACCESS.EMPTY');
    expect(text).toContain('DEVELOPER_DASHBOARD.REPORTS.EMPTY');
    expect(text).toContain('DEVELOPER_DASHBOARD.KEYS.EMPTY');
    const hrefs = links(root.querySelector('[data-test="access"]') as HTMLElement);
    expect(hrefs).toContain('/gallery');
    expect(links(root.querySelector('[data-test="keys"]') as HTMLElement)).toContain(
      '/account/api-keys'
    );
  });

  it('shows the tiles from the counts', () => {
    openTab('stats');
    const root = render({
      ...emptyDashboard(),
      counts: { assets_with_access: 1206, pending_requests: 1, open_reports: 2, active_keys: 2 },
    });
    const tiles = root.querySelectorAll('[data-test="tiles"] .dev-dash__tile');
    expect(tiles.length).toBe(3);
    const text = root.querySelector('[data-test="tiles"]')?.textContent ?? '';
    expect(text).toContain('1,206');
    expect(text).not.toContain('DEVELOPER_DASHBOARD.TILES.CALLS');
  });

  it('lists the active keys with their last use', () => {
    const root = render({
      ...emptyDashboard(),
      keys: [
        { id: '1', name: 'prod-app', maskedKey: 'm', isRevoked: false },
        { id: '2', name: 'old', maskedKey: 'm', isRevoked: true },
      ],
    });
    const keys = root.querySelector('[data-test="keys"]')?.textContent ?? '';
    expect(keys).toContain('prod-app');
    expect(keys).toContain('DEVELOPER_DASHBOARD.KEYS.NEVER_USED');
    expect(keys).not.toContain('old');
  });

  it('shows the backend message once and retries', () => {
    openTab('stats');
    dashboard.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 500, error: { message: 'The dashboard is down' } })
      )
    );
    fixture = TestBed.createComponent(DeveloperDashboardPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const text = root.textContent ?? '';
    expect(text.split('The dashboard is down').length - 1).toBe(1);
    expect(root.querySelector('[data-test="tiles"]')).toBeNull();

    dashboard.and.returnValue(of(emptyDashboard()));
    (root.querySelector('[data-test="retry-stats"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('[data-test="tiles"]')).not.toBeNull();
    expect(dashboard).toHaveBeenCalledTimes(2);
  });

  describe('when the dashboard call fails', () => {
    function failDashboard(): HTMLElement {
      dashboard.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Down' } }))
      );
      fixture = TestBed.createComponent(DeveloperDashboardPage);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('keeps the tab bar and shows the error with a retry on Overview', () => {
      const root = failDashboard();
      expect(root.querySelector('.ant-tabs-nav')).not.toBeNull();
      expect(root.querySelector('[data-test="overview-error"]')?.textContent).toContain('Down');
      expect(root.querySelector('[data-test="retry"]')).not.toBeNull();
    });

    it('still shows the usage report on Statistics, with inline errors for the rest', () => {
      openTab('stats');
      const root = failDashboard();
      expect(root.querySelector('[data-test="usage"]')).not.toBeNull();
      expect(summary).toHaveBeenCalled();
      expect(root.querySelector('[data-test="tiles"]')).toBeNull();
      expect(root.querySelector('[data-test="tiles-error"]')?.textContent).toContain('Down');
      expect(root.querySelector('[data-test="failed-error"]')).not.toBeNull();
    });
  });

  describe('overview layout', () => {
    it('greets the user by name with their email and an edit-profile link', () => {
      const root = render(emptyDashboard());
      expect(root.querySelector('[data-test="greeting"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.GREETING'
      );
      expect(root.querySelector('[data-test="email"]')?.textContent?.trim()).toBe(
        'abdullah@example.com'
      );
      expect(root.querySelector('[data-test="edit-profile"]')?.getAttribute('href')).toBe(
        '/account/profile'
      );
    });

    it('groups the overview under three section headings, with h3 card titles', () => {
      const root = render(emptyDashboard());
      const sections = Array.from(root.querySelectorAll('h2.dev-dash__section-title')).map((h) =>
        h.textContent?.trim()
      );
      expect(sections).toEqual([
        'DEVELOPER_DASHBOARD.SECTIONS.WORK',
        'DEVELOPER_DASHBOARD.SECTIONS.DEVELOPER',
        'DEVELOPER_DASHBOARD.SECTIONS.SECURITY',
      ]);
      for (const card of ['access', 'reports', 'keys', 'agents']) {
        expect(root.querySelector(`[data-test="${card}"] h3`))
          .withContext(card)
          .not.toBeNull();
      }
      expect(root.querySelector('app-connected-apps')).not.toBeNull();
      expect(root.querySelectorAll('[data-test="security"] > li').length).toBe(4);
    });

    it('hides the agents card and widens the keys card when MCP is off', () => {
      listConnections.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const root = render(emptyDashboard());
      fixture.detectChanges();
      expect(root.querySelector('[data-test="agents"]')).toBeNull();
      expect(root.querySelector('[data-test="keys"]')?.classList).toContain('dev-dash__card--wide');
    });

    it('links each security row to its page', () => {
      const root = render(emptyDashboard());
      const row = (name: string) =>
        links(root.querySelector(`[data-test="security-${name}"]`) as HTMLElement);
      expect(row('password')).toEqual(['/account/password/change']);
      expect(row('2fa')).toEqual(['/account/2fa']);
      expect(row('passkeys')).toEqual(['/account/2fa/webauthn']);
      expect(row('sessions')).toEqual(['/account/sessions']);
      expect(root.querySelector('[data-test="security-providers"]')).toBeNull();
      expect(root.querySelector('[data-test="security-emails"]')).toBeNull();
    });

    it('signs out and asks the auth service to open the reset-by-email form', () => {
      const root = render(emptyDashboard());
      (root.querySelector('[data-test="reset-password"]') as HTMLButtonElement).click();
      expect(logout).toHaveBeenCalledOnceWith(undefined, '/account/password/reset');
    });

    it('finishes the sign-out when the page is left', () => {
      const pending = new Subject<void>();
      let completed = false;
      logout.and.returnValue(
        pending.asObservable().pipe(
          finalize(() => {
            completed = true;
          })
        )
      );
      const root = render(emptyDashboard());
      (root.querySelector('[data-test="reset-password"]') as HTMLButtonElement).click();
      fixture.destroy();
      expect(completed).toBeFalse();
      pending.next();
      pending.complete();
      expect(completed).toBeTrue();
    });

    it('shows the unknown hint, not 0 devices, when the sessions reply is unreadable', () => {
      getSessions.and.returnValue(of({ status: 200, data: { unexpected: true } }));
      render(emptyDashboard());
      expect(fixture.componentInstance.sessionCount()).toBeNull();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[data-test="sessions-status"]')
          ?.textContent
      ).toContain('DEVELOPER_DASHBOARD.SECURITY.SESSIONS_HINT');
    });

    it('counts zero for a recognised empty sessions list', () => {
      getSessions.and.returnValue(of({ status: 200, data: [] }));
      render(emptyDashboard());
      expect(fixture.componentInstance.sessionCount()).toBe(0);
    });

    it('says two-factor is off and offers to set it up', () => {
      const root = render(emptyDashboard());
      const status = root.querySelector('[data-test="2fa-status"]') as HTMLElement;
      expect(status.textContent).toContain('DEVELOPER_DASHBOARD.SECURITY.OFF');
      expect(status.querySelector('.dev-dash__dot')).not.toBeNull();
      expect(root.querySelector('[data-test="2fa-action"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.SECURITY.SET_UP'
      );
      expect(root.querySelector('[data-test="2fa-action"]')?.className).toContain(
        'ant-btn-primary'
      );
      expect(root.querySelector('[data-test="2fa-recommended"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.SECURITY.RECOMMENDED'
      );
    });

    it('says two-factor is on with an authenticator app and counts passkeys', () => {
      listAuthenticators.and.returnValue(
        of({
          status: 200,
          data: [
            { type: 'totp', created_at: '2026-12-01T00:00:00Z', last_used_at: null },
            { type: 'webauthn', id: 'p1', name: 'Laptop', created_at: '', last_used_at: null },
            { type: 'webauthn', id: 'p2', name: 'Phone', created_at: '', last_used_at: null },
          ],
        })
      );
      const root = render(emptyDashboard());
      const status = root.querySelector('[data-test="2fa-status"]') as HTMLElement;
      expect(status.textContent).toContain('DEVELOPER_DASHBOARD.SECURITY.ON');
      expect(status.classList).toContain('dev-dash__status--success');
      expect(root.querySelector('[data-test="2fa-action"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.SECURITY.MANAGE'
      );
      expect(root.querySelector('[data-test="2fa-action"]')?.className).not.toContain(
        'ant-btn-primary'
      );
      expect(root.querySelector('[data-test="2fa-recommended"]')).toBeNull();
      expect(root.querySelector('[data-test="passkeys-status"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.SECURITY.PASSKEYS_COUNT.other'
      );
    });

    it('counts the signed-in sessions', () => {
      getSessions.and.returnValue(
        of({ status: 200, data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] })
      );
      render(emptyDashboard());
      expect(fixture.componentInstance.sessionCount()).toBe(3);
      const text = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-test="sessions-status"]'
      )?.textContent;
      expect(text).toContain('DEVELOPER_DASHBOARD.SECURITY.SESSIONS_COUNT.other');
    });

    it('keeps every security action when the status calls fail, without a toast', () => {
      listAuthenticators.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      getSessions.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      const root = render(emptyDashboard());
      expect(root.querySelector('[data-test="2fa-status"]')).toBeNull();
      expect(root.querySelector('[data-test="sessions-status"]')?.textContent).toContain(
        'DEVELOPER_DASHBOARD.SECURITY.SESSIONS_HINT'
      );
      expect(links(root.querySelector('[data-test="security"]') as HTMLElement).length).toBe(4);
      expect(root.querySelector('[data-test="access"]')).not.toBeNull();
      expect(message.error).not.toHaveBeenCalled();
    });

    it('asks for the security statuses once, not again on tab switches', async () => {
      render(emptyDashboard());
      // The tab set marks a tab as opened in a microtask; only then is its content kept.
      await fixture.whenStable();
      openTab('stats');
      fixture.detectChanges();
      await fixture.whenStable();
      openTab(null);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(listAuthenticators).toHaveBeenCalledTimes(1);
      expect(getSessions).toHaveBeenCalledTimes(1);
      expect(listConnections).toHaveBeenCalledTimes(1);
    });
  });

  describe('tabs', () => {
    it('opens on the overview and makes no usage request until Statistics opens', () => {
      const root = render(emptyDashboard());
      expect(root.querySelector('[data-test="attention"], [data-test="access"]')).not.toBeNull();
      expect(root.querySelector('[data-test="tiles"]')).toBeNull();
      expect(root.querySelector('app-usage-dashboard')).toBeNull();
      expect(summary).not.toHaveBeenCalled();
      expect(timeseries).not.toHaveBeenCalled();
      expect(breakdown).not.toHaveBeenCalled();
      expect(dashboard).toHaveBeenCalledTimes(1);
    });

    it('opens Statistics from ?tab=stats and keeps the report when the tab is shown again', async () => {
      openTab('stats');
      const root = render(emptyDashboard());
      // The tab set marks a tab as opened in a microtask; only then is its content kept.
      await fixture.whenStable();
      expect(root.querySelector('[data-test="tiles"]')).not.toBeNull();
      expect(root.querySelector('[data-test="access"]')).toBeNull();
      expect(summary).toHaveBeenCalledTimes(1);
      const report = root.querySelector('app-usage-dashboard');
      openTab(null);
      fixture.detectChanges();
      await fixture.whenStable();
      openTab('stats');
      fixture.detectChanges();
      await fixture.whenStable();
      // Shown again on the same (empty) URL view: the same report, nothing reloads.
      expect(root.querySelector('app-usage-dashboard')).toBe(report);
      expect(summary).toHaveBeenCalledTimes(1);
      expect(timeseries).toHaveBeenCalledTimes(1);
    });

    it('applies usage filters from the URL next to tab=stats', () => {
      queryParams.next(convertToParamMap({ tab: 'stats', range: '7d', channel: 'web' }));
      render(emptyDashboard());
      const filters = summary.calls.mostRecent().args[1];
      expect(filters.channel).toBe('web');
      const days = (Date.parse(filters.end_date) - Date.parse(filters.start_date)) / 86_400_000 + 1;
      expect(days).toBe(7);
    });

    it('loads usage when Statistics is first opened later', () => {
      render(emptyDashboard());
      openTab('stats');
      fixture.detectChanges();
      expect(summary).toHaveBeenCalledTimes(1);
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[data-test="tiles"]')
      ).not.toBeNull();
    });

    it('falls back to the overview for an unknown tab', () => {
      openTab('nope');
      const root = render(emptyDashboard());
      expect(root.querySelector('[data-test="tiles"]')).toBeNull();
      expect(summary).not.toHaveBeenCalled();
    });

    it('puts the tab in the URL, none for the overview, and leaves the usage filters alone', () => {
      const root = render(emptyDashboard());
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const tabs = root.querySelectorAll<HTMLElement>('[role="tab"]');
      expect(tabs.length).toBe(2);
      fixture.componentInstance.onTabChange(1);
      expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ tab: 'stats' });
      expect(navigate.calls.mostRecent().args[1]?.queryParamsHandling).toBe('merge');
      openTab('stats');
      fixture.detectChanges();
      fixture.componentInstance.onTabChange(0);
      expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ tab: null });
      expect(navigate.calls.mostRecent().args[1]?.queryParamsHandling).toBe('merge');
    });

    it('ignores usage filters while on the overview and applies them when Statistics opens', async () => {
      queryParams.next(convertToParamMap({ range: '7d', channel: 'web' }));
      render(emptyDashboard());
      expect(summary).not.toHaveBeenCalled();
      queryParams.next(convertToParamMap({ tab: 'stats', range: '7d', channel: 'web' }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(summary).toHaveBeenCalledTimes(1);
      expect(summary.calls.mostRecent().args[1].channel).toBe('web');
    });
  });
});
