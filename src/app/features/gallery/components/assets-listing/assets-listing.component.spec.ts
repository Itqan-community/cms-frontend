import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import { AssetsService } from '../../services/assets.service';
import { AssetsListingComponent } from './assets-listing.component';

describe('AssetsListingComponent URL state', () => {
  let getAssets: jasmine.Spy;

  async function render(url: string) {
    getAssets = jasmine.createSpy('getAssets').and.returnValue(of({ results: [], count: 0 }));
    TestBed.configureTestingModule({
      imports: [AssetsListingComponent, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideRouter([{ path: 'gallery', component: AssetsListingComponent }]),
        appLucideIconsProvider,
        { provide: AssetsService, useValue: { getAssets } },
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
});
