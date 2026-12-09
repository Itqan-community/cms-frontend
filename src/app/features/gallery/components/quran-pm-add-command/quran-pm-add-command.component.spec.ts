import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideCopy, lucideExternalLink, lucideTerminal } from '@ng-icons/lucide';
import { TranslateModule } from '@ngx-translate/core';

import type { AssetPackage } from '../../models/assets.model';
import { QURAN_PM_URL, QuranPmAddCommandComponent } from './quran-pm-add-command.component';

describe('QuranPmAddCommandComponent', () => {
  const pkg: AssetPackage = {
    slug: 'tafsir-jalalayn',
    languages: [
      { language: 'ar', is_source: true },
      { language: 'en', is_source: false },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuranPmAddCommandComponent, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideIcons({ lucideCheck, lucideCopy, lucideExternalLink, lucideTerminal }),
      ],
    }).compileComponents();
  });

  function render(language: string | null) {
    const fixture = TestBed.createComponent(QuranPmAddCommandComponent);
    fixture.componentRef.setInput('package', pkg);
    fixture.componentRef.setInput('language', language);
    fixture.detectChanges();
    return fixture;
  }

  it('shows `quran-pm add <slug>` for the source language', () => {
    const el: HTMLElement = render('ar').nativeElement;

    expect(el.querySelector('code')?.textContent?.trim()).toBe('quran-pm add tafsir-jalalayn');
  });

  it('names a community package through its shelf', () => {
    const fixture = render('en');
    fixture.componentRef.setInput('shelf', 'tafsir-center/notes');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('code')?.textContent?.trim()).toBe(
      'quran-pm add tafsir-center/notes/tafsir-jalalayn --language en'
    );
  });

  it('adds --language for another installable language', () => {
    const el: HTMLElement = render('en').nativeElement;

    expect(el.querySelector('code')?.textContent?.trim()).toBe(
      'quran-pm add tafsir-jalalayn --language en'
    );
  });

  it('falls back to the source language when the selected one is not installable', () => {
    const el: HTMLElement = render('fr').nativeElement;

    expect(el.querySelector('code')?.textContent?.trim()).toBe('quran-pm add tafsir-jalalayn');
  });

  it('names the language when the asset has no installable source language', () => {
    const fixture = TestBed.createComponent(QuranPmAddCommandComponent);
    fixture.componentRef.setInput('package', {
      slug: 'quran-fr',
      languages: [{ language: 'fr', is_source: false }],
    });
    fixture.componentRef.setInput('language', null);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('code')?.textContent?.trim()).toBe(
      'quran-pm add quran-fr --language fr'
    );
  });

  it('copies the command to the clipboard', async () => {
    const writeText = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    const fixture = render('en');

    (fixture.nativeElement.querySelector('.copy-button') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(writeText).toHaveBeenCalledWith('quran-pm add tafsir-jalalayn --language en');
  });

  it('links to the quran-pm CLI for users who do not have it', () => {
    const link: HTMLAnchorElement = render('ar').nativeElement.querySelector('.get-cli-link');

    expect(link.href).toBe(QURAN_PM_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });
});
