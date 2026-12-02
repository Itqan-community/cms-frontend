import { Component, computed, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzTagModule } from 'ng-zorro-antd/tag';

/** "Reviewed x/y" for a track's ayah timings, shown only once the track has timings. */
@Component({
  selector: 'app-timing-review-tag',
  standalone: true,
  imports: [NzTagModule, TranslateModule],
  template: `
    @if (timed() > 0) {
      <nz-tag class="timing-review-tag" [nzColor]="reviewed() >= timed() ? 'green' : 'default'">
        {{
          'ADMIN.RECITATIONS.TIMINGS.REVIEWED' | translate: { reviewed: reviewed(), total: timed() }
        }}
      </nz-tag>
    }
  `,
})
export class TimingReviewTagComponent {
  readonly track = input.required<{
    timed_ayahs_count: number;
    reviewed_ayahs_count?: number | null;
  }>();

  readonly timed = computed(() => this.track().timed_ayahs_count ?? 0);
  readonly reviewed = computed(() => this.track().reviewed_ayahs_count ?? 0);
}
