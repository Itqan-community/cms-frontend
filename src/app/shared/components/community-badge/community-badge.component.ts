import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';

/** The shelf a community package comes from, as the gallery API sends it. */
export interface AssetShelf {
  /** `<owner>/<shelf>` */
  address: string;
  name: string;
}

/**
 * "Community" pill for a package published on a publisher's shelf without Itqan review.
 *
 * Renders nothing for official assets (no shelf).
 */
@Component({
  selector: 'app-community-badge',
  standalone: true,
  imports: [NzTagModule, NzToolTipModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shelf(); as s) {
      <nz-tag
        class="community-badge"
        nzColor="orange"
        [attr.data-shelf]="s.address"
        nz-tooltip
        [nzTooltipTitle]="'COMMUNITY_BADGE.TOOLTIP' | translate: { address: s.address }"
        >{{ 'COMMUNITY_BADGE.LABEL' | translate }}</nz-tag
      >
    }
  `,
})
export class CommunityBadgeComponent {
  readonly shelf = input<AssetShelf | null | undefined>(null);
}
