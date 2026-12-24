import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReportStatus } from '../../models/developer-dashboard.models';

const TONES: Record<ReportStatus, string> = {
  pending: 'warning',
  under_review: 'info',
  resolved: 'success',
  dismissed: 'neutral',
};

/** An issue report's status: dot + word. */
@Component({
  selector: 'app-report-status-chip',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="status-chip status-chip--{{ tone() }}">
      <span class="status-chip__dot" aria-hidden="true"></span>
      {{ 'DEVELOPER_DASHBOARD.REPORT_STATUS.' + status() | translate }}
    </span>
  `,
  styleUrl: '../status-chip.less',
})
export class ReportStatusChipComponent {
  readonly status = input.required<ReportStatus>();
  readonly tone = computed(() => TONES[this.status()] ?? 'neutral');
}
