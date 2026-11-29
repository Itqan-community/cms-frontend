import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { Categories } from '../../../../core/enums/categories.enum';
import { getPublisherId } from '../../../../shared/utils/publisherhost.util';
import { Asset } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import { CatalogShelfComponent } from '../catalog-shelf/catalog-shelf.component';

/** Shelves in display order: the most-held kinds first. Values are gallery filter values. */
export const SHOWCASE_SHELVES: string[] = [
  Categories.RECITATION,
  Categories.MUSHAF,
  'tafsir',
  'translation',
  Categories.FONT,
  Categories.TAJWEED,
  Categories.PROGRAM,
];
/** Covers per shelf; the rest is one "see all" away. */
export const SHOWCASE_SHELF_SIZE = 10;

interface Shelf {
  kind: string;
  assets: Asset[];
  total: number;
}

/**
 * The catalog's front page: a hero with search and the size of the collection, then one shelf per
 * kind of asset. One list call per shelf, all in parallel; a shelf whose call fails or comes back
 * empty is left out, and the page only shows an error when every call failed.
 */
@Component({
  selector: 'app-catalog-showcase',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIcon, TranslatePipe, CatalogShelfComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './catalog-showcase.component.less',
  templateUrl: './catalog-showcase.component.html',
})
export class CatalogShowcaseComponent {
  private readonly assetsService = inject(AssetsService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly publisherId = getPublisherId();

  readonly kinds = SHOWCASE_SHELVES;
  readonly loading = signal(true);
  readonly failed = signal(false);
  private readonly loaded = signal<Shelf[]>([]);

  readonly shelves = computed(() => this.loaded().filter((s) => s.total > 0));
  readonly total = computed(() => this.shelves().reduce((sum, s) => sum + s.total, 0));

  query = '';

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    forkJoin(
      this.kinds.map((kind) =>
        this.assetsService.getAssets([kind], '', [], this.publisherId, 1, SHOWCASE_SHELF_SIZE).pipe(
          map((res): Shelf | null => ({
            kind,
            assets: res.results,
            total: res.count ?? res.results.length,
          })),
          catchError(() => of(null))
        )
      )
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((results) => {
        const shelves = results.filter((s): s is Shelf => s !== null);
        this.loaded.set(shelves);
        this.failed.set(shelves.length === 0);
        this.loading.set(false);
      });
  }

  /** Scrolls to a shelf; a bare `#shelf-…` link would resolve against the base href and leave. */
  jump(event: Event, kind: string): void {
    event.preventDefault();
    const shelf = document.getElementById(`shelf-${kind}`);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    shelf?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    shelf?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  }

  search(): void {
    const q = this.query.trim();
    void this.router.navigate(['/gallery'], { queryParams: { view: 'all', q: q || null } });
  }
}
