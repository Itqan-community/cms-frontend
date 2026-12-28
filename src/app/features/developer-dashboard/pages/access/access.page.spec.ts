import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { DeveloperAccess } from '../../models/developer-dashboard.models';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';
import { DeveloperAccessPage } from './access.page';

function row(over: Partial<DeveloperAccess> = {}): DeveloperAccess {
  return {
    id: 1,
    status: 'approved',
    intended_use: 'commercial',
    purpose: 'App',
    created_at: '2026-12-01T10:00:00Z',
    decided_at: '2026-12-02T10:00:00Z',
    rejection_reason: null,
    asset: { id: 7, name: 'Tafsir Al-Sadi', category: 'tafsir', publisher_name: 'Itqan' },
    access: {
      granted_at: '2026-12-02T10:00:00Z',
      expires_at: null,
      is_active: true,
      is_expired: false,
      effective_license: 'CC-BY-4.0',
    },
    latest_version: null,
    updated_since_grant: false,
    install_name: null,
    ...over,
  };
}

describe('DeveloperAccessPage', () => {
  let fixture: ComponentFixture<DeveloperAccessPage>;
  let access: jasmine.Spy;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: Router;
  let currentUser: WritableSignal<{ id: string } | null>;

  function render(): HTMLElement {
    fixture = TestBed.createComponent(DeveloperAccessPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    access = jasmine.createSpy('access').and.returnValue(of({ results: [row()], count: 1 }));
    query = new BehaviorSubject(convertToParamMap({}));
    currentUser = signal<{ id: string } | null>({ id: 'u1' });
    await TestBed.configureTestingModule({
      imports: [DeveloperAccessPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: DeveloperDashboardApiService, useValue: { access } },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).use('en');
    router = TestBed.inject(Router);
  });

  it("drops the previous account's rows and loads the new account's when another tab signs in", () => {
    render();
    access.and.returnValue(of({ results: [], count: 0 }));

    currentUser.set({ id: 'u2' });
    fixture.detectChanges();

    expect(access).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.total()).toBe(0);
  });

  it('only clears the rows, with no new request, while a sign-out is finishing', () => {
    render();

    currentUser.set(null);
    fixture.detectChanges();

    expect(access).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.rows()).toEqual([]);
  });

  it('reads ?status= and fetches the first page with it', () => {
    query.next(convertToParamMap({ status: 'rejected' }));
    render();
    expect(access).toHaveBeenCalledWith({ status: 'rejected', page: 1, pageSize: 10 });
  });

  it('puts the chosen filter in the URL and refetches when it changes', () => {
    const navigate = spyOn(router, 'navigate').and.callFake(() => {
      query.next(convertToParamMap({ status: 'pending' }));
      return Promise.resolve(true);
    });
    const root = render();
    expect(access.calls.mostRecent().args[0].status).toBeUndefined();
    (root.querySelector('[data-test="filter-pending"]') as HTMLButtonElement).click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ status: 'pending' });
    expect(access).toHaveBeenCalledTimes(2);
    expect(access.calls.mostRecent().args[0]).toEqual({ status: 'pending', page: 1, pageSize: 10 });
  });

  it('removes the status param from the URL when "All" is chosen', () => {
    query.next(convertToParamMap({ status: 'pending' }));
    const navigate = spyOn(router, 'navigate').and.callFake(() => {
      query.next(convertToParamMap({}));
      return Promise.resolve(true);
    });
    const root = render();
    (root.querySelector('[data-test="filter-all"]') as HTMLButtonElement).click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ status: null });
    expect(access.calls.mostRecent().args[0]).toEqual({
      status: undefined,
      page: 1,
      pageSize: 10,
    });
  });

  it('shows the reason and a view-asset link on a rejected row', () => {
    access.and.returnValue(
      of({
        results: [
          row({
            status: 'rejected',
            rejection_reason: 'Licence unclear',
            access: null,
          }),
        ],
        count: 1,
      })
    );
    const root = render();
    expect(root.querySelector('[data-test="reason"]')?.textContent).toContain('Licence unclear');
    expect(root.querySelector('[data-test="view-asset"]')?.getAttribute('href')).toBe(
      '/gallery/asset/7'
    );
    expect(root.querySelector('[data-test="how-to-get"]')).toBeNull();
  });

  it('shows the licence, how-to-get link, new-version and expired badges on an approved row', () => {
    access.and.returnValue(
      of({
        results: [
          row({
            updated_since_grant: true,
            latest_version: { name: 'v2', published_at: '2026-12-10T00:00:00Z' },
            access: {
              granted_at: '2026-12-02T10:00:00Z',
              expires_at: '2026-12-20T00:00:00Z',
              is_active: false,
              is_expired: true,
              effective_license: 'CC-BY-4.0',
            },
          }),
        ],
        count: 1,
      })
    );
    const root = render();
    expect(root.querySelector('[data-test="license"]')).not.toBeNull();
    const howToGet = root.querySelector('[data-test="how-to-get"]');
    expect(howToGet?.getAttribute('href')).toBe('/gallery/asset/7#get-asset');
    // Not every asset installs with quran-pm: the link names no tool.
    expect(howToGet?.textContent).toContain('DEVELOPER_DASHBOARD.ACCESS_PAGE.HOW_TO_GET');
    expect(root.querySelector('[data-test="new-version"]')).not.toBeNull();
    expect(root.querySelector('[data-test="expired"]')).not.toBeNull();
  });

  it('shows the quran-pm command on an approved row the CLI can install', () => {
    access.and.returnValue(
      of({
        results: [
          row({ id: 1, install_name: 'tafsir-house/main/al-sadi' }),
          row({ id: 2, status: 'pending', access: null, install_name: 'hafs-mushaf' }),
          row({ id: 3 }),
        ],
        count: 3,
      })
    );
    const root = render();
    const installs = root.querySelectorAll('[data-test="install"]');
    expect(installs.length).toBe(1);
    expect(installs[0].querySelector('code')?.textContent).toBe(
      'quran-pm add tafsir-house/main/al-sadi'
    );
  });

  it('hides the quran-pm command once the access expired', () => {
    access.and.returnValue(
      of({
        results: [
          row({
            install_name: 'hafs-mushaf',
            access: {
              granted_at: '2026-12-02T10:00:00Z',
              expires_at: '2026-12-20T00:00:00Z',
              is_active: false,
              is_expired: true,
              effective_license: 'CC-BY-4.0',
            },
          }),
        ],
        count: 1,
      })
    );
    expect(render().querySelector('[data-test="install"]')).toBeNull();
  });

  it('names the category with the gallery label, not the raw slug', () => {
    const root = render();
    const meta = root.querySelector('.access-page__meta')?.textContent ?? '';
    expect(meta).toContain('Itqan · CATEGORIES.tafsir');
  });

  it('teaches with a browse-the-catalog action when there are no requests', () => {
    access.and.returnValue(of({ results: [], count: 0 }));
    const root = render();
    const empty = root.querySelector('[data-test="empty"]');
    expect(empty).not.toBeNull();
    expect(empty?.querySelector('a')?.getAttribute('href')).toBe('/gallery');
  });

  it('shows one inline error with a retry when the list fails', () => {
    access.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Boom' } }))
    );
    const root = render();
    expect(root.querySelector('[data-test="error"]')).not.toBeNull();
    access.and.returnValue(of({ results: [row()], count: 1 }));
    (root.querySelector('[data-test="retry"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-test="row"]').length).toBe(1);
  });
});
