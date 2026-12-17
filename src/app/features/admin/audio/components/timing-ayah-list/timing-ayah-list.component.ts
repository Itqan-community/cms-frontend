import { ScrollingModule, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import type { AyahListFilter, AyahReviewRow } from '../../models/audio-timestamps.models';
import { formatTimestamp } from '../../utils/timestamp-format.util';
import { normalizeArabic } from '../../utils/timing-levels.util';

export const AYAH_ROW_HEIGHT_PX = 56;
const PREVIEW_CHARS = 48;

const ALL_FILTERS: readonly AyahListFilter[] = [
  'all',
  'suspects',
  'unreviewed',
  'flagged',
  'issues',
];

/** Every ayah of the surah in a virtual list, filterable to the ones that still need work. */
@Component({
  selector: 'app-timing-ayah-list',
  standalone: true,
  imports: [ScrollingModule, NgIcon, TranslateModule, NzButtonModule, NzInputModule],
  templateUrl: './timing-ayah-list.component.html',
  styleUrl: './timing-ayah-list.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimingAyahListComponent {
  readonly rows = input<readonly AyahReviewRow[]>([]);
  readonly selectedKey = input<string | null>(null);
  /** The playing ayah, kept in view while it is set. */
  readonly followKey = input<string | null>(null);
  readonly filter = input<AyahListFilter>('all');
  /** False for a user who may not view issue reports: the reports filter is left out. */
  readonly showReports = input(true);

  readonly ayahSelected = output<AyahReviewRow>();
  readonly playAyah = output<AyahReviewRow>();
  readonly filterChange = output<AyahListFilter>();

  readonly itemSize = AYAH_ROW_HEIGHT_PX;
  readonly filters = computed<readonly AyahListFilter[]>(() =>
    this.showReports() ? ALL_FILTERS : ALL_FILTERS.filter((f) => f !== 'issues')
  );

  private readonly viewport = viewChild(CdkVirtualScrollViewport);

  /** Search by ayah number (`7`), key (`2:7`) or words of the text, marks ignored. */
  readonly query = signal('');

  readonly visibleRows = computed(() => {
    const filter = this.filter();
    const search = searchOf(this.query());
    return this.rows().filter((row) => matches(row, filter) && search(row));
  });

  constructor() {
    effect(() => {
      const key = this.followKey() ?? this.selectedKey();
      if (!key) return;
      untracked(() => this.scrollIntoView(key));
    });
  }

  preview(text: string): string {
    return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
  }

  durationSeconds(row: AyahReviewRow): string {
    const { startMs, endMs } = row.ayah;
    return startMs != null && endMs != null ? `${((endMs - startMs) / 1000).toFixed(1)} s` : '';
  }

  readonly formatMs = formatTimestamp;

  readonly trackRow = (_: number, row: AyahReviewRow) => row.ayah.ayahKey;

  private scrollIntoView(key: string): void {
    const viewport = this.viewport();
    if (!viewport) return;
    const index = this.visibleRows().findIndex((row) => row.ayah.ayahKey === key);
    if (index < 0) return;
    const needsScroll = rowNeedsScroll(
      index,
      viewport.measureScrollOffset(),
      viewport.getViewportSize(),
      this.itemSize
    );
    if (needsScroll) viewport.scrollToIndex(Math.max(0, index - 2));
  }
}

/**
 * Whether row `index` sits outside the comfortable middle of what is on screen (one row in from
 * either edge). Measured from the scroll offset, not the CDK's rendered range, which includes
 * buffer rows the reviewer cannot see.
 */
export function rowNeedsScroll(
  index: number,
  scrollOffsetPx: number,
  viewportPx: number,
  itemSizePx: number
): boolean {
  const first = Math.floor(scrollOffsetPx / itemSizePx);
  const last = Math.floor((scrollOffsetPx + viewportPx) / itemSizePx) - 1;
  return index < first + 1 || index > last - 1;
}

/** A row test for the search box: everything passes while it is empty. */
function searchOf(query: string): (row: AyahReviewRow) => boolean {
  const text = query.trim().replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!text) return () => true;
  if (/^\d+$/.test(text)) return (row) => row.ayah.number === Number(text);
  if (/^\d+:\d+$/.test(text)) return (row) => row.ayah.ayahKey === text;
  const needle = normalizeArabic(text);
  return (row) => normalizeArabic(row.ayah.text).includes(needle);
}

function matches(row: AyahReviewRow, filter: AyahListFilter): boolean {
  switch (filter) {
    case 'suspects':
      return row.suspect;
    case 'unreviewed':
      return row.ayah.reviewStatus === 'unreviewed';
    case 'flagged':
      return row.ayah.reviewStatus === 'flagged';
    case 'issues':
      return (row.openIssues ?? 0) > 0;
    default:
      return true;
  }
}
