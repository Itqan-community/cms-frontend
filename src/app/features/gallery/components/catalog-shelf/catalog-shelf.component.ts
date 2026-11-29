import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Asset } from '../../models/assets.model';
import { AssetCoverCardComponent } from '../asset-cover-card/asset-cover-card.component';

/** One row of the catalog showcase: a kind of asset, a few covers and a way into all of them. */
@Component({
  selector: 'app-catalog-shelf',
  standalone: true,
  imports: [RouterLink, NgIcon, TranslatePipe, AssetCoverCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './catalog-shelf.component.less',
  template: `
    <section class="shelf" [attr.id]="'shelf-' + kind()" [attr.aria-labelledby]="headingId()">
      <header class="shelf__head">
        <div class="shelf__titles">
          <h2 class="shelf__title" [id]="headingId()">
            {{ 'GALLERY.SHOWCASE.SHELVES.' + kind() + '.TITLE' | translate }}
            @if (!loading()) {
              <span class="shelf__count">{{ total() }}</span>
            }
          </h2>
          <p class="shelf__blurb">
            {{ 'GALLERY.SHOWCASE.SHELVES.' + kind() + '.BLURB' | translate }}
          </p>
        </div>
        <div class="shelf__actions">
          @if (scrollable()) {
            <button
              type="button"
              class="shelf__nav"
              [attr.aria-label]="'GALLERY.SHOWCASE.PREV' | translate"
              (click)="scroll(-1)"
            >
              <ng-icon name="lucideChevronLeft" class="shelf__nav-icon shelf__nav-icon--prev" />
            </button>
            <button
              type="button"
              class="shelf__nav"
              [attr.aria-label]="'GALLERY.SHOWCASE.NEXT' | translate"
              (click)="scroll(1)"
            >
              <ng-icon name="lucideChevronRight" class="shelf__nav-icon shelf__nav-icon--next" />
            </button>
          }
          <a
            class="shelf__all"
            routerLink="/gallery"
            [queryParams]="{ view: 'all', category: kind() }"
          >
            {{ 'GALLERY.SHOWCASE.SEE_ALL' | translate }}
          </a>
        </div>
      </header>
      <ul class="shelf__track" #track>
        @if (loading()) {
          @for (i of placeholders; track i) {
            <li class="shelf__item"><span class="shelf__placeholder"></span></li>
          }
        } @else {
          @for (asset of assets(); track asset.id) {
            <li class="shelf__item"><app-asset-cover-card [asset]="asset" /></li>
          }
          @if (total() > assets().length) {
            <li class="shelf__item shelf__item--more">
              <a
                class="shelf__more"
                routerLink="/gallery"
                [queryParams]="{ view: 'all', category: kind() }"
              >
                {{ 'GALLERY.SHOWCASE.MORE' | translate: { count: total() - assets().length } }}
              </a>
            </li>
          }
        }
      </ul>
    </section>
  `,
})
export class CatalogShelfComponent {
  /** A gallery filter value: a category, or a text tag such as `tafsir`. */
  readonly kind = input.required<string>();
  readonly assets = input<Asset[]>([]);
  readonly total = input(0);
  readonly loading = input(false);

  readonly headingId = computed(() => `shelf-${this.kind()}-title`);
  readonly placeholders = [0, 1, 2, 3];

  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  /** Whether the row holds more than it shows; short shelves get no prev/next buttons. */
  readonly scrollable = signal(false);

  constructor() {
    const measure = () => {
      const el = this.track().nativeElement;
      this.scrollable.set(el.scrollWidth > el.clientWidth + 1);
    };
    // Re-measure once the covers render, and whenever the row is resized.
    afterRenderEffect(() => {
      this.assets();
      this.loading();
      measure();
    });
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      afterRenderEffect({ read: () => observer.observe(this.track().nativeElement) });
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
  }

  /** Moves the row one screenful; `direction` is in reading order, so RTL scrolls the other way. */
  scroll(direction: 1 | -1): void {
    const el = this.track().nativeElement;
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * el.clientWidth * 0.85, behavior: 'smooth' });
  }
}
