import { Component, computed, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { SeoService } from '../../../../core/services/seo.service';
import { AssetsListingComponent } from '../../components/assets-listing/assets-listing.component';
import { CatalogShowcaseComponent } from '../../components/catalog-showcase/catalog-showcase.component';
import { DeveloperJourneyComponent } from '../../components/developer-journey/developer-journey.component';

@Component({
  selector: 'app-gallery-page',
  standalone: true,
  templateUrl: './gallery.page.html',
  styleUrls: ['./gallery.page.less'],
  imports: [
    AssetsListingComponent,
    CatalogShowcaseComponent,
    DeveloperJourneyComponent,
    RouterLink,
    TranslateModule,
  ],
})
export class GalleryPage implements OnInit {
  private readonly seo = inject(SeoService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap);

  /** The showcase is the front page; a search, a category or `?view=all` opens the filtered grid. */
  readonly browsing = computed(() => {
    const p = this.params();
    return !!p && (p.has('view') || p.has('q') || p.has('category'));
  });

  ngOnInit(): void {
    this.setSeo(this.translate.currentLang || 'ar');
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => this.setSeo(e.lang));
  }

  private setSeo(lang: string): void {
    const isAr = lang === 'ar';
    this.seo.setSeo({
      title: isAr ? 'مكتبة الأصول القرآنية | فنار' : 'Assets Library | Fanar',
      description: isAr
        ? 'تصفح وابحث في مكتبة الأصول القرآنية: مصاحف، تلاوات، تفاسير، وترجمات مفتوحة المصدر.'
        : 'Browse and search the Fanar assets library: Mushafs, recitations, tafsir, and translations, open for reuse.',
      path: '/gallery',
    });
  }
}
