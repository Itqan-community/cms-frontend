import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { NzButtonModule } from 'ng-zorro-antd/button';
import type {
  AyahReviewRow,
  TimingSentence,
  TimingWord,
} from '../../models/audio-timestamps.models';
import { formatTimestamp } from '../../utils/timestamp-format.util';

/**
 * The ayah under review: its Uthmani text, times, review state and why it may need a look,
 * with the playback and review actions a reviewer uses on one ayah.
 */
@Component({
  selector: 'app-timing-ayah-panel',
  standalone: true,
  imports: [NgIcon, TranslateModule, NzButtonModule],
  templateUrl: './timing-ayah-panel.component.html',
  styleUrl: './timing-ayah-panel.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimingAyahPanelComponent {
  readonly row = input<AyahReviewRow | null>(null);
  readonly canEdit = input(false);
  readonly looping = input(false);
  /** True when the panel follows playback rather than a selection. */
  readonly following = input(false);
  /** The ayah's recited words with their live times (empty without word timings). */
  readonly words = input<readonly TimingWord[]>([]);
  /** Sentences that cover this ayah (empty without sentence timings). */
  readonly sentences = input<readonly TimingSentence[]>([]);
  readonly playheadMs = input(0);
  /** Confidence below this percentage is marked. */
  readonly confidenceThreshold = input(90);

  readonly playAyah = output<void>();
  readonly loop = output<void>();
  readonly playEdge = output<'start' | 'end'>();
  readonly approve = output<void>();
  readonly flag = output<void>();
  readonly approveNext = output<void>();
  readonly playWord = output<TimingWord>();
  readonly playSentence = output<TimingSentence>();
  readonly editTimes = output<void>();
  readonly resetTimes = output<void>();

  readonly timed = computed(() => this.row()?.ayah.startMs != null);
  readonly durationMs = computed(() => {
    const ayah = this.row()?.ayah;
    return ayah?.startMs != null && ayah.endMs != null ? ayah.endMs - ayah.startMs : null;
  });

  /** The word under the playhead (karaoke), by its place in `words`. */
  readonly currentWord = computed(() => {
    const ms = this.playheadMs();
    return this.words().findIndex((w) => ms >= w.startMs && ms < w.endMs);
  });

  /** Aligner confidence as a whole percentage, or null. */
  readonly confidencePercent = computed(() => {
    const value = this.row()?.ayah.confidence;
    return value == null ? null : Math.round(value * 100);
  });

  /** A repetition type in words; an unknown type is shown as it came. */
  repetitionLabel(type: string): string {
    return repetitionLabel(this.translate, type);
  }

  isLow(word: TimingWord): boolean {
    return word.confidence != null && word.confidence * 100 < this.confidenceThreshold();
  }

  private readonly translate = inject(TranslateService);
  private readonly uiLang = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)), {
    initialValue: this.translate.currentLang,
  });

  /** When the ayah was reviewed, in the interface language (empty when it never was). */
  readonly reviewedWhen = computed(() => {
    const at = this.row()?.ayah.reviewedAt;
    if (!at) return '';
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(this.uiLang() === 'ar' ? 'ar' : 'en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  });

  readonly formatMs = formatTimestamp;
}

/** A repetition type in words; an unknown type is shown as it came. */
export function repetitionLabel(translate: TranslateService, type: string): string {
  const key = `ADMIN.AUDIO.TIMESTAMPS.REPETITION.TYPES.${type}`;
  const text = translate.instant(key);
  return text === key ? type : text;
}
