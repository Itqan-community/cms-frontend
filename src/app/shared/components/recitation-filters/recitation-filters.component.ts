import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import { TranslatePipe } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import {
  EMPTY_RECITATION_FILTERS,
  hasRecitationFilters,
  MIN_BITRATE_OPTIONS,
  RecitationFilterOptions,
  RecitationFilters,
  TIMING_LEVEL_FILTERS,
  TimingLevelFilter,
} from './recitation-filters.model';

/**
 * The gallery's recitation filter group: timing level, qiraah, riwayah and minimum bitrate.
 * Presentational: the parent loads `options` and owns `value`.
 */
@Component({
  selector: 'app-recitation-filters',
  imports: [FormsModule, NgIcon, TranslatePipe, NzButtonModule, NzCheckboxModule, NzRadioModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './recitation-filters.component.less',
  template: `
    <div class="card filters__card recitation-filters">
      <div class="filters__card-header recitation-filters__header">
        <ng-icon name="lucideClock" aria-hidden="true" />
        <h3 class="filters__card-title">{{ 'RECITATION_FILTERS.TITLE' | translate }}</h3>
        @if (active()) {
          <button
            nz-button
            nzType="link"
            nzSize="small"
            class="recitation-filters__clear"
            (click)="valueChange.emit(empty)"
          >
            {{ 'RECITATION_FILTERS.CLEAR' | translate }}
          </button>
        }
      </div>

      <fieldset class="recitation-filters__group">
        <legend>{{ 'RECITATION_FILTERS.TIMING' | translate }}</legend>
        @for (level of timingLevels; track level) {
          <label
            nz-checkbox
            [attr.data-timing-level]="level"
            [nzId]="'recitation-timing-' + level"
            [htmlFor]="'recitation-timing-' + level"
            [nzChecked]="value().timingLevels.includes(level)"
            (nzCheckedChange)="toggleTiming(level, $event)"
            >{{ 'RECITATION_FILTERS.TIMING_' + level.toUpperCase() | translate }}</label
          >
        }
      </fieldset>

      @if (optionsError(); as error) {
        <p class="recitation-filters__error" role="alert">{{ error }}</p>
      }
      @if (options()?.qiraahs?.length) {
        <fieldset class="recitation-filters__group">
          <legend>{{ 'RECITATION_FILTERS.QIRAAH' | translate }}</legend>
          @for (q of options()!.qiraahs; track q.id) {
            <label
              nz-checkbox
              [attr.data-qiraah]="q.id"
              [nzId]="'recitation-qiraah-' + q.id"
              [htmlFor]="'recitation-qiraah-' + q.id"
              [nzChecked]="value().qiraahIds.includes(q.id)"
              (nzCheckedChange)="toggleId('qiraahIds', q.id, $event)"
              ><span dir="auto">{{ q.name }}</span>
              <span class="recitation-filters__count">{{ q.count }}</span></label
            >
          }
        </fieldset>
      }
      @if (options()?.riwayahs?.length) {
        <fieldset class="recitation-filters__group">
          <legend>{{ 'RECITATION_FILTERS.RIWAYAH' | translate }}</legend>
          @for (r of options()!.riwayahs; track r.id) {
            <label
              nz-checkbox
              [attr.data-riwayah]="r.id"
              [nzId]="'recitation-riwayah-' + r.id"
              [htmlFor]="'recitation-riwayah-' + r.id"
              [nzChecked]="value().riwayahIds.includes(r.id)"
              (nzCheckedChange)="toggleId('riwayahIds', r.id, $event)"
              ><span dir="auto">{{ r.name }}</span>
              <span class="recitation-filters__count">{{ r.count }}</span></label
            >
          }
        </fieldset>
      }

      <fieldset class="recitation-filters__group">
        <legend>{{ 'RECITATION_FILTERS.AUDIO_QUALITY' | translate }}</legend>
        <nz-radio-group
          class="recitation-filters__radios"
          [ngModel]="value().minBitrateKbps"
          (ngModelChange)="setBitrate($event)"
        >
          <label nz-radio [nzValue]="null" htmlFor="recitation-kbps-any">{{
            'RECITATION_FILTERS.ANY_QUALITY' | translate
          }}</label>
          @for (kbps of bitrates; track kbps) {
            <label
              nz-radio
              [nzValue]="kbps"
              [attr.data-kbps]="kbps"
              [htmlFor]="'recitation-kbps-' + kbps"
              >{{ 'RECITATION_FILTERS.MIN_KBPS' | translate: { kbps } }}</label
            >
          }
        </nz-radio-group>
      </fieldset>
    </div>
  `,
})
export class RecitationFiltersComponent {
  readonly options = input<RecitationFilterOptions | null>(null);
  /** Shown when the riwayah / qiraah options failed to load (the backend's message). */
  readonly optionsError = input<string | null>(null);
  readonly value = input<RecitationFilters>(EMPTY_RECITATION_FILTERS);
  readonly valueChange = output<RecitationFilters>();

  readonly timingLevels = TIMING_LEVEL_FILTERS;
  readonly bitrates = MIN_BITRATE_OPTIONS;
  readonly empty = EMPTY_RECITATION_FILTERS;

  active(): boolean {
    return hasRecitationFilters(this.value());
  }

  toggleTiming(level: TimingLevelFilter, checked: boolean): void {
    const current = this.value().timingLevels.filter((l) => l !== level);
    // Keep the API's order (coarsest first) whatever order they were ticked in.
    const next = checked
      ? this.timingLevels.filter((l) => l === level || current.includes(l))
      : current;
    this.valueChange.emit({ ...this.value(), timingLevels: next });
  }

  toggleId(key: 'riwayahIds' | 'qiraahIds', id: number, checked: boolean): void {
    const current = this.value()[key].filter((v) => v !== id);
    this.valueChange.emit({ ...this.value(), [key]: checked ? [...current, id] : current });
  }

  setBitrate(kbps: number | null): void {
    this.valueChange.emit({ ...this.value(), minBitrateKbps: kbps });
  }
}
