import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { repetitionLabel } from '../timing-ayah-panel/timing-ayah-panel.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import type { AyahReviewRow, RepetitionRow } from '../../models/audio-timestamps.models';
import { formatTimestamp } from '../../utils/timestamp-format.util';
import type { Sensitivity } from '../../utils/timing-suspects.util';

type SortOrder = 'severity' | 'time';
type DrawerTab = 'hints' | 'repetitions';

/**
 * Side panel listing every ayah that may need a look. A drawer rather than a modal, so the
 * waveform and the ayah panel stay usable while triaging.
 */
@Component({
  selector: 'app-timing-review-drawer',
  standalone: true,
  imports: [NgIcon, TranslateModule, NzButtonModule, NzDrawerModule],
  templateUrl: './timing-review-drawer.component.html',
  styleUrl: './timing-review-drawer.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimingReviewDrawerComponent {
  readonly visible = input(false);
  readonly suspects = input<readonly AyahReviewRow[]>([]);
  readonly sensitivity = input<Sensitivity>('medium');
  /** Unreviewed ayahs that are not suspects — what "approve the rest" would approve. */
  readonly nonSuspectCount = input(0);
  readonly canEdit = input(false);
  /** False until the waveform is decoded: without it the sound check has not run on any ayah. */
  readonly soundChecked = input(true);
  readonly rtl = input(false);
  readonly repetitions = input<readonly RepetitionRow[]>([]);
  /** Whether the timings carry aligner confidence (the threshold only shows then). */
  readonly hasConfidence = input(false);
  readonly confidenceThreshold = input(90);

  readonly closed = output<void>();
  readonly goTo = output<AyahReviewRow>();
  readonly listen = output<AyahReviewRow>();
  readonly approve = output<AyahReviewRow>();
  readonly flag = output<AyahReviewRow>();
  readonly sensitivityChange = output<Sensitivity>();
  readonly approveNonSuspects = output<void>();
  readonly openRepetition = output<RepetitionRow>();
  readonly confidenceChange = output<number>();

  readonly tab = signal<DrawerTab>('hints');
  readonly tabs: DrawerTab[] = ['hints', 'repetitions'];
  readonly confidenceThresholds = [80, 85, 90, 95, 98];
  readonly formatMs = formatTimestamp;
  private readonly translate = inject(TranslateService);

  repetitionLabel(type: string): string {
    return repetitionLabel(this.translate, type);
  }

  readonly sort = signal<SortOrder>('severity');
  readonly sensitivities: Sensitivity[] = ['low', 'medium', 'high'];
  readonly sortOrders: SortOrder[] = ['severity', 'time'];

  readonly sorted = computed(() => {
    const rows = [...this.suspects()];
    return this.sort() === 'severity'
      ? rows.sort((a, b) => b.severity - a.severity || a.ayah.number - b.ayah.number)
      : rows.sort((a, b) => a.ayah.number - b.ayah.number);
  });

  severityPercent(row: AyahReviewRow): number {
    return Math.round(row.severity * 100);
  }
}
