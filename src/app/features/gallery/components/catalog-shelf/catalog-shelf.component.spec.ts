import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { Licenses } from '../../../../core/enums/licenses.enum';
import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import type { Asset } from '../../models/assets.model';
import { CatalogShelfComponent } from './catalog-shelf.component';

function asset(id: number): Asset {
  return {
    id,
    category: 'font' as Asset['category'],
    tags: [],
    name: `Font ${id}`,
    description: '',
    publisher: { id: 1, name: 'Publisher' },
    license: Licenses.CC0,
    template: null,
    mushaf_layout: null,
    has_ayah_timings: false,
  };
}

describe('CatalogShelfComponent', () => {
  function render(inputs: { assets?: Asset[]; total?: number; loading?: boolean }) {
    TestBed.configureTestingModule({
      imports: [CatalogShelfComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), appLucideIconsProvider],
    });
    const fixture = TestBed.createComponent(CatalogShelfComponent);
    fixture.componentRef.setInput('kind', 'font');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows its covers, its total and a link to all of its kind', () => {
    const el = render({ assets: [asset(1), asset(2)], total: 2 });

    expect(el.querySelectorAll('app-asset-cover-card').length).toBe(2);
    expect(el.querySelector('.shelf__count')?.textContent?.trim()).toBe('2');
    expect(el.querySelector('.shelf__all')?.getAttribute('href')).toBe(
      '/gallery?view=all&category=font'
    );
    expect(el.querySelector('.shelf__more')).toBeNull();
  });

  it('ends with a "more" tile when the kind holds more than the shelf shows', () => {
    const el = render({ assets: [asset(1), asset(2)], total: 9 });

    expect(el.querySelector('.shelf__more')?.textContent).toContain('GALLERY.SHOWCASE.MORE');
  });

  it('offers prev/next only when the row holds more than it shows', () => {
    const host = (width: string, count: number) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [CatalogShelfComponent, TranslateModule.forRoot()],
        providers: [provideRouter([]), appLucideIconsProvider],
      });
      const fixture = TestBed.createComponent(CatalogShelfComponent);
      const el: HTMLElement = fixture.nativeElement;
      el.style.width = width;
      document.body.appendChild(el);
      fixture.componentRef.setInput('kind', 'font');
      fixture.componentRef.setInput(
        'assets',
        Array.from({ length: count }, (_, i) => asset(i))
      );
      fixture.componentRef.setInput('total', count);
      return fixture;
    };

    const wide = host('2400px', 2);
    wide.detectChanges();
    TestBed.tick(); // runs the after-render measure, then the re-render it triggers
    wide.detectChanges();
    expect(wide.nativeElement.querySelectorAll('.shelf__nav').length).toBe(0);
    wide.nativeElement.remove();

    const narrow = host('320px', 6);
    narrow.detectChanges();
    TestBed.tick(); // runs the after-render measure, then the re-render it triggers
    narrow.detectChanges();
    expect(narrow.nativeElement.querySelectorAll('.shelf__nav').length).toBe(2);
    narrow.nativeElement.remove();
  });

  it('shows placeholders and no count while loading', () => {
    const el = render({ loading: true });

    expect(el.querySelectorAll('.shelf__placeholder').length).toBe(4);
    expect(el.querySelector('.shelf__count')).toBeNull();
  });
});
