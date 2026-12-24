import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of, throwError } from 'rxjs';

import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import { AssetsService } from '../../services/assets.service';
import { AssetsListingComponent } from './assets-listing.component';

describe('AssetsListingComponent URL state', () => {
  let getAssets: jasmine.Spy;
  let getRecitationFilterOptions: jasmine.Spy;
  let optionsResponse: Observable<unknown>;

  beforeEach(() => {
    optionsResponse = of({ riwayahs: [], qiraahs: [], bitrates: [] });
  });

  async function render(url: string) {
    getAssets = jasmine.createSpy('getAssets').and.returnValue(of({ results: [], count: 0 }));
    getRecitationFilterOptions = jasmine
      .createSpy('getRecitationFilterOptions')
      .and.returnValue(optionsResponse);
    TestBed.configureTestingModule({
      imports: [AssetsListingComponent, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideRouter([{ path: 'gallery', component: AssetsListingComponent }]),
        appLucideIconsProvider,
        { provide: AssetsService, useValue: { getAssets, getRecitationFilterOptions } },
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(AssetsListingComponent);
    fixture.detectChanges();
    return { fixture, router };
  }

  it('opens with the search and categories from the URL', async () => {
    await render('/gallery?view=all&q=badr&category=recitation&category=mushaf');

    const [categories, search] = getAssets.calls.mostRecent().args;
    expect(categories).toEqual(['recitation', 'mushaf']);
    expect(search).toBe('badr');
  });

  it('writes a new category choice back to the URL and keeps the view', async () => {
    const { fixture, router } = await render('/gallery?view=all');

    fixture.componentInstance.categoriesSelectionChange(['font']);
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.getAll('category')).toEqual(['font']);
    expect(params.get('view')).toBe('all');
    expect(params.has('q')).toBeFalse();
  });

  it('stays on the grid when the last filter is cleared', async () => {
    const { fixture, router } = await render('/gallery?q=badr');

    fixture.componentInstance.searchQueryChange('');
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.get('view')).toBe('all');
    expect(params.has('q')).toBeFalse();
  });

  it('opens with the recitation filters from the URL, dropping bad values', async () => {
    await render(
      '/gallery?view=all&category=recitation&timing_level=word&timing_level=letter&riwayah=3&riwayah=x&qiraah=1&kbps=320&kbps=0'
    );

    const recitation = getAssets.calls.mostRecent().args[6];
    expect(recitation).toEqual({
      timingLevels: ['word'],
      riwayahIds: [3],
      qiraahIds: [1],
      bitrateKbps: [320],
    });
  });

  it('ignores recitation filters in the URL when recitations are not picked', async () => {
    await render('/gallery?view=all&category=mushaf&timing_level=word');

    expect(getAssets.calls.mostRecent().args[6]).toBeUndefined();
  });

  it('writes recitation filters to the URL and reloads from page one', async () => {
    const { fixture, router } = await render('/gallery?view=all&category=recitation');
    fixture.componentInstance.page.set(3);

    fixture.componentInstance.recitationFiltersChange({
      timingLevels: ['ayah', 'none'],
      riwayahIds: [],
      qiraahIds: [2],
      bitrateKbps: [192],
    });
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.getAll('timing_level')).toEqual(['ayah', 'none']);
    expect(params.getAll('qiraah')).toEqual(['2']);
    expect(params.getAll('kbps')).toEqual(['192']);
    expect(params.has('riwayah')).toBeFalse();
    expect(getAssets.calls.mostRecent().args[4]).toBe(1);
  });

  it('clears the recitation filters when recitations are unpicked', async () => {
    const { fixture, router } = await render(
      '/gallery?view=all&category=recitation&timing_level=word'
    );

    fixture.componentInstance.categoriesSelectionChange(['mushaf']);
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.has('timing_level')).toBeFalse();
    expect(fixture.componentInstance.recitationFilters().timingLevels).toEqual([]);
    expect(getAssets.calls.mostRecent().args[6]).toBeUndefined();
  });

  it('shows the backend message inline when the filter options fail to load', async () => {
    optionsResponse = throwError(
      () => new HttpErrorResponse({ status: 503, error: { message: 'تعذّر تحميل الخيارات' } })
    );

    const { fixture } = await render('/gallery?view=all');

    expect(fixture.componentInstance.recitationFilterOptionsError()).toBe('تعذّر تحميل الخيارات');
  });
});
