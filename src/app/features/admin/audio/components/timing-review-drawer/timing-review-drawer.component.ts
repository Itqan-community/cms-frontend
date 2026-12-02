import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import type { AyahReviewRow } from '../../models/audio-timestamps.models';
import type { Sensitivity } from '../../utils/timing-suspects.util';

type SortOrder = 'severity' | 'time';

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

  readonly closed = output<void>();
  readonly goTo = output<AyahReviewRow>();
  readonly listen = output<AyahReviewRow>();
  readonly approve = output<AyahReviewRow>();
  readonly flag = output<AyahReviewRow>();
  readonly sensitivityChange = output<Sensitivity>();
  readonly approveNonSuspects = output<void>();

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
