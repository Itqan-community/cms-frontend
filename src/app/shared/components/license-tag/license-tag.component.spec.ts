import { TestBed } from '@angular/core/testing';
import { provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideExternalLink, lucideInfo } from '@ng-icons/lucide';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Licenses } from '../../../core/enums/licenses.enum';
import { ViewportService } from '../../../core/services/viewport.service';
import { LicenseTagComponent } from './license-tag.component';

describe('LicenseTagComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LicenseTagComponent, TranslateModule.forRoot()],
      providers: [provideIcons({ lucideChevronDown, lucideExternalLink, lucideInfo })],
    }).compileComponents();
  });

  function render(
    license: Licenses,
    mode: 'default' | 'inline' = 'default'
  ): { fixture: ReturnType<typeof TestBed.createComponent<LicenseTagComponent>>; el: HTMLElement } {
    const fixture = TestBed.createComponent(LicenseTagComponent);
    fixture.componentRef.setInput('license', license);
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement };
  }

  it('links the license name to its Creative Commons deed in Arabic', () => {
    TestBed.inject(TranslateService).use('ar');
    const { el } = render(Licenses.CC_BY_NC_SA);

    const link = el.querySelector<HTMLAnchorElement>('a.license-tag-link');
    expect(link?.getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.ar'
    );
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.querySelector('nz-tag')).not.toBeNull();
  });

  it('follows the selected language', () => {
    const translate = TestBed.inject(TranslateService);
    translate.use('ar');
    const { fixture, el } = render(Licenses.CC0);

    translate.use('en');
    fixture.detectChanges();

    expect(el.querySelector('a.license-tag-link')?.getAttribute('href')).toBe(
      'https://creativecommons.org/publicdomain/zero/1.0/deed.en'
    );
  });

  it('links the license name on mobile too, with no drawer', () => {
    TestBed.inject(TranslateService).use('en');
    TestBed.inject(ViewportService).width.set(390);
    const { el } = render(Licenses.CC_BY);

    expect(el.querySelector('a.license-tag-link')?.getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by/4.0/deed.en'
    );
    expect(el.querySelector('nz-drawer')).toBeNull();
  });

  it('keeps the inline filter tag as an expand toggle with the deed link', () => {
    TestBed.inject(TranslateService).use('ar');
    const { fixture, el } = render(Licenses.CC_BY, 'inline');

    expect(el.querySelector('a.license-tag-link')).toBeNull();
    el.querySelector<HTMLElement>('nz-tag')!.click();
    fixture.detectChanges();

    const deed = el.querySelector<HTMLAnchorElement>('.inline-details a.license-link');
    expect(deed?.getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/deed.ar');
  });
});
