import { isPlatformServer } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { ViewportService } from '../../../../core/services/viewport.service';
import { AssetCardSkeletonComponent } from '../../../../shared/components/asset-card-skeleton/asset-card-skeleton.component';
import { FiltersComponent } from '../../../../shared/components/filters/filters.component';
import { StateMessageComponent } from '../../../../shared/components/state-message/state-message.component';
import { getPublisherId } from '../../../../shared/utils/publisherhost.util';
import { Asset } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import { AssetCardComponent } from '../asset-card/asset-card.component';

@Component({
  selector: 'app-assets-listing',
  imports: [
    FiltersComponent,
    AssetCardComponent,
    AssetCardSkeletonComponent,
    StateMessageComponent,
    TranslateModule,
    NzPaginationModule,
  ],
  templateUrl: './assets-listing.component.html',
  styleUrl: './assets-listing.component.less',
})
export class AssetsListingComponent {
  private readonly assetsService = inject(AssetsService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly viewportService = inject(ViewportService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  isServer = isPlatformServer(this.platformId);
  publisherId = getPublisherId();

  assets = signal<Asset[]>([]);
  loading = signal<boolean>(false);
  errorState = signal<boolean>(false);
  categoriesSelection = signal<string[]>([]);
  searchQuery = signal<string>('');
  licensesSelection = signal<string[]>([]);

  readonly page = signal(1);
  readonly pageSize = signal(12);
  readonly total = signal(0);
  readonly pageSizeOptions: number[] = [12, 24, 48];

  hasActiveFilters = computed(
    () =>
      this.searchQuery().trim().length > 0 ||
      this.categoriesSelection().length > 0 ||
      this.licensesSelection().length > 0
  );

  /** The search and categories the page opened with (`?q=`, `?category=`), for the filters. */
  readonly initialSearch: string;
  readonly initialCategories: string[];

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    this.initialSearch = params.get('q') ?? '';
    this.initialCategories = params.getAll('category');
    this.searchQuery.set(this.initialSearch);
    this.categoriesSelection.set(this.initialCategories);
    this.getAssets();
  }

  /** Keeps the browse view's search and categories in the URL, so it can be shared. */
  private syncUrl(): void {
    const q = this.searchQuery().trim();
    const category = this.categoriesSelection();
    void this.router.navigate([], {
      relativeTo: this.route,
      // `view` keeps the grid open once the last filter is cleared (else it falls back to the showcase).
      queryParams: { view: 'all', q: q || null, category: category.length ? category : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  getSkeletonArray() {
    if (this.isServer) {
      return [];
    }
    const count = this.viewportService.isMobile() ? 4 : 8;
    return Array.from({ length: count });
  }

  getAssets() {
    this.loading.set(true);
    this.errorState.set(false);
    this.assetsService
      .getAssets(
        this.categoriesSelection(),
        this.searchQuery(),
        this.licensesSelection(),
        this.publisherId,
        this.page(),
        this.pageSize()
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.assets.set(response.results);
          this.total.set(response.count ?? response.results.length);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorState.set(true);
          this.assets.set([]);
          this.total.set(0);
        },
      });
  }

  searchQueryChange(event: string) {
    this.searchQuery.set(event);
    this.page.set(1);
    this.syncUrl();
    this.getAssets();
  }
  categoriesSelectionChange(event: string[]) {
    this.categoriesSelection.set(event);
    this.page.set(1);
    this.syncUrl();
    this.getAssets();
  }
  licensesSelectionChange(event: string[]) {
    this.licensesSelection.set(event);
    this.page.set(1);
    this.getAssets();
  }

  onPageChange(index: number): void {
    this.page.set(index);
    this.getAssets();
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
    this.getAssets();
  }
}
