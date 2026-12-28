import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { DeveloperReport } from '../../models/developer-dashboard.models';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';
import { DeveloperReportsPage } from './reports.page';

function row(over: Partial<DeveloperReport> = {}): DeveloperReport {
  return {
    id: 5,
    status: 'under_review',
    description: 'Wrong text',
    context_label: 'Al-Mulk, ayah 3',
    created_at: '2026-12-01T10:00:00Z',
    last_activity_at: '2026-12-02T10:00:00Z',
    comment_count: 2,
    awaiting_reply: true,
    asset: { id: 7, name: 'Tafsir Al-Sadi', category: 'tafsir', publisher_name: 'Itqan' },
    ...over,
  };
}

describe('DeveloperReportsPage', () => {
  let fixture: ComponentFixture<DeveloperReportsPage>;
  let reports: jasmine.Spy;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: Router;
  let currentUser: WritableSignal<{ id: string } | null>;

  function render(): HTMLElement {
    fixture = TestBed.createComponent(DeveloperReportsPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    reports = jasmine.createSpy('reports').and.returnValue(of({ results: [row()], count: 1 }));
    query = new BehaviorSubject(convertToParamMap({}));
    currentUser = signal<{ id: string } | null>({ id: 'u1' });
    await TestBed.configureTestingModule({
      imports: [DeveloperReportsPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: DeveloperDashboardApiService, useValue: { reports } },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).use('en');
    router = TestBed.inject(Router);
  });

  it("drops the previous account's rows and loads the new account's when another tab signs in", () => {
    render();
    reports.and.returnValue(of({ results: [], count: 0 }));

    currentUser.set({ id: 'u2' });
    fixture.detectChanges();

    expect(reports).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.total()).toBe(0);
  });

  it('only clears the rows, with no new request, while a sign-out is finishing', () => {
    render();

    currentUser.set(null);
    fixture.detectChanges();

    expect(reports).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.rows()).toEqual([]);
  });

  it('reads ?status= and fetches the first page with it', () => {
    query.next(convertToParamMap({ status: 'resolved' }));
    render();
    expect(reports).toHaveBeenCalledWith({ status: 'resolved', page: 1, pageSize: 10 });
  });

  it('puts the chosen filter in the URL and refetches when it changes', () => {
    const navigate = spyOn(router, 'navigate').and.callFake(() => {
      query.next(convertToParamMap({ status: 'pending' }));
      return Promise.resolve(true);
    });
    const root = render();
    (root.querySelector('[data-test="filter-pending"]') as HTMLButtonElement).click();
    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ status: 'pending' });
    expect(reports.calls.mostRecent().args[0]).toEqual({
      status: 'pending',
      page: 1,
      pageSize: 10,
    });
  });

  it('shows the asset link, context, replies and the awaiting-reply tag', () => {
    const root = render();
    const item = root.querySelector('[data-test="row"]') as HTMLElement;
    expect(item.querySelector('a')?.getAttribute('href')).toBe('/account/reports/5');
    expect(item.textContent).toContain('Tafsir Al-Sadi');
    expect(item.textContent).toContain('Al-Mulk, ayah 3');
    expect(item.querySelector('[data-test="awaiting"]')).not.toBeNull();
  });

  it('shows the description summary on one dir=auto line', () => {
    const root = render();
    const summary = root.querySelector('[data-test="row"] [data-test="summary"]') as HTMLElement;
    expect(summary.getAttribute('dir')).toBe('auto');
    expect(summary.textContent?.trim()).toBe('Wrong text');
    expect(getComputedStyle(summary).whiteSpace).toBe('nowrap');
    expect(getComputedStyle(summary).textOverflow).toBe('ellipsis');
  });

  it('hides the awaiting-reply tag when nothing is waiting', () => {
    reports.and.returnValue(of({ results: [row({ awaiting_reply: false })], count: 1 }));
    const root = render();
    expect(root.querySelector('[data-test="awaiting"]')).toBeNull();
  });

  it('explains where reports come from when there are none', () => {
    reports.and.returnValue(of({ results: [], count: 0 }));
    const root = render();
    expect(root.querySelector('[data-test="empty"]')).not.toBeNull();
  });

  it('shows one inline error with a retry when the list fails', () => {
    reports.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Boom' } }))
    );
    const root = render();
    expect(root.querySelectorAll('[data-test="error"]').length).toBe(1);
    reports.and.returnValue(of({ results: [row()], count: 1 }));
    (root.querySelector('[data-test="retry"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-test="row"]').length).toBe(1);
  });

  it('falls back to the generic title when a row has neither asset nor context', () => {
    reports.and.returnValue(of({ results: [row({ asset: null, context_label: '' })], count: 1 }));
    const root = render();
    expect(root.querySelector('[data-test="row"] a')?.textContent?.trim()).toBe(
      'DEVELOPER_DASHBOARD.REPORT_DETAIL.TITLE'
    );
  });
});
