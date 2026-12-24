import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of } from 'rxjs';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { appLucideIconsProvider } from '../../../../icons/provide-app-lucide-icons';
import { IssuesService } from '../../../admin/issues/services/issues.service';
import type { AssetAccessStatus, AssetDetails } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import { AssetDetailsPage } from './asset-details.page';

describe('AssetDetailsPage actions', () => {
  function asset(overrides: Partial<AssetDetails> = {}): AssetDetails {
    return {
      id: 7,
      category: 'text',
      tags: [],
      name: 'Tafsir',
      description: '',
      long_description: '',
      thumbnail_url: '',
      publisher: { id: 1, name: 'Publisher', description: '' },
      resource: { id: 3 },
      license: 'CC0',
      is_open_access: false,
      access_status: null,
      snapshots: [],
      available_languages: [],
      template: null,
      mushaf_layout: null,
      package: { slug: 'tafsir-jalalayn', languages: [{ language: 'ar', is_source: true }] },
      ...overrides,
    };
  }

  function render(details: AssetDetails, loggedIn: boolean, fragment: string | null = null) {
    TestBed.configureTestingModule({
      imports: [AssetDetailsPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        appLucideIconsProvider,
        {
          provide: AssetsService,
          useValue: { getAssetDetails: () => of(details), getFileStructure: () => of(null) },
        },
        { provide: IssuesService, useValue: {} },
        {
          provide: AuthService,
          useValue: { isLoggedIn: () => loggedIn, currentUser: signal(null) },
        },
      ],
    });
    TestBed.overrideProvider(NzModalService, {
      useValue: jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']),
    });
    Object.defineProperty(TestBed.inject(ActivatedRoute).snapshot, 'fragment', {
      value: fragment,
    });
    const fixture = TestBed.createComponent(AssetDetailsPage);
    fixture.detectChanges();
    return fixture;
  }

  function requestButton(el: HTMLElement): HTMLButtonElement | null {
    return el.querySelector('.request-access-button');
  }

  it('renders the long description as Markdown in its own card', () => {
    const el: HTMLElement = render(
      asset({ long_description: '## Sources\n\n**Jalalayn** tafsir' }),
      false
    ).nativeElement;

    expect(el.querySelector('.about-card h2')?.textContent).toContain('GALLERY.ABOUT');
    expect(el.querySelector('.about-card .markdown strong')?.textContent).toBe('Jalalayn');
  });

  it('shows no description card when the long description is empty', () => {
    const el: HTMLElement = render(asset({ long_description: '  ' }), false).nativeElement;

    expect(el.querySelector('.about-card')).toBeNull();
  });

  it('opens the license deed on Creative Commons in the selected language', () => {
    const fixture = render(asset({ license: 'CC-BY-SA' }), false);
    TestBed.inject(TranslateService).use('en');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const link = el.querySelector<HTMLAnchorElement>('a.view-license-link');
    expect(link?.getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by-sa/4.0/deed.en'
    );
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(el.querySelector('a[href^="/license"]')).toBeNull();
  });

  it('has no download button', () => {
    const el: HTMLElement = render(asset({ access_status: 'approved' }), true).nativeElement;

    expect(el.querySelector('[class*="download"]')).toBeNull();
    expect(el.textContent).not.toContain('DOWNLOAD');
  });

  it('scrolls to the #get-asset fragment once the asset has loaded', () => {
    const scrolled: string[] = [];
    spyOn(HTMLElement.prototype, 'scrollIntoView').and.callFake(function (this: HTMLElement) {
      scrolled.push(this.id);
    });

    render(asset(), true, 'get-asset');
    TestBed.tick();

    expect(scrolled).toEqual(['get-asset']);
  });

  it('does not scroll when the URL has no fragment', () => {
    const scroll = spyOn(HTMLElement.prototype, 'scrollIntoView');

    render(asset(), true);

    expect(scroll).not.toHaveBeenCalled();
  });

  it('shows the install command with a copy button', () => {
    const el: HTMLElement = render(asset(), false).nativeElement;

    expect(el.querySelector('.get-asset-card code')?.textContent?.trim()).toBe(
      'quran-pm add tafsir-jalalayn'
    );
    expect(el.querySelector('.get-asset-card .copy-button')).not.toBeNull();
  });

  it('sends a logged-out user to log in from "Request access"', () => {
    const fixture = render(asset(), false);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    requestButton(fixture.nativeElement)!.click();

    expect(navigate).toHaveBeenCalledWith(['/account/login'], jasmine.any(Object));
  });

  it('opens the request form when access was not requested', () => {
    const fixture = render(asset({ access_status: 'not_requested' }), true);

    requestButton(fixture.nativeElement)!.click();

    expect(fixture.componentInstance.isModalVisible()).toBeTrue();
  });

  for (const status of ['pending', 'rejected'] as AssetAccessStatus[]) {
    it(`disables "Request access" while the request is ${status}`, () => {
      const el: HTMLElement = render(asset({ access_status: status }), true).nativeElement;

      expect(requestButton(el)?.disabled).toBeTrue();
    });
  }

  it('hides "Request access" once access is approved', () => {
    const el: HTMLElement = render(asset({ access_status: 'approved' }), true).nativeElement;

    expect(requestButton(el)).toBeNull();
    expect(el.textContent).toContain('GALLERY.ACCESS_APPROVED_HINT');
  });

  it('hides "Request access" on open-access assets', () => {
    const el: HTMLElement = render(asset({ is_open_access: true }), false).nativeElement;

    expect(requestButton(el)).toBeNull();
  });
});
