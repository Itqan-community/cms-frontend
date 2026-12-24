import type { EChartsCoreOption } from 'echarts/core';
import {
  ListenerPoint,
  USAGE_OTHER_KEY,
  UsageBreakdownItem,
  UsageGranularity,
  UsagePoint,
  UsageSeries,
} from '../models/usage.models';

/**
 * Pure ECharts option builders for the usage dashboards. RTL mirrors the charts: the time or
 * value axis runs right to left, the category axis sits on the right and legends align right.
 */

export interface ChartItem {
  name: string;
  /** `"<3"` where the developer privacy floor hides a small number. */
  value: number | string;
}

// Fanar deck colours first (teal, mint, green), then distinct hues readable in both themes.
const PALETTE = [
  '#156375',
  '#86ccac',
  '#66997f',
  '#d4a03a',
  '#6c8ebf',
  '#b5654d',
  '#8f7bb5',
  '#2f8392',
  '#b9c3c6',
  '#8fa9b1',
];

/** Privacy-floor strings ("<3") plot as 0; their text is shown as a label instead. */
export function chartValue(value: number | string | null): number {
  return typeof value === 'number' ? value : 0;
}

function seriesName(
  series: Pick<UsageSeries, 'key' | 'label'>,
  labels: { other: string; unknown: string }
): string {
  if (series.key === USAGE_OTHER_KEY) {
    return labels.other;
  }
  return series.label || series.key || labels.unknown;
}

function locale(lang: string | undefined): string {
  return lang === 'ar' ? 'ar' : 'en';
}

function formatNumber(value: unknown, lang: string | undefined): string {
  return typeof value === 'number'
    ? new Intl.NumberFormat(locale(lang)).format(value)
    : String(value ?? '—');
}

/**
 * A period key from the API (`2026-10`, `2026-10-01` or an ISO hour) as a localized label.
 * `hijri` labels the same day in the Umm al-Qura calendar (buckets stay Gregorian).
 */
export function formatPeriod(value: string, lang: string | undefined, hijri = false): string {
  const tag = hijri ? `${locale(lang)}-u-ca-islamic-umalqura` : locale(lang);
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, options).format(date);
  if (/^\d{4}-\d{2}$/.test(value)) {
    return format(new Date(`${value}-01T00:00:00Z`), {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return format(new Date(`${value}T00:00:00Z`), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : format(date, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Translated texts of week and partial-bucket labels. */
export interface BucketTexts {
  /** "Week of 10 Aug 2026". */
  weekOf: (date: string) => string;
  /** "partial week: 12 Aug – 16 Aug" (the days of the bucket the range covers). */
  partialWeek: (from: string, to: string) => string;
  partialMonth: (from: string, to: string) => string;
}

export interface BucketLabels {
  /** Axis labels: the date (week start), the month, or the hour. */
  axis: string[];
  /** Tooltip and table labels: "Week of …", plus the covered days of a partial bucket. */
  titles: string[];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The last day of the week (Sunday) or month starting on `start`. */
function bucketEnd(start: string, granularity: 'week' | 'month'): string {
  if (granularity === 'week') {
    return addDays(start, 6);
  }
  const date = new Date(`${start}T00:00:00Z`);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);
}

/**
 * Labels for the buckets of a series. Weeks are ISO weeks (Monday to Sunday) and months are
 * Gregorian, labelled by their first day; a partial first or last bucket names the days of the
 * range it covers.
 */
export function bucketLabels(
  times: string[],
  granularity: UsageGranularity,
  options: {
    lang?: string;
    hijri?: boolean;
    partial?: string[];
    range?: { start_date: string; end_date: string };
    texts?: BucketTexts;
  }
): BucketLabels {
  const { lang, hijri, texts, range } = options;
  const partial = new Set(options.partial ?? []);
  const axis = times.map((time) =>
    // A Gregorian month has no single Hijri month name; Hijri labels keep its first day.
    granularity === 'month' && !hijri && ISO_DAY.test(time)
      ? formatPeriod(time.slice(0, 7), lang)
      : formatPeriod(time, lang, hijri)
  );
  const titles = times.map((time, index) => {
    if ((granularity !== 'week' && granularity !== 'month') || !texts) {
      return axis[index];
    }
    const title = granularity === 'week' ? texts.weekOf(axis[index]) : axis[index];
    if (!partial.has(time) || !range || !ISO_DAY.test(time)) {
      return title;
    }
    const end = bucketEnd(time, granularity);
    const from = formatPeriod(time < range.start_date ? range.start_date : time, lang, hijri);
    const to = formatPeriod(end > range.end_date ? range.end_date : end, lang, hijri);
    const note =
      granularity === 'week' ? texts.partialWeek(from, to) : texts.partialMonth(from, to);
    return `${title} (${note})`;
  });
  return { axis, titles };
}

function formatHour(hour: number, lang: string | undefined): string {
  return new Intl.DateTimeFormat(locale(lang), { hour: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 1, hour))
  );
}

/** Tooltip shared by every chart: localized numbers, right-to-left layout in Arabic. */
function tooltip(
  rtl: boolean,
  lang: string | undefined,
  extra: Record<string, unknown>
): Record<string, unknown> {
  return {
    confine: true,
    valueFormatter: (value: unknown) => formatNumber(value, lang),
    extraCssText: rtl ? 'direction: rtl; text-align: right;' : '',
    ...extra,
  };
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Custom tooltip formatters return HTML; series names can be user-entered asset names. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

interface AxisTooltipParam {
  marker: string;
  seriesName: string;
  seriesIndex: number;
  dataIndex: number;
  value: unknown;
  axisValueLabel: string;
}

function legend(rtl: boolean): Record<string, unknown> {
  return rtl ? { type: 'scroll', top: 0, right: 0 } : { type: 'scroll', top: 0, left: 0 };
}

/** Date labels shown on a time axis; the rest are skipped. */
const TIME_LABELS = 8;

/** An explicit label interval for date axes: about `TIME_LABELS` dates whatever the range. */
export function timeLabelInterval(count: number): number {
  return Math.max(0, Math.ceil(count / TIME_LABELS) - 1);
}

/**
 * A date axis that reads right to left. ECharts 6 sizes the grid around the axis labels
 * assuming the scale runs left to right: on an `inverse` axis a label near the right edge
 * divides its overflow by the wrong proportion and the plot collapses to a few pixels (any
 * Arabic date chart narrower than ~1100px). So RTL reverses the data instead of the axis:
 * `column` puts values in screen order, `source` maps a screen index back to the data, and
 * `interval` labels the same dates as LTR (the oldest first).
 */
function dateAxisOrder(count: number, rtl: boolean) {
  const step = timeLabelInterval(count) + 1;
  const source = (index: number) => (rtl ? count - 1 - index : index);
  return {
    source,
    column: <T>(values: T[]): (T | null)[] =>
      Array.from({ length: count }, (_, index) => values[source(index)] ?? null),
    interval: rtl ? (index: number) => source(index) % step === 0 : step - 1,
  };
}

const SPIKE_WINDOW = 7;
const SPIKE_FACTOR = 3;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Indexes whose value is at least 3× the median of the (non-null) 7 points before it. */
export function spikeIndexes(values: (number | null)[]): number[] {
  const spikes: number[] = [];
  values.forEach((value, index) => {
    if (index < SPIKE_WINDOW || value === null) {
      return;
    }
    // Missing buckets are unknown, not zero: leave them out of the baseline.
    const before = values
      .slice(index - SPIKE_WINDOW, index)
      .filter((item): item is number => item !== null);
    if (!before.length) {
      return;
    }
    const base = median(before);
    if (base > 0 && value >= SPIKE_FACTOR * base) {
      spikes.push(index);
    }
  });
  return spikes;
}

export function buildTrendOptions(
  series: UsageSeries[],
  options: {
    rtl: boolean;
    lang?: string;
    labels: { other: string; unknown: string; previous: string; spike?: string };
    previous?: UsagePoint[] | null;
    hijri?: boolean;
    /** Mark spikes on an unsplit series. */
    spikes?: boolean;
    /** Bucket labels (see `bucketLabels`); by default each point's date. */
    buckets?: BucketLabels;
  }
): EChartsCoreOption {
  const { rtl, lang, labels, previous, buckets } = options;
  const times =
    buckets?.axis ??
    series[0]?.points.map((point) => formatPeriod(point.t, lang, options.hijri)) ??
    [];
  const order = dateAxisOrder(times.length, rtl);
  const lines: Record<string, unknown>[] = series.map((item) => ({
    name: seriesName(item, labels),
    type: 'line',
    smooth: true,
    showSymbol: times.length <= 31,
    data: order.column(item.points.map((point) => point.value)),
  }));
  if (options.spikes && series.length === 1) {
    const values = series[0].points.map((point) => point.value);
    lines[0]['markPoint'] = {
      symbol: 'pin',
      symbolSize: 36,
      label: { formatter: labels.spike ?? '', fontSize: 9 },
      data: spikeIndexes(values).map((index) => ({
        coord: [order.source(index), values[index]],
      })),
    };
  }
  // The comparison window can differ by a bucket (Hijri years); align it to the current one.
  const compared = previous?.length ? previous.slice(0, times.length) : [];
  const comparedDates = compared.map((point) => formatPeriod(point.t, lang, options.hijri));
  if (compared.length) {
    const range = `${comparedDates[0]} – ${comparedDates[comparedDates.length - 1]}`;
    lines.push({
      name: `${labels.previous} (${range})`,
      type: 'line',
      smooth: true,
      showSymbol: false,
      lineStyle: { type: 'dashed', opacity: 0.6 },
      data: order.column(compared.map((point) => point.value)),
    });
  }
  const comparedIndex = compared.length ? lines.length - 1 : -1;
  // Each comparison point is labelled with its own date, which differs from the axis date.
  const formatter = (params: AxisTooltipParam[]) =>
    [
      escapeHtml(
        buckets?.titles[order.source(params[0]?.dataIndex ?? -1)] ?? params[0]?.axisValueLabel ?? ''
      ),
      ...params.map((param) => {
        const name =
          param.seriesIndex === comparedIndex
            ? `${labels.previous} · ${comparedDates[order.source(param.dataIndex)] ?? ''}`
            : param.seriesName;
        return `${param.marker}${escapeHtml(name)}: <b>${formatNumber(param.value, lang)}</b>`;
      }),
    ].join('<br/>');
  return {
    color: PALETTE,
    tooltip: tooltip(rtl, lang, { trigger: 'axis', formatter }),
    legend: legend(rtl),
    grid: { top: 40, bottom: 30, left: 16, right: 16, containLabel: true },
    xAxis: {
      type: 'category',
      data: order.column(times),
      boundaryGap: false,
      axisLabel: { interval: order.interval },
    },
    yAxis: { type: 'value', position: rtl ? 'right' : 'left', minInterval: 1 },
    series: lines,
  };
}

export function buildDonutOptions(
  items: ChartItem[],
  options: { rtl: boolean; lang?: string }
): EChartsCoreOption {
  return {
    color: PALETTE,
    tooltip: tooltip(options.rtl, options.lang, { trigger: 'item' }),
    legend: { ...legend(options.rtl), orient: 'horizontal', bottom: 0, top: undefined },
    series: [
      {
        type: 'pie',
        radius: ['45%', '70%'],
        avoidLabelOverlap: true,
        label: { show: false },
        data: items
          .filter((item) => typeof item.value === 'number')
          .map((item) => ({ name: item.name, value: item.value })),
      },
    ],
  };
}

/** Horizontal ranked bars (countries, assets, apps). */
export function buildBarOptions(
  items: ChartItem[],
  options: { rtl: boolean; lang?: string }
): EChartsCoreOption {
  return {
    color: PALETTE,
    tooltip: tooltip(options.rtl, options.lang, {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    }),
    grid: { top: 8, bottom: 8, left: 8, right: 24, containLabel: true },
    xAxis: {
      type: 'value',
      inverse: options.rtl,
      minInterval: 1,
      // Compact ticks (8K) so narrow cards do not run the labels together.
      axisLabel: {
        formatter: (value: number) =>
          new Intl.NumberFormat(locale(options.lang), { notation: 'compact' }).format(value),
      },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      position: options.rtl ? 'right' : 'left',
      data: items.map((item) => item.name),
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 18,
        label: { position: options.rtl ? 'left' : 'right' },
        data: items.map((item) =>
          typeof item.value === 'number'
            ? { value: item.value, label: { show: false } }
            : { value: 0, label: { show: true, formatter: item.value } }
        ),
      },
    ],
  };
}

/** 7 × 24 heatmap; keys are `<ISO weekday>-<hour>` in the viewer's time zone. */
export function buildHourOfWeekOptions(
  items: UsageBreakdownItem[],
  options: { rtl: boolean; lang?: string; dayLabels: string[]; dark?: boolean }
): EChartsCoreOption {
  const values = new Map(items.map((item) => [item.key, chartValue(item.value)]));
  // A cell under the privacy floor ("<3") is 0 for the colour only; the tooltip keeps the text.
  const floored = new Map(
    items.filter((item) => typeof item.value === 'string').map((item) => [item.key, item.value])
  );
  const data: [number, number, number][] = [];
  for (let day = 1; day <= 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      data.push([hour, day - 1, values.get(`${day}-${hour}`) ?? 0]);
    }
  }
  const max = Math.max(1, ...data.map((cell) => cell[2]));
  return {
    tooltip: tooltip(options.rtl, options.lang, {
      position: 'top',
      formatter: ({ value }: { value: [number, number, number] }) => {
        const floor = floored.get(`${value[1] + 1}-${value[0]}`);
        const shown = typeof floor === 'string' ? floor : formatNumber(value[2], options.lang);
        return `${options.dayLabels[value[1]]} · ${formatHour(value[0], options.lang)} — ${shown}`;
      },
    }),
    grid: { top: 8, bottom: 60, left: 8, right: 8, containLabel: true },
    xAxis: {
      type: 'category',
      inverse: options.rtl,
      data: Array.from({ length: 24 }, (_, hour) => String(hour)),
      splitArea: { show: true },
    },
    yAxis: {
      type: 'category',
      position: options.rtl ? 'right' : 'left',
      data: options.dayLabels,
      splitArea: { show: true },
    },
    visualMap: {
      min: 0,
      max,
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      // Empty cells blend into the card: pale on light, the dark primary-50 tint on dark.
      inRange: {
        color: options.dark ? ['#0f3540', '#4a9a94', '#86ccac'] : ['#eef5f6', '#156375', '#0b2833'],
      },
    },
    series: [{ type: 'heatmap', data, emphasis: { itemStyle: { borderColor: '#333' } } }],
  };
}

/** New and returning listeners as stacked bars, with the cumulative total as a line. */
export function buildListenersOptions(
  points: ListenerPoint[],
  options: {
    rtl: boolean;
    lang?: string;
    hijri?: boolean;
    labels: { new: string; returning: string; cumulative: string };
    /** Tooltip line summing the bars, e.g. "Active: 13 (2 new + 11 returning)". */
    activeLabel: (counts: { total: string; new: string; returning: string }) => string;
    /** Bucket labels (see `bucketLabels`); by default each point's date. */
    buckets?: BucketLabels;
  }
): EChartsCoreOption {
  const { rtl, lang, labels, buckets } = options;
  const order = dateAxisOrder(points.length, rtl);
  // Active = new + returning; the cumulative line is a separate running total, so say so.
  const formatter = (params: AxisTooltipParam[]) => {
    const index = order.source(params[0]?.dataIndex ?? 0);
    const point = points[index];
    if (!point) {
      return '';
    }
    const cumulative = params.find((param) => param.seriesIndex === 2);
    return [
      escapeHtml(buckets?.titles[index] ?? params[0].axisValueLabel),
      escapeHtml(
        options.activeLabel({
          total: formatNumber(point.new + point.returning, lang),
          new: formatNumber(point.new, lang),
          returning: formatNumber(point.returning, lang),
        })
      ),
      `${cumulative?.marker ?? ''}${escapeHtml(labels.cumulative)}: <b>${formatNumber(point.cumulative, lang)}</b>`,
    ].join('<br/>');
  };
  return {
    color: [PALETTE[0], PALETTE[2], PALETTE[3]],
    tooltip: tooltip(rtl, lang, { trigger: 'axis', formatter }),
    legend: legend(rtl),
    grid: { top: 40, bottom: 30, left: 16, right: 16, containLabel: true },
    xAxis: {
      type: 'category',
      data: order.column(
        buckets?.axis ?? points.map((point) => formatPeriod(point.t, lang, options.hijri))
      ),
      axisLabel: { interval: order.interval },
    },
    yAxis: [
      { type: 'value', position: rtl ? 'right' : 'left', minInterval: 1 },
      // The cumulative axis takes the line's color, so the two scales are told apart.
      {
        type: 'value',
        position: rtl ? 'left' : 'right',
        minInterval: 1,
        splitLine: { show: false },
        axisLabel: { color: PALETTE[3] },
      },
    ],
    series: [
      {
        name: labels.new,
        type: 'bar',
        stack: 'active',
        data: order.column(points.map((point) => point.new)),
      },
      {
        name: labels.returning,
        type: 'bar',
        stack: 'active',
        data: order.column(points.map((point) => point.returning)),
      },
      {
        name: labels.cumulative,
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        showSymbol: points.length <= 31,
        data: order.column(points.map((point) => point.cumulative)),
      },
    ],
  };
}
