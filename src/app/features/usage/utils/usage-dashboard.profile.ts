import { surahLabel } from '../../admin/models/quran-metadata';
import { USAGE_OTHER_KEY, UsageDimension, UsageMetric, UsageScope } from '../models/usage.models';

/** Headline cards: a metric, the integrating apps or the share of the current version. */
export type UsageHeadline = UsageMetric | 'integrating_apps' | 'latest_version_share';

export interface UsagePanel {
  by: UsageDimension;
  chart: 'donut' | 'bar' | 'heatmap';
  limit: number;
  /** A fixed metric; by default the panel follows the metric picked for the trend. */
  metric?: UsageMetric;
  /** Translation key of the title; by default `USAGE.PANELS.<by>`. */
  titleKey?: string;
  /** Leave out the row of traffic that carries no value for this dimension (e.g. no asset). */
  skipUnattributed?: boolean;
}

/** What a dashboard shows for a scope and (on asset pages) an asset category (spec §8 headlines). */
export interface DashboardProfile {
  headline: UsageHeadline[];
  metrics: UsageMetric[];
  defaultMetric: UsageMetric;
  splits: UsageDimension[];
  panels: UsagePanel[];
  showCategoryFilter: boolean;
  showAppFilter: boolean;
  showExport: boolean;
  /** Recitation reports: listener growth, cohorts, spread, funnel (and catalog sections). */
  recitation: boolean;
  /** Reciter and riwayah filters (recitation overview). */
  showReciterFilters: boolean;
  /** Text-asset reports: CLI installs and updates per version, access requests. */
  text: boolean;
}

const TEXT_CATEGORIES = new Set(['text', 'linguistic', 'tajweed']);
const ALL_METRICS: UsageMetric[] = [
  'usage',
  'plays',
  'downloads',
  'installs',
  'updates',
  'api_calls',
  'views',
  'requests',
  'bytes',
  'unique_listeners',
  'unique_downloaders',
  'unique_end_users',
  'listening_seconds',
];
const FILE_METRICS: UsageMetric[] = [
  'downloads',
  'installs',
  'updates',
  'unique_downloaders',
  'api_calls',
  'requests',
  'bytes',
];
const FILE_HEADLINE: UsageHeadline[] = [
  'downloads',
  'installs',
  'updates',
  'unique_downloaders',
  'latest_version_share',
];

const bar = (by: UsageDimension, limit = 10): UsagePanel => ({ by, chart: 'bar', limit });
const donut = (by: UsageDimension): UsagePanel => ({ by, chart: 'donut', limit: 10 });

/** Text assets have no plays: CLI installs and updates, public API calls and gallery views. */
const TEXT_METRICS: UsageMetric[] = [
  'installs',
  'updates',
  'public_api_calls',
  'views',
  'downloads',
  'usage',
];
const TEXT_HEADLINE: UsageHeadline[] = ['installs', 'updates', 'public_api_calls', 'views'];
/** Public API calls per surah, whatever metric the trend shows. */
const TEXT_SURAH_PANEL: UsagePanel = {
  by: 'surah',
  chart: 'bar',
  limit: 114,
  metric: 'public_api_calls',
  titleKey: 'USAGE.TEXT.SURAH_PANEL',
};

export function dashboardProfile(
  scope: UsageScope,
  category: string | null | undefined,
  assetId: number | null | undefined
): DashboardProfile {
  const base = {
    showCategoryFilter: false,
    showAppFilter: false,
    showExport: scope !== 'developer',
    recitation: false,
    showReciterFilters: false,
    text: false,
  };
  if (assetId != null) {
    if (category === 'text') {
      return {
        ...base,
        text: true,
        headline: [...TEXT_HEADLINE, 'integrating_apps', 'latest_version_share'],
        metrics: TEXT_METRICS,
        defaultMetric: 'installs',
        splits: ['version', 'language', 'channel', 'country', 'app'],
        panels: [TEXT_SURAH_PANEL, bar('version'), bar('app'), donut('channel'), bar('country')],
      };
    }
    if (category === 'recitation') {
      return {
        ...base,
        recitation: true,
        headline: ['plays', 'unique_listeners', 'listening_seconds', 'integrating_apps'],
        metrics: [
          'plays',
          'unique_listeners',
          'listening_seconds',
          'api_calls',
          'requests',
          'bytes',
        ],
        defaultMetric: 'plays',
        splits: ['channel', 'platform', 'country', 'app'],
        panels: [
          bar('surah', 114),
          { by: 'hour_of_week', chart: 'heatmap', limit: 168 },
          bar('app'),
          bar('country'),
          donut('platform'),
        ],
      };
    }
    const text = TEXT_CATEGORIES.has(category ?? '');
    return {
      ...base,
      headline: text ? [...FILE_HEADLINE, 'integrating_apps'] : FILE_HEADLINE,
      metrics: FILE_METRICS,
      defaultMetric: 'downloads',
      splits: text
        ? ['version', 'language', 'channel', 'country', 'app']
        : ['version', 'channel', 'platform', 'country'],
      panels: text
        ? [bar('version'), donut('language'), bar('app'), donut('channel'), bar('country')]
        : [bar('version'), donut('channel'), donut('platform'), bar('country')],
    };
  }
  if (category === 'recitation' && scope !== 'developer') {
    return {
      ...base,
      showCategoryFilter: true,
      recitation: true,
      showReciterFilters: true,
      headline: ['plays', 'unique_listeners', 'listening_seconds', 'integrating_apps'],
      metrics: ['plays', 'unique_listeners', 'listening_seconds', 'api_calls', 'requests', 'bytes'],
      defaultMetric: 'plays',
      splits: ['reciter', 'riwayah', 'asset', 'channel', 'platform', 'country', 'app'],
      panels: [
        bar('reciter'),
        bar('surah', 20),
        bar('asset'),
        bar('country'),
        bar('app'),
        donut('platform'),
      ],
    };
  }
  if (category === 'text' && scope !== 'developer') {
    return {
      ...base,
      showCategoryFilter: true,
      text: true,
      headline: [...TEXT_HEADLINE, 'integrating_apps'],
      metrics: TEXT_METRICS,
      defaultMetric: 'installs',
      splits: ['asset', 'version', 'language', 'channel', 'country', 'app'],
      panels: [bar('asset'), TEXT_SURAH_PANEL, bar('app'), donut('language'), bar('country')],
    };
  }
  if (scope === 'developer') {
    return {
      ...base,
      showAppFilter: true,
      headline: [
        'api_calls',
        'plays',
        'downloads',
        'installs',
        'unique_end_users',
        'unique_listeners',
      ],
      metrics: [
        'api_calls',
        'plays',
        'downloads',
        'installs',
        'requests',
        'bytes',
        'unique_end_users',
        'unique_listeners',
      ],
      defaultMetric: 'api_calls',
      splits: ['app', 'channel', 'platform', 'country', 'asset', 'endpoint'],
      // Which assets, where, and how their users reach them; reciters and surahs count plays.
      panels: [
        // API calls carry no asset, so rank assets by every use of them instead of the trend metric.
        {
          ...bar('asset'),
          metric: 'usage',
          titleKey: 'USAGE.DEVELOPER_ASSET_PANEL',
          skipUnattributed: true,
        },
        bar('country'),
        donut('channel'),
        donut('platform'),
        bar('app'),
        bar('endpoint'),
        { ...bar('reciter'), metric: 'plays' },
        { ...bar('surah', 10), metric: 'plays' },
        { by: 'hour_of_week', chart: 'heatmap', limit: 168 },
      ],
    };
  }
  // Every channel at once; the recitations tab covers listening.
  return {
    ...base,
    showCategoryFilter: true,
    headline: [
      'usage',
      'plays',
      'downloads',
      'installs',
      'api_calls',
      'unique_listeners',
      'integrating_apps',
    ],
    metrics: ALL_METRICS,
    defaultMetric: 'usage',
    splits: ['channel', 'platform', 'country', 'asset', 'app', 'kind'],
    panels: [donut('channel'), donut('platform'), bar('country'), bar('asset'), bar('app')],
  };
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

function displayName(type: 'region' | 'language', code: string, lang: string): string | undefined {
  try {
    const name = new Intl.DisplayNames([lang === 'ar' ? 'ar' : 'en'], { type }).of(code);
    return name && name !== code ? name : undefined;
  } catch {
    return undefined;
  }
}

/** Human label for a breakdown or split key. */
export function itemLabel(
  by: UsageDimension | string,
  key: string,
  label: string | null,
  t: Translate,
  lang: string
): string {
  if (key === USAGE_OTHER_KEY) {
    return t('USAGE.OTHER');
  }
  if (key === '') {
    return t(by === 'app' ? 'USAGE.NO_APP' : 'USAGE.UNKNOWN');
  }
  if (label) {
    return label;
  }
  switch (by) {
    case 'country':
      return key === 'XX' ? t('USAGE.UNKNOWN') : (displayName('region', key, lang) ?? key);
    case 'language':
      return displayName('language', key, lang) ?? key;
    case 'channel':
      return t(`USAGE.CHANNELS.${key}`);
    case 'platform':
      return t(`USAGE.PLATFORMS.${key}`);
    case 'kind':
      return t(`USAGE.KINDS.${key}`);
    case 'surah':
      return surahLabel(Number(key), lang === 'ar');
    default:
      return key;
  }
}
