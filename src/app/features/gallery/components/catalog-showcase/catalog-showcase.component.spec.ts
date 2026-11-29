import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { Licenses } from '../../../../core/enums/licenses.enum';
import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import type { ApiAssets, Asset } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import {
  CatalogShowcaseComponent,
  SHOWCASE_SHELF_SIZE,
  SHOWCASE_SHELVES,
} from './catalog-showcase.component';

function asset(id: number): Asset {
  return {
    id,
    category: 'recitation' as Asset['category'],
    tags: [],
    name: `Asset ${id}`,
    description: '',
    publisher: { id: 1, name: 'Publisher' },
    license: Licenses.CC0,
    template: null,
    mushaf_layout: null,
    has_ayah_timings: false,
  };
}

describe('CatalogShowcaseComponent', () => {
  let getAssets: jasmine.Spy;

  /** `byKind` answers each shelf's call; a kind left out comes back empty, `'fail'` errors. */
  function render(byKind: Record<string, ApiAssets | 'fail'>) {
    getAssets = jasmine.createSpy('getAssets').and.callFake((categories: string[]) => {
      const answer = byKind[categories[0]] ?? { results: [], count: 0 };
      return answer === 'fail' ? throwError(() => new Error('down')) : of(answer);
    });
    TestBed.configureTestingModule({
      imports: [CatalogShowcaseComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        appLucideIconsProvider,
        { provide: AssetsService, useValue: { getAssets } },
      ],
    });
    const fixture = TestBed.createComponent(CatalogShowcaseComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('asks for one shelf of each kind, in parallel and capped in size', () => {
    render({});

    expect(getAssets.calls.count()).toBe(SHOWCASE_SHELVES.length);
    for (const call of getAssets.calls.all()) {
      expect(call.args[4]).toBe(1);
      expect(call.args[5]).toBe(SHOWCASE_SHELF_SIZE);
    }
  });

  it('shows only kinds that hold assets, totalled in the hero', () => {
    const fixture = render({
      recitation: { results: [asset(1), asset(2)], count: 75 },
      font: { results: [asset(3)], count: 7 },
    });
    const el: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.shelves().map((s) => s.kind)).toEqual(['recitation', 'font']);
    expect(el.querySelectorAll('app-catalog-shelf').length).toBe(2);
    expect(fixture.componentInstance.total()).toBe(82);
  });

  it('drops a failed shelf but keeps the rest', () => {
    const fixture = render({ recitation: 'fail', font: { results: [asset(3)], count: 1 } });

    expect(fixture.componentInstance.failed()).toBeFalse();
    expect(fixture.componentInstance.shelves().map((s) => s.kind)).toEqual(['font']);
  });

  it('shows an error with a retry only when every shelf failed', () => {
    const fixture = render(Object.fromEntries(SHOWCASE_SHELVES.map((k) => [k, 'fail' as const])));
    const el: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.failed()).toBeTrue();
    expect(el.querySelector('.showcase-failed button')).not.toBeNull();
  });

  it('opens the filtered grid with the search', () => {
    const fixture = render({});
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    fixture.componentInstance.query = '  badr ';
    fixture.componentInstance.search();

    expect(navigate).toHaveBeenCalledWith(['/gallery'], {
      queryParams: { view: 'all', q: 'badr' },
    });
  });
});
