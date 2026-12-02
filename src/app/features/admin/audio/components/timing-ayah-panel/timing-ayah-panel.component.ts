import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import type { AyahReviewRow } from '../../models/audio-timestamps.models';
import { formatTimestamp } from '../../utils/timestamp-format.util';

/**
 * The ayah under review: its Uthmani text, times, review state and why it may need a look,
 * with the playback and review actions a reviewer uses on one ayah.
 */
@Component({
  selector: 'app-timing-ayah-panel',
  standalone: true,
  imports: [NgIcon, TranslateModule, NzButtonModule, NzToolTipModule],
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

  readonly playAyah = output<void>();
  readonly loop = output<void>();
  readonly playEdge = output<'start' | 'end'>();
  readonly approve = output<void>();
  readonly flag = output<void>();
  readonly approveNext = output<void>();

  readonly timed = computed(() => this.row()?.ayah.startMs != null);
  readonly durationMs = computed(() => {
    const ayah = this.row()?.ayah;
    return ayah?.startMs != null && ayah.endMs != null ? ayah.endMs - ayah.startMs : null;
  });

  readonly formatMs = formatTimestamp;
}
