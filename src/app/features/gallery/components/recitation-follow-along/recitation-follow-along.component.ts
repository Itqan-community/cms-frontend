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
import { AssetsService } from '../../services/assets.service';

/** A run of text the reader sees, highlighted while it is recited. */
interface Unit {
  id: string;
  text: string;
}

/** One ayah of the word view: its words (first recitation of each), or its text when untimed. */
interface WordAyah {
  key: string;
  number: string;
  words: Unit[];
  text: string;
}

type Load =
  | { state: 'loading' }
  | { state: 'ready'; data: RecitationPreviewTimings }
  | { state: 'error'; message: string };

/** The entry being recited at `ms`: the last one started by then, unless it already ended (a gap). */
export function activeEntry(entries: TimingEntry[], ms: number): TimingEntry | null {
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
  const entry = found >= 0 ? entries[found] : null;
  return entry && ms < entry.end_ms ? entry : null;
}

/** A word's id in the text: its place in the ayah, so a repeated word lights up where it is written. */
function wordId(entry: TimingEntry): string {
  return `${entry.ayah_key}#${entry.position ?? `o${entry.order}`}`;
}

function ayahNumber(key: string): string {
  return key.split(':')[1] ?? key;
}

/**
 * Shows a preview surah's text and highlights the ayah, sentence or word being recited
 * (A14). The parent passes the audio's position; the level switch lists only the levels
 * the surah has, finest first selected.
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

  /** Ayah and sentence views: one block per unit. */
  readonly blocks = computed<Unit[]>(() => {
    const data = this.data();
    if (!data) return [];
    if (data.level === 'ayah') {
      return data.ayahs.map((a) => ({ id: a.ayah_key, text: a.text }));
    }
    if (data.level === 'sentence') {
      const texts = new Map(data.ayahs.map((a) => [a.ayah_key, a.text]));
      return data.entries.map((e) => ({
        id: `s${e.index}`,
        text: e.text || this.ayahRange(e, texts),
      }));
    }
    return [];
  });

  /** Word view: each ayah with the words as written (repetitions are highlighted on the first). */
  readonly wordAyahs = computed<WordAyah[]>(() => {
    const data = this.data();
    if (!data || data.level !== 'word') return [];
    const words = new Map<string, Unit[]>();
    const seen = new Set<string>();
    for (const entry of data.entries) {
      const id = wordId(entry);
      if (seen.has(id) || !entry.text) continue;
      seen.add(id);
      const list = words.get(entry.ayah_key ?? '') ?? [];
      list.push({ id, text: entry.text });
      words.set(entry.ayah_key ?? '', list);
    }
    return data.ayahs.map((a) => ({
      key: a.ayah_key,
      number: ayahNumber(a.ayah_key),
      words: words.get(a.ayah_key) ?? [],
      text: a.text,
    }));
  });

  /** Id of the unit being recited, matching `Unit.id`; null in a gap or before the start. */
  readonly activeId = computed<string | null>(() => {
    const data = this.data();
    if (!data) return null;
    const entry = activeEntry(data.entries, this.positionMs());
    return entry ? this.unitId(data.level, entry) : null;
  });

  readonly ayahNumber = ayahNumber;

  /** Where each unit is first recited, by `Unit.id`, for jumping to it. */
  private readonly startById = computed(() => {
    const starts = new Map<string, number>();
    const data = this.data();
    if (!data) return starts;
    for (const entry of data.entries) {
      const id = this.unitId(data.level, entry);
      if (id !== null && !starts.has(id)) starts.set(id, entry.start_ms);
    }
    return starts;
  });

  /** Jumps the audio to where `id` is first recited; nothing for a unit without timings. */
  jump(id: string): void {
    const start = this.startById().get(id);
    if (start !== undefined) this.seek.emit(start);
  }

  constructor() {
    // Keep the active unit visible inside the panel without scrolling the page.
    effect(() => {
      const id = this.activeId();
      const box = this.text()?.nativeElement;
      if (!id || !box) return;
      const el = box.querySelector<HTMLElement>(`[data-unit="${CSS.escape(id)}"]`);
      if (!el) return;
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
      }
    });
  }

  private unitId(level: TimingLevel, entry: TimingEntry): string | null {
    if (level === 'ayah') return entry.ayah_key ?? null;
    if (level === 'sentence') return `s${entry.index}`;
    return wordId(entry);
  }

  private ayahRange(entry: TimingEntry, texts: Map<string, string>): string {
    const surah = this.surahNumber();
    const from = Number(ayahNumber(entry.start_ayah_key ?? ''));
    const to = Number(ayahNumber(entry.end_ayah_key ?? ''));
    const parts: string[] = [];
    for (let n = from; n <= to; n++) parts.push(texts.get(`${surah}:${n}`) ?? '');
    return parts.join(' ');
  }
}
