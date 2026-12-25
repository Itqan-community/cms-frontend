import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AccessStatus } from '../../models/developer-dashboard.models';

const TONES: Record<AccessStatus, string> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

/** An access request's status: dot + word. */
@Component({
  selector: 'app-access-status-chip',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="status-chip status-chip--{{ tone() }}">
      <span class="status-chip__dot" aria-hidden="true"></span>
      {{ 'DEVELOPER_DASHBOARD.ACCESS_STATUS.' + status() | translate }}
    </span>
  `,
  styleUrl: '../status-chip.less',
})
export class AccessStatusChipComponent {
  readonly status = input.required<AccessStatus>();
  readonly tone = computed(() => TONES[this.status()] ?? 'neutral');
}
