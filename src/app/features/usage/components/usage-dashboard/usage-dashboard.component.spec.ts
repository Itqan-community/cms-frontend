import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import {
  UsageBreakdown,
  UsageCohorts,
  UsageFirstSeen,
  UsageListeners,
  UsageRecitationCoverage,
  UsageSearchTerms,
  UsageSummary,
  UsageTimeseries,
} from '../../models/usage.models';
import { UsageApiService } from '../../services/usage-api.service';
import { UsageChartComponent } from '../usage-chart/usage-chart.component';
import { UsageDashboardComponent } from './usage-dashboard.component';

const metric = (value: number, previous = 0, change: number | null = null) => ({
  value,
  previous,
  change,
});

const SUMMARY: UsageSummary = {
  period: { start_date: '2026-10-12', end_date: '2026-10-18' },
  previous_period: { start_date: '2026-10-05', end_date: '2026-10-11' },
  metrics: {
    plays: metric(1500, 1000, 0.5),
    downloads: metric(4),
    installs: metric(2),
    updates: metric(1),
    usage: metric(1600),
    api_calls: metric(9),
    public_api_calls: metric(7),
    requests: metric(40),
    bytes: metric(10),
    unique_listeners: metric(80),
    unique_downloaders: metric(3),
    unique_end_users: metric(0),
    views: metric(1),
    listening_seconds: metric(9000),
  },
  integrating_apps: metric(3),
  unidentified_apps: true,
  latest_version_share: null,
  uniques_basis: 'events',
  definitions: { plays: 'A play is…' },
  disclaimers: [{ code: 'lower_bound', text: 'Counts are lower bounds.' }],
  data_updated_at: '2026-10-18T10:00:00Z',
};
const TIMESERIES: UsageTimeseries = {
  metric: 'plays',
  granularity: 'day',
  partial_buckets: [],
  series: [{ key: 'all', label: null, points: [{ t: '2026-10-12', value: 3 }] }],
  previous: null,
  data_updated_at: null,
};
const BREAKDOWN: UsageBreakdown = {
  metric: 'plays',
  by: 'country',
  items: [{ key: 'SA', label: null, value: 5, previous: null }],
  other: 0,
  total: 5,
  data_updated_at: null,
};

const LISTENERS: UsageListeners = {
  granularity: 'day',
  partial_buckets: [],
  points: [{ t: '2026-10-12', new: 2, returning: 1, cumulative: 5 }],
  clamped_start: null,
  data_updated_at: null,
};
const COHORTS: UsageCohorts = { cohorts: [], clamped_start: null, data_updated_at: null };
const FIRST_SEEN: UsageFirstSeen = {
  by: 'country',
  items: [],
  clamped_start: null,
  data_updated_at: null,
};
const SEARCH_TERMS: UsageSearchTerms = { items: [] };
const COVERAGE: UsageRecitationCoverage = { items: [], demand_days: 90, data_updated_at: null };

describe('UsageDashboardComponent', () => {
  let fixture: ComponentFixture<UsageDashboardComponent>;
  let api: jasmine.SpyObj<UsageApiService>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: jasmine.SpyObj<Router>;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    api = jasmine.createSpyObj<UsageApiService>('UsageApiService', [
      'summary',
      'timeseries',
      'breakdown',
      'exportCsv',
      'listeners',
      'cohorts',
      'firstSeen',
      'searchTerms',
      'recitationCoverage',
      'cliVersions',
      'accessRequests',
    ]);
    api.listeners.and.returnValue(of(LISTENERS));
    api.cohorts.and.returnValue(of(COHORTS));
    api.firstSeen.and.returnValue(of(FIRST_SEEN));
    api.searchTerms.and.returnValue(of(SEARCH_TERMS));
    api.recitationCoverage.and.returnValue(of(COVERAGE));
    api.summary.and.returnValue(of(SUMMARY));
    api.timeseries.and.returnValue(of(TIMESERIES));
    api.breakdown.and.returnValue(of(BREAKDOWN));
    api.exportCsv.and.returnValue(of(new Blob(['period\n'])));
    api.cliVersions.and.returnValue(of({ items: [], data_updated_at: null }));
    api.accessRequests.and.returnValue(
      of({
        total: { value: 0, previous: 0, change: null },
        statuses: { pending: 0, approved: 0, rejected: 0 },
        granularity: 'day',
        partial_buckets: [],
        points: [],
        assets: [],
      })
    );
    queryParams = new BehaviorSubject(convertToParamMap({ range: '7d', channel: 'cli' }));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));

    await TestBed.configureTestingModule({
      imports: [UsageDashboardComponent, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        { provide: UsageApiService, useValue: api },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams.asObservable() } },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(UsageDashboardComponent);
    fixture.componentRef.setInput('scope', 'publisher');
  });

  it('loads every report with the filters from the URL', () => {
    fixture.detectChanges();

    const [scope, filters] = api.summary.calls.mostRecent().args;
    expect(scope).toBe('publisher');
    expect(filters.channel).toBe('cli');
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('usage');
    expect(api.breakdown.calls.count()).toBe(5);
  });

  it('opens a category from the URL on the default metric of that category', () => {
    queryParams.next(convertToParamMap({ range: '7d', category: 'text' }));
    fixture.detectChanges();

    expect(api.summary.calls.mostRecent().args[1].category).toBe('text');
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('installs');
  });

  it('renders headline values with their change, the disclaimers and the update time', () => {
    fixture.detectChanges();

    expect(text()).toContain('1.5K');
    expect(text()).toContain('+50%');
    expect(text()).toContain('Counts are lower bounds.');
    expect(text()).toContain('USAGE.LAST_UPDATED');
  });

  it('writes filter changes to the URL, which reloads the reports', () => {
    fixture.detectChanges();

    fixture.componentInstance.setMetric('downloads');

    const extras = router.navigate.calls.mostRecent().args[1];
    expect(extras?.queryParams?.['metric']).toBe('downloads');
    queryParams.next(convertToParamMap({ range: '7d', metric: 'downloads' }));
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('downloads');
  });

  it('offers the bucket sizes of the range and writes the picked one to the URL', () => {
    queryParams.next(convertToParamMap({ range: '12m' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.granularityChoices().map((choice) => choice.value)).toEqual([
      'week',
      'month',
    ]);
    expect(api.timeseries.calls.mostRecent().args[2].granularity).toBe('week');

    fixture.componentInstance.setGranularity('month');

    const extras = router.navigate.calls.mostRecent().args[1];
    expect(extras?.queryParams?.['granularity']).toBe('month');
  });

  it('reloads only the trend when the URL changes the granularity alone', () => {
    queryParams.next(convertToParamMap({ range: '30d' }));
    fixture.detectChanges();
    const summaries = api.summary.calls.count();
    const breakdowns = api.breakdown.calls.count();

    queryParams.next(convertToParamMap({ range: '30d', granularity: 'week' }));

    expect(api.timeseries.calls.mostRecent().args[2].granularity).toBe('week');
    expect(api.summary.calls.count()).toBe(summaries);
    expect(api.breakdown.calls.count()).toBe(breakdowns);
  });

  it('drops a picked granularity the new range does not offer', () => {
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();
    fixture.componentInstance.setPreset('90d');
    fixture.componentInstance.setGranularity('day');

    fixture.componentInstance.setPreset('12m');

    expect(fixture.componentInstance.state().granularity).toBeNull();
    expect(api.timeseries.calls.mostRecent().args[2].granularity).toBe('week');
  });

  it('labels weekly buckets and flags the partial ones in the table rows', () => {
    api.timeseries.and.returnValue(
      of({
        ...TIMESERIES,
        granularity: 'week',
        partial_buckets: ['2026-09-14'],
        series: [
          {
            key: 'all',
            label: null,
            points: [
              { t: '2026-09-14', value: 1 },
              { t: '2026-09-21', value: 2 },
            ],
          },
        ],
      })
    );
    queryParams.next(convertToParamMap({ range: '30d', granularity: 'week' }));
    fixture.detectChanges();

    const rows = fixture.componentInstance.trendRows().map((row) => row.label);
    expect(rows[0]).toContain('USAGE.GRANULARITY.WEEK_OF');
    expect(rows[0]).toContain('USAGE.GRANULARITY.PARTIAL_WEEK');
    expect(rows[1]).not.toContain('PARTIAL');
    expect(fixture.componentInstance.trendHint()).toBe('USAGE.GRANULARITY.WEEK_HINT');
  });

  it('keeps the same filters object when only the metric changes', () => {
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();
    const before = fixture.componentInstance.filters();

    fixture.componentInstance.setMetric('downloads');

    expect(fixture.componentInstance.filters()).toBe(before);
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('downloads');
  });

  it('keeps state locally when not synced to the URL', () => {
    fixture.componentRef.setInput('syncUrl', false);
    fixture.componentRef.setInput('assetId', 7);
    fixture.componentRef.setInput('category', 'text');
    fixture.detectChanges();

    expect(api.summary.calls.mostRecent().args[1].asset_id).toBe(7);
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('installs');
    // The surah panel always shows public API calls; the text reports load for the asset.
    const surah = api.breakdown.calls.allArgs().find((args) => args[2].by === 'surah');
    expect(surah?.[2].metric).toBe('public_api_calls');
    expect(api.cliVersions.calls.mostRecent().args[1].asset_id).toBe(7);

    fixture.componentInstance.setPreset('90d');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(api.summary.calls.count()).toBe(2);
  });

  it('keeps every app in the developer app filter after one is selected', () => {
    const item = (key: string, label: string) => ({ key, label, value: 5, previous: null });
    api.breakdown.and.callFake((_scope, filters, params) =>
      of({
        ...BREAKDOWN,
        by: params.by,
        items:
          params.by !== 'app'
            ? []
            : filters.app
              ? [item(String(filters.app), `App ${filters.app}`)]
              : [item('1', 'App 1'), item('2', 'App 2')],
      })
    );
    fixture.componentRef.setInput('scope', 'developer');
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();

    fixture.componentInstance.setFilter('app', 1);

    expect(fixture.componentInstance.appOptions().map((app) => app.name)).toEqual([
      'App 1',
      'App 2',
    ]);
  });

  it('developer panels rank plays for reciters and surahs and survive empty or floored data', () => {
    api.breakdown.and.callFake((_scope, _filters, params) =>
      of({
        ...BREAKDOWN,
        metric: params.metric,
        by: params.by,
        items:
          params.by === 'country'
            ? [
                { key: 'SA', label: null, value: 12, previous: null },
                { key: 'EG', label: null, value: '<3', previous: null },
              ]
            : params.by === 'asset'
              ? [
                  { key: '', label: null, value: 900, previous: null },
                  { key: '4', label: 'Warsh', value: 7, previous: null },
                ]
              : [],
      })
    );
    fixture.componentRef.setInput('scope', 'developer');
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();

    const metricFor = (by: string) =>
      api.breakdown.calls.allArgs().find((args) => args[2].by === by)?.[2].metric;
    expect(metricFor('reciter')).toBe('plays');
    expect(metricFor('surah')).toBe('plays');
    expect(metricFor('asset')).toBe('usage');
    expect(metricFor('app')).toBe('api_calls');
    const views = fixture.componentInstance.panels();
    expect(views.length).toBe(9);
    const asset = views.find((view) => view.panel.by === 'asset')!;
    expect(asset.rows.map((row) => row.label)).toEqual(['Warsh']);
    const country = views.find((view) => view.panel.by === 'country')!;
    expect(country.rows.map((row) => row.value)).toEqual(['12', '<3']);
    expect(views.filter((view) => !view.state.data?.items.length).length).toBe(7);
    expect(fixture.nativeElement.querySelectorAll('app-usage-chart').length).toBe(10);
  });

  it('shows the empty state for an asset panel whose only row is unattributed', () => {
    api.breakdown.and.callFake((_scope, _filters, params) =>
      of({
        ...BREAKDOWN,
        by: params.by,
        items: params.by === 'asset' ? [{ key: '', label: null, value: 900, previous: null }] : [],
      })
    );
    fixture.componentRef.setInput('scope', 'developer');
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();

    const index = fixture.componentInstance.panels().findIndex((view) => view.panel.by === 'asset');
    const charts = fixture.debugElement.queryAll(By.directive(UsageChartComponent));
    const asset = charts.find((chart) =>
      (chart.nativeElement as HTMLElement).textContent?.includes('USAGE.DEVELOPER_ASSET_PANEL')
    )!;
    expect(index).toBeGreaterThanOrEqual(0);
    expect((asset.componentInstance as UsageChartComponent).empty()).toBeTrue();
  });

  it('exports the CSV for the current filters', () => {
    fixture.detectChanges();
    spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
    spyOn(URL, 'revokeObjectURL');

    fixture.componentInstance.exportCsv();

    expect(api.exportCsv).toHaveBeenCalledWith(
      'publisher',
      jasmine.objectContaining({ channel: 'cli' })
    );
  });

  it('shows an error state with retry when the summary fails', () => {
    api.summary.and.returnValue(throwError(() => new Error('boom')));
    fixture.detectChanges();

    expect(text()).toContain('USAGE.LOAD_ERROR');
  });

  it('shows the recitation reports, filters and listening hours for a fixed recitation category', () => {
    fixture.componentRef.setInput('category', 'recitation');
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();

    expect(api.summary.calls.mostRecent().args[1].category).toBe('recitation');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-recitation-insights')).not.toBeNull();
    expect(element.querySelector('app-recitation-catalog')).not.toBeNull();
    // 9000 seconds of listening are shown as 2.5 hours.
    expect(text()).toContain('2.5');
    const dimensions = api.breakdown.calls.allArgs().map(([, , options]) => options.by);
    expect(dimensions).toContain('reciter');
    expect(dimensions).toContain('riwayah');
  });

  it('clears the reciter and riwayah filters when the category changes', () => {
    fixture.componentRef.setInput('syncUrl', false);
    fixture.detectChanges();
    fixture.componentInstance.setFilter('category', 'recitation');
    fixture.componentInstance.setFilter('reciter_id', 4);

    fixture.componentInstance.setFilter('category', 'text');

    const filters = api.summary.calls.mostRecent().args[1];
    expect(filters.category).toBe('text');
    expect(filters.reciter_id).toBeNull();
  });

  it('does not show the recitation reports on other dashboards', () => {
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-recitation-insights')
    ).toBeNull();
    expect(api.listeners).not.toHaveBeenCalled();
  });

  it('compares with the same dates a year earlier in a second request', () => {
    queryParams.next(
      convertToParamMap({
        range: 'custom',
        start: '2026-10-01',
        end: '2026-10-07',
        compare: 'year',
      })
    );
    fixture.detectChanges();

    const [current, year] = api.timeseries.calls.allArgs().slice(-2);
    expect(current[2].compare).toBeFalse();
    expect(year[1]).toEqual(
      jasmine.objectContaining({ start_date: '2025-10-01', end_date: '2025-10-07' })
    );
  });

  it('replaces the URL entry instead of adding one per change', () => {
    fixture.detectChanges();

    fixture.componentInstance.setMetric('downloads');

    expect(router.navigate.calls.mostRecent().args[1]?.replaceUrl).toBeTrue();
  });

  it('a hidden dashboard does not load and ignores the URL until it is shown', () => {
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    queryParams.next(convertToParamMap({ range: '7d', metric: 'downloads' }));
    expect(api.summary).not.toHaveBeenCalled();

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    expect(api.summary).toHaveBeenCalledTimes(1);
    expect(api.timeseries.calls.mostRecent().args[2].metric).toBe('downloads');
  });

  it('ignores the URL change that switches tabs', () => {
    fixture.detectChanges();
    const summaries = api.summary.calls.count();

    queryParams.next(convertToParamMap({ range: '7d', tab: 'text' }));

    expect(api.summary.calls.count()).toBe(summaries);
  });

  it('shown again, writes its own view back to the URL with the shared range', () => {
    queryParams.next(convertToParamMap({ range: '7d', metric: 'downloads', split: 'country' }));
    fixture.detectChanges();
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    queryParams.next(convertToParamMap({ range: '90d', tab: 'text' }));
    router.navigate.calls.reset();

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    expect(router.navigate.calls.mostRecent().args[1]?.queryParams).toEqual(
      jasmine.objectContaining({ range: '90d', metric: 'downloads', split: 'country' })
    );
  });

  it('does not reload when the URL shows the view it already has', () => {
    queryParams.next(convertToParamMap({ range: '7d', metric: 'downloads' }));
    fixture.detectChanges();
    const summaries = api.summary.calls.count();

    queryParams.next(convertToParamMap({ range: '7d', metric: 'downloads', publisher: '3' }));

    expect(api.summary.calls.count()).toBe(summaries);
  });

  it('keeps the Hijri axis labels in the URL without reloading the reports', () => {
    fixture.detectChanges();
    const summaries = api.summary.calls.count();

    fixture.componentInstance.setCalendar('hijri');
    expect(router.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ calendar: 'hijri' });
    queryParams.next(convertToParamMap({ range: '7d', channel: 'cli', calendar: 'hijri' }));

    expect(fixture.componentInstance.hijri()).toBeTrue();
    expect(api.summary.calls.count()).toBe(summaries);

    fixture.componentInstance.setMetric('downloads');
    expect(router.navigate.calls.mostRecent().args[1]?.queryParams?.['calendar']).toBe('hijri');

    fixture.componentInstance.setCalendar('gregorian');
    expect(router.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ calendar: null });
  });
});
