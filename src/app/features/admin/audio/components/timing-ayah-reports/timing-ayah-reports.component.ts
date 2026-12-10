import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { map } from 'rxjs';
import type { TrackIssue, TrackIssueStatus } from '../../models/audio-timestamps.models';

export interface TrackIssueStatusChange {
  issue: TrackIssue;
  status: TrackIssueStatus;
}

/**
 * The open issue reports on the ayah under review, so a reviewer can fix the timing and then
 * close the report without leaving the editor. Staff and the recitation's editors may change a status.
 */
@Component({
  selector: 'app-timing-ayah-reports',
  standalone: true,
  imports: [NgIcon, RouterLink, TranslateModule, NzButtonModule],
  templateUrl: './timing-ayah-reports.component.html',
  styleUrl: './timing-ayah-reports.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimingAyahReportsComponent {
  /** The ayah in words, by surah name (e.g. "Al-Mulk, ayah 3"). */
  readonly place = input<string | null>(null);
  readonly issues = input<readonly TrackIssue[]>([]);
  readonly canChangeStatus = input(false);
  /** Reports whose status change is still in flight. */
  readonly busyIds = input<ReadonlySet<number>>(new Set());

  readonly statusChange = output<TrackIssueStatusChange>();

  private readonly translate = inject(TranslateService);
  private readonly uiLang = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)), {
    initialValue: this.translate.currentLang,
  });

  private readonly dateFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.uiLang() === 'ar' ? 'ar' : 'en', {
        dateStyle: 'medium',
      })
  );

  /** When the report was filed, in the interface language. */
  filedOn(issue: TrackIssue): string {
    const date = new Date(issue.createdAt);
    return Number.isNaN(date.getTime()) ? '' : this.dateFormat().format(date);
  }

  statusKey(status: TrackIssueStatus): string {
    return `ADMIN.ISSUES.STATUS.${status.toUpperCase()}`;
  }

  setStatus(issue: TrackIssue, status: TrackIssueStatus): void {
    this.statusChange.emit({ issue, status });
  }
}
