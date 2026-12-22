import { Component, computed, input } from '@angular/core';
import { timingLevelsOf } from '../../../../shared/utils/timing-levels.util';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { NgIcon } from '@ng-icons/core';
import { NzButtonComponent } from 'ng-zorro-antd/button';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { assetKindIcon } from '../../../../core/enums/categories.enum';
import { AssetTemplateBadgeComponent } from '../../../../shared/components/asset-template-badge/asset-template-badge.component';
import { LicenseTagComponent } from '../../../../shared/components/license-tag/license-tag.component';
import { TimingLevelBadgeComponent } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import { CommunityBadgeComponent } from '../../../../shared/components/community-badge/community-badge.component';
import { Asset } from '../../models/assets.model';

@Component({
  selector: 'app-asset-card',
  imports: [
    LicenseTagComponent,
    AssetTemplateBadgeComponent,
    TranslatePipe,
    RouterLink,
    NzButtonComponent,
    NgIcon,
    NzTagModule,
    TimingLevelBadgeComponent,
    CommunityBadgeComponent,
  ],
  styleUrl: './asset-card.component.less',
  template: `
    <div class="asset-card">
      <div class="asset-card__header">
        <ng-icon [name]="categoryIconName" />
        <div class="asset-card__header-license">
          <app-license-tag [license]="asset().license" [muted]="true" />
        </div>
      </div>
      <div class="asset-card__content">
        <div class="content-wrapper">
          <div class="main-content">
            <div class="text-content">
              <h3>{{ asset().name }}</h3>
              @if (asset().template) {
                <app-asset-template-badge
                  class="asset-card__template"
                  [template]="asset().template"
                  [layoutName]="asset().mushaf_layout?.name ?? null"
                />
              }
              <p>{{ asset().description }}</p>
            </div>
            <div class="publisher-info">
              <div class="publisher-text">
                <span class="label">{{ 'UI.PUBLISHER_LABEL' | translate }}</span>
                <a routerLink="/publisher/{{ asset().publisher.id }}">{{
                  asset().publisher.name
                }}</a>
              </div>
            </div>
          </div>
          <div class="button-container">
            @if (asset().is_open_access || timingLevels().length || asset().shelf) {
              <div class="asset-card__access-row">
                <app-community-badge [shelf]="asset().shelf" />
                @if (asset().is_open_access) {
                  <nz-tag nzColor="green">{{ 'GALLERY.OPEN_ACCESS_BADGE' | translate }}</nz-tag>
                }
                @for (level of timingLevels(); track level) {
                  <app-timing-level-badge class="asset-card__timed" [level]="level" />
                }
              </div>
            }
            <a nz-button nzSize="large" routerLink="/gallery/asset/{{ asset().id }}" class="w-full">
              <ng-icon name="lucideEye" />
              {{ 'GALLERY.VIEW_DETAILS' | translate }}
            </a>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class AssetCardComponent {
  asset = input.required<Asset>();
  readonly timingLevels = computed(() => timingLevelsOf(this.asset()));

  get categoryIconName(): string {
    return assetKindIcon(this.asset().category, this.asset().tags);
  }
}
