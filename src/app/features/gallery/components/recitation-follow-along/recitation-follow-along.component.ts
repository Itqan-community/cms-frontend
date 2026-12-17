import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import type { QvpLitePage, QvpLiteWord } from '@quran.ws/engine/lite';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSegmentedModule, type NzSegmentedOption } from 'ng-zorro-antd/segmented';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { ThemeService } from '../../../../core/services/theme.service';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { toArabicDigits } from '../../../mushaf/utils/arabic-digits.util';
import type { RecitationPreviewTimings, TimingEntry } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import {
  MushafPagesService,
  type MushafPage,
  type MushafPageRange,
} from '../../services/mushaf-pages.service';
import { mushafToOurs } from '../../utils/mushaf-word-map.util';

/** One ayah of our text: its written words, in order. */
interface AyahWords {
  key: string;
  number: number;
  words: string[];
}

type Load =
  | { state: 'loading' }
  | { state: 'ready'; data: RecitationPreviewTimings }
  | { state: 'error'; message: string };

type Pages =
  | { state: 'loading' }
  | { state: 'ready'; pages: MushafPageRange[] }
  | { state: 'error' };

/** Index of the entry being recited at `ms`: the last one started by then, unless it already ended (a gap); -1 if none. */
export function activeIndex(entries: TimingEntry[], ms: number): number {
  let lo = 0;
  let hi = entries.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (entries[mid].start_ms <= ms) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found >= 0 && ms < entries[found].end_ms ? found : -1;
}

/** The entry being recited at `ms`, or null. */
export function activeEntry(entries: TimingEntry[], ms: number): TimingEntry | null {
  const i = activeIndex(entries, ms);
  return i >= 0 ? entries[i] : null;
}

/** A written word of the text: a token holding a letter (the backend places timings on these). */
const HAS_LETTER = /\p{L}/u;

function wordId(ayahKey: string, position: number): string {
  return `${ayahKey}#${position}`;
}

/** How far from a word a click still counts as on it, in page units (about a letter's width). */
const REACH = 6;

/**
 * The printed word at (x, y) in page units: the one whose box holds the point, else the nearest
 * on that line within `REACH`, so a click in the narrow space between words still lands.
 */
function withoutPage(pages: ReadonlySet<number>, page: number): ReadonlySet<number> {
  if (!pages.has(page)) return pages;
  const rest = new Set(pages);
  rest.delete(page);
  return rest;
}

export function wordAt(page: QvpLitePage, x: number, y: number): QvpLiteWord | null {
  const hit = page.hitTest(x, y);
  if (hit) return hit;
  let best: QvpLiteWord | null = null;
  let bestDistance = REACH;
  for (const word of page.words) {
    const [x0, y0, x1, y1] = word.box;
    if (y < y0 || y > y1) continue;
    const distance = x < x0 ? x0 - x : x - x1;
    if (distance <= bestDistance) {
      best = word;
      bestDistance = distance;
    }
  }
  return best;
}

/** Room around the printed page on the canvas, in CSS px. */
const PAD = 12;
/** The widest a page is drawn, in CSS px. */
const MAX_WIDTH = 720;
/** Screen height kept free around a page (the level switch, a little of the player), in CSS px. */
const SCREEN_ROOM = 120;
/** Width of a turn button and its gap beside the page, in CSS px (narrower on phones). */
const TURN_ROOM = 44 + 8;
const TURN_ROOM_NARROW = 32 + 8;
/** Where the turn buttons narrow; the same breakpoint as the stylesheet. */
const NARROW = '(max-width: 480px)';
/** The smallest a page's height is fitted to, in CSS px, on a short screen. */
const MIN_HEIGHT = 360;

/**
 * Follows a preview surah on the printed page of the Madinah mushaf (King Fahd Complex, Hafs,
 * drawn as vectors by `@quran.ws/engine`), highlighting the ayah, sentence or word being
 * recited (A14). Timings are placed on Fanar's ayah text (their positions); each printed word
 * is matched to that text, so the page shows the words the backend says. The page turns to
 * follow the recitation and can be turned by hand. Clicking a word plays from where it is
 * first recited at the chosen level; the arrow keys and Enter do the same from the keyboard.
 */
@Component({
  selector: 'app-recitation-follow-along',
  standalone: true,
  imports: [FormsModule, NgIcon, NzButtonModule, NzSegmentedModule, NzSpinModule, TranslateModule],
  templateUrl: './recitation-follow-along.component.html',
  styleUrl: './recitation-follow-along.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecitationFollowAlongComponent {
  readonly assetId = input.required<number>();
  /** The recording being played (the preview track's `track_id`), so its own timings are shown. */
  readonly trackId = input<number | undefined>(undefined);
  readonly surahNumber = input.required<number>();
  /** The surah's Arabic name, for the page's label. */
  readonly surahName = input('');
  /** Levels the surah has, coarsest first (`ayah`, `sentence`, `word`). */
  readonly levels = input.required<TimingLevel[]>();
  /** Where the audio is, in milliseconds. */
  readonly positionMs = input(0);
  /** Asks the player to jump to this time (ms): the reader clicked a word. */
  readonly seek = output<number>();

  private readonly assetsService = inject(AssetsService);
  private readonly mushaf = inject(MushafPagesService);
  private readonly theme = inject(ThemeService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  /** The finest level by default: that is what the recitation is timed for. */
  readonly level = linkedSignal<TimingLevel>(() => this.levels()[this.levels().length - 1]);

  readonly levelOptions = computed<NzSegmentedOption[]>(() =>
    this.levels().map((level) => ({
      value: level,
      label: this.translate.instant(`GALLERY.FOLLOW_ALONG.LEVEL_${level.toUpperCase()}`),
    }))
  );

  private readonly request = computed(() => ({
    id: this.assetId(),
    surah: this.surahNumber(),
    level: this.level(),
    track: this.trackId(),
  }));

  readonly load = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ id, surah, level, track }) =>
        this.assetsService.getRecitationPreviewTimings(id, surah, level, track).pipe(
          map((data): Load => ({ state: 'ready', data })),
          catchError((err) =>
            of<Load>({
              state: 'error',
              message: resolveApiErrorMessage(
                err,
                { fallbackKey: 'GALLERY.FOLLOW_ALONG.LOAD_ERROR' },
                this.translate
              ),
            })
          ),
          startWith<Load>({ state: 'loading' })
        )
      )
    ),
    { initialValue: { state: 'loading' } as Load }
  );

  private readonly data = computed(() => {
    const load = this.load();
    return load.state === 'ready' ? load.data : null;
  });

  /** The printed pages the surah is on. */
  readonly pages = toSignal(
    toObservable(this.surahNumber).pipe(
      switchMap((surah) =>
        this.mushaf.surahPages(surah).pipe(
          map((pages): Pages => ({ state: 'ready', pages })),
          catchError(() => of<Pages>({ state: 'error' })),
          startWith<Pages>({ state: 'loading' })
        )
      )
    ),
    { initialValue: { state: 'loading' } as Pages }
  );

  private readonly ranges = computed(() => {
    const pages = this.pages();
    return pages.state === 'ready' ? pages.pages : [];
  });
  readonly pageList = computed(() => this.ranges().map((range) => range.page));

  /** The page on screen, as an index into `pageList`; follows the recitation. */
  readonly pageIndex = linkedSignal<number[], number>({
    source: this.pageList,
    computation: () => 0,
  });
  readonly pageNumber = computed(() => this.pageList()[this.pageIndex()] ?? null);
  /**
   * Whether the page follows the recitation. Turning by hand stops it, so the reader can look
   * ahead; clicking a word, or the recitation reaching the page shown, starts it again.
   */
  private readonly following = linkedSignal(() => {
    this.surahNumber();
    return true;
  });
  readonly pageLabel = computed(() => {
    const page = this.pageNumber();
    return page === null ? '' : toArabicDigits(page);
  });

  /** Loaded pages by number; a page is fetched when it is first shown or followed. */
  private readonly loaded = signal<ReadonlyMap<number, MushafPage>>(new Map());
  readonly pageShown = computed(() => {
    const page = this.pageNumber();
    return page !== null && this.loaded().has(page);
  });
  /** Pages whose last load failed; a later load or a retry clears them. */
  private readonly failed = signal<ReadonlySet<number>>(new Set());
  readonly pageFailed = computed(() => {
    const page = this.pageNumber();
    return page !== null && this.failed().has(page);
  });
  private readonly requested = new Set<number>();

  /** Our text, ayah by ayah, split into words as the backend counts them. */
  private readonly ayahs = computed<AyahWords[]>(() => {
    const data = this.data();
    if (!data) return [];
    return data.ayahs.map((ayah) => ({
      key: ayah.ayah_key,
      number: Number(ayah.ayah_key.split(':')[1]),
      words: ayah.text.split(/\s+/).filter((t) => HAS_LETTER.test(t)),
    }));
  });

  /** The words each entry covers, in reading order: a whole ayah, a sentence's span, or a word run. */
  private readonly coverage = computed<string[][]>(() => {
    const data = this.data();
    if (!data) return [];
    const order: string[] = [];
    const ayahWords = new Map<string, string[]>();
    for (const ayah of this.ayahs()) {
      const ids = ayah.words.map((_, i) => wordId(ayah.key, i + 1));
      ayahWords.set(ayah.key, ids);
      order.push(...ids);
    }
    const indexOf = new Map(order.map((id, i) => [id, i]));
    const span = (from: string, to: string): string[] => {
      const a = indexOf.get(from);
      const b = indexOf.get(to);
      return a === undefined || b === undefined || b < a ? [] : order.slice(a, b + 1);
    };
    return data.entries.map((entry) => {
      if (data.level === 'ayah') return ayahWords.get(entry.ayah_key ?? '') ?? [];
      if (data.level === 'word') {
        if (!entry.ayah_key || entry.position == null) return [];
        const last = entry.end_position ?? entry.position;
        return span(wordId(entry.ayah_key, entry.position), wordId(entry.ayah_key, last));
      }
      if (!entry.start_ayah_key || !entry.end_ayah_key) return [];
      if (entry.start_position == null || entry.end_position == null) return [];
      return span(
        wordId(entry.start_ayah_key, entry.start_position),
        wordId(entry.end_ayah_key, entry.end_position)
      );
    });
  });

  /** Words being recited now, by our ids (`surah:ayah#position`); empty in a gap or before the start. */
  readonly activeWords = computed<readonly string[]>(() => {
    const data = this.data();
    if (!data) return [];
    const i = activeIndex(data.entries, this.positionMs());
    return i >= 0 ? this.coverage()[i] : [];
  });

  /** Where each word is first recited at this level, for jumping to it. */
  private readonly startByWord = computed(() => {
    const starts = new Map<string, number>();
    const data = this.data();
    if (!data) return starts;
    this.coverage().forEach((ids, i) => {
      for (const id of ids) if (!starts.has(id)) starts.set(id, data.entries[i].start_ms);
    });
    return starts;
  });

  /** For each loaded page: our word id of each printed word of this surah, by the word's index. */
  readonly idsByPage = computed(() => {
    const surah = this.surahNumber();
    const ours = new Map(this.ayahs().map((a) => [a.number, a.words]));
    const result = new Map<number, (string | null)[]>();
    for (const [number, { page }] of this.loaded()) {
      const ids: (string | null)[] = page.words.map(() => null);
      const byAyah = new Map<number, QvpLitePage['words']>();
      for (const word of page.words) {
        if (word.surah !== surah) continue;
        const list = byAyah.get(word.ayah) ?? [];
        list.push(word);
        byAyah.set(word.ayah, list);
      }
      for (const [ayah, words] of byAyah) {
        const ourWords = ours.get(ayah);
        if (!ourWords) continue;
        // Matching needs the ayah's start; an ayah carried over from the page before keeps the numbers.
        const positions =
          words[0].word === 1
            ? mushafToOurs(
                ourWords,
                words.map((w) => w.text)
              )
            : words.map((w) => w.word);
        words.forEach((w, k) => (ids[w.index] = wordId(`${surah}:${ayah}`, positions[k])));
      }
      result.set(number, ids);
    }
    return result;
  });

  private readonly size = signal({ width: 0, height: 0, narrow: false, dpr: 1 });

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Fetch the page on screen.
    effect(() => {
      const page = this.pageNumber();
      if (page !== null) untracked(() => this.fetch(page));
    });

    // Turn to the page of the first word being recited (fetching the pages it may be on).
    effect(() => {
      const [first] = this.activeWords();
      this.idsByPage();
      if (first) untracked(() => this.follow(first));
    });

    // Keep the keyboard's word on the page shown: its first or last word on a page the
    // keyboard turned to; else, once the page's words are known (or the recitation turned
    // the page), the word being recited there or its first word.
    effect(() => {
      const words = this.pageWords();
      if (!words.length) return;
      untracked(() => {
        if (this.landOn) {
          this.focusedWord.set(this.landOn === 'first' ? words[0] : words[words.length - 1]);
          this.landOn = null;
        } else if (this.pageFocused()) {
          this.placeFocus(words);
        }
      });
    });

    // Draw whenever the page, the highlight, the focus, the size or the theme changes.
    effect(() => {
      this.focusedWord();
      this.pageFocused();
      this.theme.isDark();
      this.idsByPage();
      this.draw(this.canvas()?.nativeElement, this.pageNumber(), this.activeWords(), this.size());
    });

    if (typeof ResizeObserver !== 'undefined') {
      const measure = () =>
        this.size.set({
          width: Math.floor(this.host.nativeElement.getBoundingClientRect().width),
          height: window.innerHeight,
          narrow: window.matchMedia(NARROW).matches,
          dpr: window.devicePixelRatio || 1,
        });
      const observer = new ResizeObserver(measure);
      observer.observe(this.host.nativeElement);
      window.addEventListener('resize', measure);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
      });
    }
  }

  turn(step: number): void {
    const next = this.pageIndex() + step;
    if (next >= 0 && next < this.pageList().length) {
      this.pageIndex.set(next);
      this.following.set(false);
    }
  }

  /** Plays from where word `id` is first recited; nothing for an untimed word. */
  jump(id: string | null): void {
    const start = id === null ? undefined : this.startByWord().get(id);
    if (start !== undefined) {
      this.following.set(true);
      this.seek.emit(start);
    }
  }

  /** The word the keyboard is on (our id), its ring drawn while the page has focus. */
  readonly focusedWord = signal<string | null>(null);
  readonly pageFocused = signal(false);
  /** Where focus lands on a page turned by the keyboard: its first or last word. */
  private landOn: 'first' | 'last' | null = null;

  /** This surah's words on the page shown, in reading order (a word printed in two parts once). */
  private readonly pageWords = computed<string[]>(() => {
    const number = this.pageNumber();
    const ids = number === null ? undefined : this.idsByPage().get(number);
    const words: string[] = [];
    for (const id of ids ?? []) if (id && words[words.length - 1] !== id) words.push(id);
    return words;
  });

  /** What a screen reader hears for the focused word: the word and its ayah. */
  readonly focusedLabel = computed(() => {
    const id = this.focusedWord();
    if (!id || !this.pageFocused()) return '';
    const [key, position] = id.split('#');
    const ayah = this.ayahs().find((a) => a.key === key);
    return this.translate.instant('GALLERY.FOLLOW_ALONG.WORD_FOCUS', {
      word: ayah?.words[Number(position) - 1] ?? '',
      ayah: toArabicDigits(ayah?.number ?? 0),
    });
  });

  onPageFocus(): void {
    this.pageFocused.set(true);
    this.placeFocus(this.pageWords());
  }

  /** Puts the keyboard's word on `words` (the page shown) if it is not there already. */
  private placeFocus(words: string[]): void {
    const current = this.focusedWord();
    if (current && words.includes(current)) return;
    const active = this.activeWords().find((id) => words.includes(id));
    this.focusedWord.set(active ?? words[0] ?? null);
  }

  /** Loads the page shown again after it failed. */
  retryPage(): void {
    const page = this.pageNumber();
    if (page !== null) this.fetch(page);
  }

  /**
   * Keyboard reading of the page: the arrow keys move word by word in reading order (right to
   * left, so ← and ↓ go forward), Home and End go to the page's ends, Enter or Space plays from
   * the word. Moving past a page's end turns the page.
   */
  onPageKeydown(event: KeyboardEvent): void {
    const forward = ['ArrowLeft', 'ArrowDown'].includes(event.key);
    const back = ['ArrowRight', 'ArrowUp'].includes(event.key);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.jump(this.focusedWord());
      return;
    }
    const words = this.pageWords();
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      this.focusedWord.set((event.key === 'Home' ? words[0] : words[words.length - 1]) ?? null);
      return;
    }
    if (!forward && !back) return;
    event.preventDefault();
    const at = words.indexOf(this.focusedWord() ?? '');
    const next = at + (forward ? 1 : -1);
    if (at >= 0 && next >= 0 && next < words.length) {
      this.focusedWord.set(words[next]);
      return;
    }
    const before = this.pageIndex();
    this.turn(forward ? 1 : -1);
    if (this.pageIndex() !== before) {
      this.landOn = forward ? 'first' : 'last';
      this.focusedWord.set(null);
    }
  }

  onCanvasClick(event: MouseEvent): void {
    this.jump(this.idAt(event.offsetX, event.offsetY));
  }

  onCanvasMove(event: MouseEvent): void {
    const canvas = event.target as HTMLCanvasElement;
    canvas.style.cursor = this.isTimed(this.idAt(event.offsetX, event.offsetY))
      ? 'pointer'
      : 'default';
  }

  /** Our id of the printed word at (x, y) CSS px on the canvas, if it is of this surah. */
  idAt(x: number, y: number): string | null {
    const number = this.pageNumber();
    const shown = number === null ? undefined : this.loaded().get(number);
    if (!shown || number === null) return null;
    const fit = this.fit(shown, this.size());
    const word = wordAt(shown.page, (x - fit.x) / fit.scale, (y - fit.y) / fit.scale);
    return word ? (this.idsByPage().get(number)?.[word.index] ?? null) : null;
  }

  private isTimed(id: string | null): boolean {
    return id !== null && this.startByWord().has(id);
  }

  private fetch(page: number): void {
    if (this.requested.has(page)) return;
    this.requested.add(page);
    this.failed.update((pages) => withoutPage(pages, page));
    this.mushaf.page(page).subscribe({
      next: (loaded) => this.loaded.update((pages) => new Map(pages).set(page, loaded)),
      error: () => {
        this.requested.delete(page);
        this.failed.update((pages) => new Set(pages).add(page));
      },
    });
  }

  /** Shows the page word `id` is printed on; fetches the pages its ayah is on, then looks again. */
  private follow(id: string): void {
    const list = this.pageList();
    const holds = (n: number) => this.idsByPage().get(n)?.includes(id) ?? false;
    const current = this.pageNumber();
    if (current !== null && holds(current)) {
      this.following.set(true);
      return;
    }
    if (!this.following()) return;
    const found = list.find(holds);
    if (found !== undefined) {
      this.pageIndex.set(list.indexOf(found));
      return;
    }
    const [surah, rest] = id.split(':');
    const order = Number(surah) * 1000 + Number(rest.split('#')[0]);
    for (const range of this.ranges()) {
      if (range.first <= order && order <= range.last) this.fetch(range.page);
    }
  }

  /**
   * Scale and offset of the page's ink band on the canvas, and the canvas's size, in CSS px. A
   * page fills the panel's width (up to `MAX_WIDTH`) but stays within the screen's height, so a
   * whole page is in view; a short page (the opening ones) gets the full width.
   */
  private fit(
    { page, top, bottom }: MushafPage,
    screen: { width: number; height: number; narrow: boolean }
  ) {
    const sides =
      this.pageList().length > 1 ? 2 * (screen.narrow ? TURN_ROOM_NARROW : TURN_ROOM) : 0;
    const byWidth = Math.max(0, Math.min(screen.width - sides, MAX_WIDTH) - 2 * PAD) / page.width;
    const tallest = Math.max(screen.height - SCREEN_ROOM, MIN_HEIGHT) - 2 * PAD;
    const scale = Math.min(byWidth, tallest / (bottom - top));
    const width = Math.ceil(page.width * scale + 2 * PAD);
    return {
      scale,
      x: PAD,
      y: PAD - top * scale,
      width,
      height: Math.ceil((bottom - top) * scale + 2 * PAD),
    };
  }

  private draw(
    canvas: HTMLCanvasElement | undefined,
    number: number | null,
    active: readonly string[],
    size: { width: number; height: number; narrow: boolean; dpr: number }
  ): void {
    const shown = number === null ? undefined : this.loaded().get(number);
    if (canvas && !shown) {
      // The page shown is loading or failed: don't leave the previous page on the sheet.
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    if (!canvas || !shown || number === null || size.width <= 0) return;
    const page = shown.page;
    const fit = this.fit(shown, size);
    canvas.style.width = `${fit.width}px`;
    canvas.style.height = `${fit.height}px`;
    canvas.width = Math.round(fit.width * size.dpr);
    canvas.height = Math.round(fit.height * size.dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const css = getComputedStyle(this.host.nativeElement);
    const colour = (name: string) => css.getPropertyValue(name).trim();
    const options = { scale: fit.scale * size.dpr, x: fit.x * size.dpr, y: fit.y * size.dpr };
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Bands under the words being recited.
    const ids = this.idsByPage().get(number) ?? [];
    const wanted = new Set(active);
    ctx.save();
    ctx.setTransform(options.scale, 0, 0, options.scale, options.x, options.y);
    ctx.fillStyle = colour('--follow-band');
    page.words.forEach((word, i) => {
      const id = ids[i];
      if (!id || !wanted.has(id)) return;
      const [x0, y0, x1, y1] = word.box;
      ctx.beginPath();
      ctx.roundRect(x0 - 1.5, y0 - 1.5, x1 - x0 + 3, y1 - y0 + 3, 3);
      ctx.fill();
    });

    // The keyboard's ring around the focused word (both parts of a word printed in two).
    const focused = this.pageFocused() ? this.focusedWord() : null;
    if (focused) {
      ctx.strokeStyle = colour('--follow-focus');
      ctx.lineWidth = 1.25;
      page.words.forEach((word, i) => {
        if (ids[i] !== focused) return;
        const [x0, y0, x1, y1] = word.box;
        ctx.beginPath();
        ctx.roundRect(x0 - 2.5, y0 - 2.5, x1 - x0 + 5, y1 - y0 + 5, 3);
        ctx.stroke();
      });
    }
    ctx.restore();

    page.drawWords(
      ctx,
      page.words.map((w) => w.index),
      { ...options, ink: colour('--follow-ink') }
    );
    page.drawDecorations(ctx, { ...options, ink: colour('--follow-ornament') });
  }
}
