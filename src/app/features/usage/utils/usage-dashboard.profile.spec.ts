import { dashboardProfile, itemLabel } from './usage-dashboard.profile';

describe('dashboardProfile', () => {
  it('portal dashboards lead with usage from every channel and offer category filters and export', () => {
    const profile = dashboardProfile('publisher', null, null);
    expect(profile.defaultMetric).toBe('usage');
    expect(profile.headline[0]).toBe('usage');
    expect(profile.metrics).toContain('plays');
    expect(profile.headline).toContain('integrating_apps');
    expect(profile.showCategoryFilter).toBeTrue();
    expect(profile.showExport).toBeTrue();
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'channel',
      'platform',
      'country',
      'asset',
      'app',
    ]);
  });

  it('recitation assets show listeners, surahs and the hour-of-week heatmap', () => {
    const profile = dashboardProfile('publisher', 'recitation', 7);
    expect(profile.headline).toEqual([
      'plays',
      'unique_listeners',
      'listening_seconds',
      'integrating_apps',
    ]);
    expect(profile.recitation).toBeTrue();
    expect(profile.showReciterFilters).toBeFalse();
    expect(profile.panels.map((panel) => panel.by)).toContain('surah');
    expect(profile.panels.find((panel) => panel.by === 'hour_of_week')?.chart).toBe('heatmap');
    expect(profile.showCategoryFilter).toBeFalse();
  });

  it('the recitation overview adds reciter filters, top reciters and the recitation reports', () => {
    const profile = dashboardProfile('admin', 'recitation', null);
    expect(profile.recitation).toBeTrue();
    expect(profile.showReciterFilters).toBeTrue();
    expect(profile.splits).toContain('riwayah');
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'reciter',
      'surah',
      'asset',
      'country',
      'app',
      'platform',
    ]);
  });

  it('developers never get the recitation overview', () => {
    const profile = dashboardProfile('developer', 'recitation', null);
    expect(profile.recitation).toBeFalse();
    expect(profile.defaultMetric).toBe('api_calls');
  });

  it('text assets lead with CLI installs and updates and show public API calls per surah', () => {
    const profile = dashboardProfile('admin', 'text', 7);
    expect(profile.text).toBeTrue();
    expect(profile.defaultMetric).toBe('installs');
    expect(profile.headline).toEqual([
      'installs',
      'updates',
      'public_api_calls',
      'views',
      'integrating_apps',
      'latest_version_share',
    ]);
    expect(profile.metrics).not.toContain('plays');
    const surah = profile.panels.find((panel) => panel.by === 'surah');
    expect(surah?.metric).toBe('public_api_calls');
    expect(surah?.limit).toBe(114);
    expect(profile.splits).toContain('app');
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'surah',
      'version',
      'app',
      'channel',
      'country',
    ]);
  });

  it('the text-asset overview ranks assets and keeps the text reports, but not for developers', () => {
    const profile = dashboardProfile('publisher', 'text', null);
    expect(profile.text).toBeTrue();
    expect(profile.recitation).toBeFalse();
    expect(profile.splits).toContain('asset');
    expect(profile.splits).toContain('app');
    expect(profile.headline).toContain('integrating_apps');
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'asset',
      'surah',
      'app',
      'language',
      'country',
    ]);
    expect(dashboardProfile('developer', 'text', null).text).toBeFalse();
  });

  it('linguistic and tajweed assets keep the file dashboard with versions and languages', () => {
    const profile = dashboardProfile('admin', 'linguistic', 7);
    expect(profile.text).toBeFalse();
    expect(profile.defaultMetric).toBe('downloads');
    expect(profile.headline).toContain('updates');
    expect(profile.headline).toContain('integrating_apps');
    expect(profile.splits).toContain('app');
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'version',
      'language',
      'app',
      'channel',
      'country',
    ]);
  });

  it('other assets show platforms instead of languages', () => {
    const profile = dashboardProfile('publisher', 'mushaf', 7);
    expect(profile.panels.map((panel) => panel.by)).toEqual([
      'version',
      'channel',
      'platform',
      'country',
    ]);
  });

  it('developers see which assets, where and how their apps are used, without export', () => {
    const profile = dashboardProfile('developer', null, null);
    expect(profile.defaultMetric).toBe('api_calls');
    expect(profile.headline).toEqual([
      'api_calls',
      'plays',
      'downloads',
      'installs',
      'unique_end_users',
      'unique_listeners',
    ]);
    expect(profile.splits).toEqual(['app', 'channel', 'platform', 'country', 'asset', 'endpoint']);
    expect(profile.showAppFilter).toBeTrue();
    expect(profile.showExport).toBeFalse();
    expect(profile.showCategoryFilter).toBeFalse();
    expect(profile.panels.map((panel) => [panel.by, panel.chart])).toEqual([
      ['asset', 'bar'],
      ['country', 'bar'],
      ['channel', 'donut'],
      ['platform', 'donut'],
      ['app', 'bar'],
      ['endpoint', 'bar'],
      ['reciter', 'bar'],
      ['surah', 'bar'],
      ['hour_of_week', 'heatmap'],
    ]);
    // Assets, reciters and surahs rank a fixed metric whatever the trend shows; the rest follow the trend's metric.
    const fixed = profile.panels.filter((panel) => panel.metric).map((panel) => panel.by);
    expect(fixed).toEqual(['asset', 'reciter', 'surah']);
    expect(profile.panels.find((panel) => panel.by === 'surah')?.limit).toBe(10);
    // API calls carry no asset: the asset panel ranks all use and drops the unattributed row.
    const assets = profile.panels.find((panel) => panel.by === 'asset');
    expect(assets?.metric).toBe('usage');
    expect(assets?.skipUnattributed).toBeTrue();
    expect(assets?.titleKey).toBe('USAGE.DEVELOPER_ASSET_PANEL');
    expect(
      dashboardProfile('publisher', null, null).panels.some((p) => p.skipUnattributed)
    ).toBeFalse();
  });
});

describe('itemLabel', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key;

  it('labels the folded rest, empty keys and API labels', () => {
    expect(itemLabel('country', '__other__', null, t, 'en')).toBe('USAGE.OTHER');
    expect(itemLabel('app', '', null, t, 'en')).toBe('USAGE.NO_APP');
    expect(itemLabel('country', '', null, t, 'en')).toBe('USAGE.UNKNOWN');
    expect(itemLabel('asset', '7', 'Mushaf', t, 'en')).toBe('Mushaf');
  });

  it('names countries and languages with Intl and translates channels and surahs', () => {
    expect(itemLabel('country', 'SA', null, t, 'en')).toBe('Saudi Arabia');
    expect(itemLabel('country', 'XX', null, t, 'en')).toBe('USAGE.UNKNOWN');
    expect(itemLabel('language', 'ar', null, t, 'en')).toBe('Arabic');
    expect(itemLabel('channel', 'cli', null, t, 'en')).toBe('USAGE.CHANNELS.cli');
    expect(itemLabel('surah', '2', null, t, 'en')).toBe('2. Al-Baqarah');
    expect(itemLabel('surah', '18', null, t, 'ar')).toBe('18. الكهف');
  });
});
