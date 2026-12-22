import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslatePipe } from '@ngx-translate/core';
import { timingLevelsOf } from '../../../../shared/utils/timing-levels.util';
import { assetKindIcon, Categories } from '../../../../core/enums/categories.enum';
import { Asset } from '../../models/assets.model';

/** What a cover is coloured and labelled by: a text asset's first tag, else its category. */
export function assetKind(asset: Pick<Asset, 'category' | 'tags'>): string {
  return asset.category === Categories.TEXT
    ? (asset.tags[0]?.slug ?? asset.category)
    : asset.category;
}

/**
 * A showcase card for the catalog shelves: a cover drawn from the asset itself (colour by kind,
 * the octagon motif, its name in the display face) instead of a thumbnail, so a shelf costs no
 * request beyond its list call. The whole card links to the asset page.
 */
@Component({
  selector: 'app-asset-cover-card',
  standalone: true,
  imports: [RouterLink, NgIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './asset-cover-card.component.less',
  template: `
    <a class="cover-card" [routerLink]="['/gallery/asset', asset().id]" [attr.data-kind]="kind()">
      <span class="cover-card__cover">
        <span class="cover-card__kind">
          <ng-icon [name]="icon()" aria-hidden="true" />
          {{ 'CATEGORIES.' + kind() | translate }}
        </span>
        <span class="cover-card__title" dir="auto">{{ asset().name }}</span>
        <span class="cover-card__badges">
          @if (asset().is_open_access) {
            <span class="cover-card__badge">{{ 'GALLERY.OPEN_ACCESS_BADGE' | translate }}</span>
          }
          @for (level of timingLevels(); track level) {
            <span class="cover-card__badge cover-card__badge--timing" [attr.data-level]="level">
              <ng-icon name="lucideClock" aria-hidden="true" />
              {{ 'TIMING_LEVEL.' + level.toUpperCase() | translate }}
            </span>
          }
        </span>
      </span>
      <span class="cover-card__meta">
        <span class="cover-card__by" dir="auto">{{ byline() }}</span>
        @if (asset().reciter) {
          <span class="cover-card__publisher" dir="auto">{{ asset().publisher.name }}</span>
        }
      </span>
    </a>
  `,
})
export class AssetCoverCardComponent {
  readonly asset = input.required<Asset>();

  readonly timingLevels = computed(() => timingLevelsOf(this.asset()));
  readonly kind = computed(() => assetKind(this.asset()));
  readonly icon = computed(() => assetKindIcon(this.asset().category, this.asset().tags));
  /** Recitations lead with the reciter; everything else with its publisher. */
  readonly byline = computed(() => this.asset().reciter?.name ?? this.asset().publisher.name);
}
