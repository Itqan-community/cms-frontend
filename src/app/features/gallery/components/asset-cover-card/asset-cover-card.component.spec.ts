import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { Licenses } from '../../../../core/enums/licenses.enum';
import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import type { Asset } from '../../models/assets.model';
import { AssetCoverCardComponent, assetKind } from './asset-cover-card.component';

function asset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: 7,
    category: 'recitation' as Asset['category'],
    tags: [],
    name: 'Hafs an Asim',
    description: '',
    publisher: { id: 3, name: 'Recitations Center' },
    license: Licenses.CC0,
    is_open_access: true,
    template: null,
    mushaf_layout: null,
    has_ayah_timings: true,
    timing_level: 'ayah',
    reciter: { id: 2, name: 'Badr Al-Turki' },
    ...overrides,
  };
}

describe('AssetCoverCardComponent', () => {
  function render(value: Asset) {
    TestBed.configureTestingModule({
      imports: [AssetCoverCardComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), appLucideIconsProvider],
    });
    const fixture = TestBed.createComponent(AssetCoverCardComponent);
    fixture.componentRef.setInput('asset', value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('links the whole card to the asset page and colours it by kind', () => {
    const el = render(asset());

    const link = el.querySelector('a.cover-card');
    expect(link?.getAttribute('href')).toBe('/gallery/asset/7');
    expect(link?.getAttribute('data-kind')).toBe('recitation');
    expect(el.querySelector('.cover-card__title')?.textContent?.trim()).toBe('Hafs an Asim');
  });

  it('leads a recitation with its reciter and keeps the publisher underneath', () => {
    const el = render(asset());

    expect(el.querySelector('.cover-card__badge--timing')?.textContent).toContain(
      'TIMING_LEVEL.AYAH'
    );

    expect(el.querySelector('.cover-card__by')?.textContent?.trim()).toBe('Badr Al-Turki');
    expect(el.querySelector('.cover-card__publisher')?.textContent?.trim()).toBe(
      'Recitations Center'
    );
    expect(el.querySelector('.cover-card__badge')).not.toBeNull();
  });

  it('leads other assets with their publisher and shows no badges they lack', () => {
    const el = render(
      asset({
        category: 'text' as Asset['category'],
        tags: [{ slug: 'tafsir', name: 'Tafsir' }],
        reciter: null,
        is_open_access: false,
        timing_level: null,
      })
    );

    expect(el.querySelector('a.cover-card')?.getAttribute('data-kind')).toBe('tafsir');
    expect(el.querySelector('.cover-card__by')?.textContent?.trim()).toBe('Recitations Center');
    expect(el.querySelector('.cover-card__publisher')).toBeNull();
    expect(el.querySelector('.cover-card__badge')).toBeNull();
  });

  it('names a text asset without tags by its category', () => {
    expect(assetKind({ category: 'text' as Asset['category'], tags: [] })).toBe('text');
  });
});
