import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzSegmentedModule, type NzSegmentedOption } from 'ng-zorro-antd/segmented';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import type { RecitationPreviewTimings, TimingEntry } from '../../models/assets.model';
import { toArabicDigits } from '../../../mushaf/utils/arabic-digits.util';
import { AssetsService } from '../../services/assets.service';

/** One token of an ayah's text: a written word (with its 1-based place) or a lone mark such as ۞. */
interface Token {
  /** `surah:ayah#position` for a word; null for a mark, which is never timed. */
  id: string | null;
  text: string;
}

interface AyahText {
  key: string;
  number: string;
  /** The number as shown at the ayah's end, in Arabic-Indic digits. */
  marker: string;
  tokens: Token[];
}

/** Shown under the surah header, except in Al-Fatiha (where it is the first ayah) and At-Tawbah. */
const BASMALA = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';

type Load =
  | { state: 'loading' }
  | { state: 'ready'; data: RecitationPreviewTimings }
  | { state: 'error'; message: string };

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

function ayahNumber(key: string): string {
  return key.split(':')[1] ?? key;
}

/**
 * Shows a preview surah's text and highlights the ayah, sentence or word being recited
 * (A14), laid out like a page of the Madinah mushaf (KFGQPC Hafs font, surah header, basmala,
 * ayah-end markers). The text is always Fanar's ayah text; each timing entry says which of its words it
 * covers. The parent passes the audio's position; the level switch lists only the levels the
 * surah has, finest first selected. Clicking a word plays from where it is first recited at
 * the chosen level; an ayah's number does the same from the keyboard.
 */
@Component({
  selector: 'app-recitation-follow-along',
  standalone: true,
  imports: [FormsModule, NzSegmentedModule, NzSpinModule, TranslateModule],
  templateUrl: './recitation-follow-along.component.html',
  styleUrl: './recitation-follow-along.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecitationFollowAlongComponent {
  readonly assetId = input.required<number>();
  readonly surahNumber = input.required<number>();
  /** The surah's Arabic name, for its header. */
  readonly surahName = input('');
  /** Levels the surah has, coarsest first (`ayah`, `sentence`, `word`). */
  readonly levels = input.required<TimingLevel[]>();
  /** Where the audio is, in milliseconds. */
  readonly positionMs = input(0);
  /** Asks the player to jump to this time (ms): the reader clicked a word, sentence or ayah. */
  readonly seek = output<number>();

  private readonly assetsService = inject(AssetsService);
  private readonly translate = inject(TranslateService);
  private readonly text = viewChild<ElementRef<HTMLElement>>('text');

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
  }));

  readonly load = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ id, surah, level }) =>
        this.assetsService.getRecitationPreviewTimings(id, surah, level).pipe(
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

  /** The surah's text, ayah by ayah, split into words. */
  readonly ayahs = computed<AyahText[]>(() => {
    const data = this.data();
    if (!data) return [];
    return data.ayahs.map((ayah) => {
      let position = 0;
      const tokens = ayah.text
        .split(/\s+/)
        .filter(Boolean)
        .map((text) => ({
          text,
          id: HAS_LETTER.test(text) ? wordId(ayah.ayah_key, ++position) : null,
        }));
      const number = ayahNumber(ayah.ayah_key);
      return { key: ayah.ayah_key, number, marker: toArabicDigits(Number(number)), tokens };
    });
  });

  /** The words each entry covers, in reading order: a whole ayah, a sentence's span, or a word run. */
  private readonly coverage = computed<string[][]>(() => {
    const data = this.data();
    if (!data) return [];
    const ayahs = this.ayahs();
    const order: string[] = [];
    const ayahWords = new Map<string, string[]>();
    for (const ayah of ayahs) {
      const ids = ayah.tokens.flatMap((t) => (t.id ? [t.id] : []));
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

  readonly basmala = computed(() =>
    this.surahNumber() === 1 || this.surahNumber() === 9 ? null : BASMALA
  );

  /** Words being recited now; empty in a gap or before the start. */
  readonly activeWords = computed<ReadonlySet<string>>(() => {
    const data = this.data();
    if (!data) return new Set();
    const i = activeIndex(data.entries, this.positionMs());
    return new Set(i >= 0 ? this.coverage()[i] : []);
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

  /** Whether a word has a time to jump to (untimed words are not clickable). */
  isTimed(id: string | null): boolean {
    return id !== null && this.startByWord().has(id);
  }

  /** Whether the space after token `i` of `ayah` joins two highlighted words. */
  joinsActive(ayah: AyahText, i: number): boolean {
    const active = this.activeWords();
    const here = ayah.tokens[i]?.id;
    const next = ayah.tokens[i + 1]?.id;
    return !!here && !!next && active.has(here) && active.has(next);
  }

  /**
   * The space after token `i`: non-breaking after the last one, so the ayah-end marker never
   * wraps to a line of its own.
   */
  gapAfter(ayah: AyahText, i: number): string {
    return i === ayah.tokens.length - 1 ? '\u00a0' : ' ';
  }

  /** Plays from where word `id` is first recited; nothing for an untimed word. */
  jump(id: string | null): void {
    const start = id === null ? undefined : this.startByWord().get(id);
    if (start !== undefined) this.seek.emit(start);
  }

  /** Plays the ayah from its first timed word (keyboard access through its number). */
  jumpToAyah(ayah: AyahText): void {
    this.jump(ayah.tokens.find((t) => this.isTimed(t.id))?.id ?? null);
  }

  constructor() {
    // Keep the active unit visible inside the panel without scrolling the page.
    effect(() => {
      const [id] = this.activeWords();
      const box = this.text()?.nativeElement;
      if (!id || !box) return;
      const el = box.querySelector<HTMLElement>(`[data-word="${CSS.escape(id)}"]`);
      if (!el) return;
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
      }
    });
  }
}
