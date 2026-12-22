import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxComponent, NzCheckboxGroupComponent } from 'ng-zorro-antd/checkbox';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzInputModule } from 'ng-zorro-antd/input';
import { Subject, debounceTime, distinctUntilChanged, merge, of, takeUntil } from 'rxjs';
import { GALLERY_CATEGORY_ORDER } from '../../../core/enums/categories.enum';
import { Licenses } from '../../../core/enums/licenses.enum';
import { NgIcon } from '@ng-icons/core';
import { LicenseTagComponent } from '../license-tag/license-tag.component';
import { RecitationFiltersComponent } from '../recitation-filters/recitation-filters.component';
import {
  EMPTY_RECITATION_FILTERS,
  RecitationFilterOptions,
  RecitationFilters,
} from '../recitation-filters/recitation-filters.model';
import { Categories } from '../../../core/enums/categories.enum';

import { ViewportService } from '../../../core/services/viewport.service';

@Component({
  selector: 'app-filters',
  imports: [
    NzInputModule,
    NzButtonModule,
    NzDrawerModule,
    TranslatePipe,
    NgTemplateOutlet,
    NzCheckboxGroupComponent,
    NzCheckboxComponent,
    FormsModule,
    LicenseTagComponent,
    RecitationFiltersComponent,
    NgIcon,
  ],
  templateUrl: './filters.component.html',
  styleUrl: './filters.component.less',
})
export class FiltersComponent implements OnInit, OnDestroy {
  private readonly translate = inject(TranslateService);
  private readonly viewportService = inject(ViewportService);
  private readonly destroy$ = new Subject<void>();
  private readonly searchSubject$ = new Subject<string>();

  private readonly translationTick = signal(0);

  readonly categoriesOptions = computed(() => {
    this.translationTick();
    return GALLERY_CATEGORY_ORDER.map((value) => ({
      label: this.translate.instant(`CATEGORIES.${value}`),
      value,
    }));
  });
  readonly licensesOptions = [
    { label: `LICENSES_LABELS.${Licenses.CC0}`, value: Licenses.CC0 },
    { label: `LICENSES_LABELS.${Licenses.CC_BY}`, value: Licenses.CC_BY },
    {
      label: `LICENSES_LABELS.${Licenses.CC_BY_SA}`,
      value: Licenses.CC_BY_SA,
    },
    {
      label: `LICENSES_LABELS.${Licenses.CC_BY_ND}`,
      value: Licenses.CC_BY_ND,
    },
    {
      label: `LICENSES_LABELS.${Licenses.CC_BY_NC}`,
      value: Licenses.CC_BY_NC,
    },
    {
      label: `LICENSES_LABELS.${Licenses.CC_BY_NC_SA}`,
      value: Licenses.CC_BY_NC_SA,
    },
    {
      label: `LICENSES_LABELS.${Licenses.CC_BY_NC_ND}`,
      value: Licenses.CC_BY_NC_ND,
    },
  ];

  /** Starting values, e.g. from the URL; read once on init. */
  readonly initialSearch = input('');
  readonly initialCategories = input<string[]>([]);

  searchQuery = signal<string>('');
  searchQueryChange = output<string>();

  categoriesSelection = signal<string[]>([]);
  categoriesSelectionChange = output<string[]>();

  licensesSelection = signal<string[]>([]);
  licensesSelectionChange = output<string[]>();

  /** Turns on the recitation filter group (the gallery); it shows while recitations are picked. */
  readonly recitationFiltersEnabled = input(false);
  readonly recitationFilterOptions = input<RecitationFilterOptions | null>(null);
  readonly recitationFilterOptionsError = input<string | null>(null);
  readonly recitationFilters = input<RecitationFilters>(EMPTY_RECITATION_FILTERS);
  recitationFiltersChange = output<RecitationFilters>();

  readonly showRecitationFilters = computed(
    () =>
      this.recitationFiltersEnabled() && this.categoriesSelection().includes(Categories.RECITATION)
  );

  readonly isMobileView = this.viewportService.isMobile;
  showFiltersDrawer = signal(false);

  constructor() {
    merge(this.translate.onLangChange, this.translate.onTranslationChange, of(null))
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.translationTick.update((n) => n + 1);
      });

    // Set up debounced search with 300ms delay
    this.searchSubject$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((query) => {
        this.searchQueryChange.emit(query);
      });
  }

  ngOnInit(): void {
    this.searchQuery.set(this.initialSearch());
    this.categoriesSelection.set(this.initialCategories());
  }

  toggleFiltersDrawer() {
    this.showFiltersDrawer.update((v) => !v);
  }

  onSearchQueryChange(event: string) {
    this.searchQuery.set(event);
    this.searchSubject$.next(event);
  }

  onCategoriesSelectionChange(event: string[]) {
    this.categoriesSelectionChange.emit(event);
  }

  onLicensesSelectionChange(event: string[]) {
    this.licensesSelectionChange.emit(event);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
