import { WritableSignal, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { DeveloperReportDetail } from '../../models/developer-dashboard.models';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';
import { ReportDraftsService } from '../../services/report-drafts.service';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { DeveloperReportDetailPage } from './report-detail.page';

function detail(over: Partial<DeveloperReportDetail> = {}): DeveloperReportDetail {
  return {
    id: 5,
    status: 'under_review',
    description: 'Line one\nLine two <b>x</b>',
    context_label: 'Al-Mulk, ayah 3',
    created_at: '2026-12-01T10:00:00Z',
    last_activity_at: '2026-12-02T10:00:00Z',
    comment_count: 2,
    awaiting_reply: true,
    asset: { id: 7, name: 'Tafsir Al-Sadi', category: 'tafsir', publisher_name: 'Itqan' },
    comments: [
      {
        id: 1,
        body: 'Mine',
        created_at: '2026-12-01T11:00:00Z',
        is_mine: true,
        author_label: null,
      },
      {
        id: 2,
        body: 'Please clarify',
        created_at: '2026-12-02T10:00:00Z',
        is_mine: false,
        author_label: 'Itqan',
      },
    ],
    ...over,
  };
}

function httpError(status: number, error_name: string, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { error_name, message } });
}

describe('DeveloperReportDetailPage', () => {
  let fixture: ComponentFixture<DeveloperReportDetailPage>;
  let report: jasmine.Spy;
  let reply: jasmine.Spy;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let currentUser: WritableSignal<{ id: string } | null>;

  function render(): HTMLElement {
    fixture = TestBed.createComponent(DeveloperReportDetailPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function type(root: HTMLElement, value: string): void {
    const box = root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;
    box.value = value;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function send(root: HTMLElement): void {
    (root.querySelector('[data-test="send"]') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    currentUser = signal<{ id: string } | null>({ id: 'u1' });
    report = jasmine.createSpy('report').and.returnValue(of(detail()));
    reply = jasmine.createSpy('reply');
    params = new BehaviorSubject(convertToParamMap({ id: '5' }));
    await TestBed.configureTestingModule({
      imports: [DeveloperReportDetailPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: DeveloperDashboardApiService, useValue: { report, reply } },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).use('en');
  });

  it('loads the report by id and links to the asset', () => {
    const root = render();
    expect(report).toHaveBeenCalledWith(5);
    expect(root.querySelector('[data-test="asset-link"]')?.getAttribute('href')).toBe(
      '/gallery/asset/7'
    );
    expect(root.textContent).toContain('Al-Mulk, ayah 3');
  });

  it('renders the description as text with dir=auto', () => {
    const root = render();
    const desc = root.querySelector('[data-test="description"]') as HTMLElement;
    expect(desc.getAttribute('dir')).toBe('auto');
    expect(desc.textContent).toContain('<b>x</b>');
    expect(desc.querySelector('b')).toBeNull();
  });

  it('renders the thread oldest first, "You" for the reporter and the label otherwise', () => {
    const root = render();
    const items = root.querySelectorAll('[data-test="comment"]');
    expect(items.length).toBe(2);
    expect(items[0].querySelector('[data-test="author"]')?.textContent).toContain(
      'DEVELOPER_DASHBOARD.REPORT_DETAIL.YOU'
    );
    expect(items[0].textContent).toContain('Mine');
    expect(items[1].querySelector('[data-test="author"]')?.textContent).toContain('Itqan');
  });

  it('appends the reply, clears the box and clears the awaiting tag', () => {
    reply.and.returnValue(
      of({
        id: 3,
        body: 'Thanks',
        created_at: '2026-12-03T10:00:00Z',
        is_mine: true,
        author_label: null,
      })
    );
    const root = render();
    expect(root.querySelector('[data-test="awaiting"]')).not.toBeNull();
    type(root, 'Thanks');
    send(root);
    expect(reply).toHaveBeenCalledWith(5, 'Thanks');
    expect(root.querySelectorAll('[data-test="comment"]').length).toBe(3);
    expect((root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement).value).toBe('');
    expect(root.querySelector('[data-test="awaiting"]')).toBeNull();
  });

  it('locks the reply box while sending so nothing typed meanwhile is lost', () => {
    const pending = new Subject<unknown>();
    reply.and.returnValue(pending);
    const root = render();
    const box = () => root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;
    expect(box().disabled).toBeFalse();
    type(root, 'First');
    send(root);
    fixture.detectChanges();
    expect(box().disabled).toBeTrue();
  });

  it('focuses the reply box once it is enabled again after an async reply', async () => {
    const pending = new Subject<unknown>();
    reply.and.returnValue(pending);
    const root = render();
    document.body.appendChild(root);
    const box = () => root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;
    type(root, 'Thanks');
    send(root);
    expect(box().disabled).toBeTrue();
    pending.next({
      id: 3,
      body: 'Thanks',
      created_at: '2026-12-03T10:00:00Z',
      is_mine: true,
      author_label: null,
    });
    pending.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(box().disabled).toBeFalse();
    expect(document.activeElement).toBe(box());
    root.remove();
  });

  it('does not send an empty reply and shows the 2000 character counter', () => {
    const root = render();
    expect((root.querySelector('[data-test="send"]') as HTMLButtonElement).disabled).toBeTrue();
    type(root, 'abc');
    expect(root.querySelector('[data-test="counter"]')?.textContent).toContain('3');
    expect(root.querySelector('[data-test="counter"]')?.textContent).toContain('2000');
  });

  it('styles the reply box as a theme input (dark fill and focus ring)', () => {
    const root = render();
    expect(root.querySelector('[data-test="reply-box"]')?.classList).toContain('ant-input');
  });

  it('hides the reply box and says the report is closed when resolved or dismissed', () => {
    for (const status of ['resolved', 'dismissed'] as const) {
      report.and.returnValue(of(detail({ status })));
      const root = render();
      expect(root.querySelector('[data-test="reply-box"]')).toBeNull();
      expect(root.querySelector('[data-test="closed"]')).not.toBeNull();
      expect(root.querySelector('[data-test="closed"] a')?.getAttribute('href')).toBe(
        '/gallery/asset/7'
      );
    }
  });

  it('shows the backend message once, inline, when the reply is rejected', () => {
    reply.and.returnValue(throwError(() => httpError(400, 'invalid_body', 'Reply is too long.')));
    const root = render();
    type(root, 'Thanks');
    send(root);
    const errors = root.querySelectorAll('[data-test="reply-error"]');
    expect(errors.length).toBe(1);
    expect(errors[0].textContent).toContain('Reply is too long.');
    expect(root.querySelectorAll('[data-test="comment"]').length).toBe(2);
    expect((root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement).value).toBe(
      'Thanks'
    );
  });

  it('closes the report locally when the reply is refused because it was closed', () => {
    reply.and.returnValue(throwError(() => httpError(409, 'report_closed', 'Report is closed.')));
    const root = render();
    type(root, 'Thanks');
    send(root);
    expect(root.querySelector('[data-test="reply-box"]')).toBeNull();
    expect(root.querySelector('[data-test="closed"]')).not.toBeNull();
    const errors = root.querySelectorAll('[data-test="reply-error"]');
    expect(errors.length).toBe(1);
    expect(errors[0].textContent).toContain('Report is closed.');
  });

  it('announces a sent reply politely and describes the box with its counter', () => {
    reply.and.returnValue(
      of({
        id: 3,
        body: 'Thanks',
        created_at: '2026-12-03T10:00:00Z',
        is_mine: true,
        author_label: null,
      })
    );
    const root = render();
    const status = root.querySelector('[data-test="reply-status"]') as HTMLElement;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent?.trim()).toBe('');
    const box = root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;
    const counter = root.querySelector('[data-test="counter"]') as HTMLElement;
    expect(box.getAttribute('aria-describedby')).toBe(counter.id);
    type(root, 'Thanks');
    send(root);
    expect(status.textContent).toContain('DEVELOPER_DASHBOARD.REPORT_DETAIL.REPLY_SENT');
  });

  it('shows a not-found state with a link back to the list on a 404', () => {
    report.and.returnValue(throwError(() => httpError(404, 'report_not_found', 'Not found.')));
    const root = render();
    expect(root.querySelector('[data-test="not-found"]')).not.toBeNull();
    expect(root.querySelector('[data-test="not-found"] a')?.getAttribute('href')).toBe(
      '/account/reports'
    );
  });

  it('shows an inline error with a retry when loading fails otherwise', () => {
    report.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Boom' } }))
    );
    const root = render();
    expect(root.querySelectorAll('[data-test="error"]').length).toBe(1);
    report.and.returnValue(of(detail()));
    (root.querySelector('[data-test="retry"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-test="comment"]').length).toBe(2);
  });

  describe('when the route id changes', () => {
    beforeEach(() => params.next(convertToParamMap({ id: '1' })));

    it('loads the report for the new id', () => {
      report.and.callFake((id: number) => of(detail({ id })));
      render();
      expect(report).toHaveBeenCalledWith(1);
      params.next(convertToParamMap({ id: '2' }));
      expect(report).toHaveBeenCalledWith(2);
      expect(fixture.componentInstance.report()?.id).toBe(2);
    });

    it("restores each report's unsent draft when switching back, and clears it once confirmed", () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      const root = render();
      const box = () => root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;
      type(root, 'Draft for one');
      params.next(convertToParamMap({ id: '2' }));
      fixture.detectChanges();
      expect(box().value).toBe('');
      type(root, 'Draft for two');
      params.next(convertToParamMap({ id: '1' }));
      fixture.detectChanges();
      expect(box().value).toBe('Draft for one');

      reply.and.returnValue(
        of({
          id: 9,
          body: 'Draft for one',
          created_at: '2026-12-03T10:00:00Z',
          is_mine: true,
          author_label: null,
        })
      );
      send(root);
      params.next(convertToParamMap({ id: '2' }));
      fixture.detectChanges();
      expect(box().value).toBe('Draft for two');
      params.next(convertToParamMap({ id: '1' }));
      fixture.detectChanges();
      expect(box().value).toBe('');
    });

    it('keeps the draft when the page is left and the report opened again', () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      type(render(), 'Half written');
      fixture.destroy();

      const root = render();
      expect((root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement).value).toBe(
        'Half written'
      );
    });

    it("never shows one account's draft to another account", () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      type(render(), 'Mine only');
      fixture.destroy();
      currentUser.set({ id: 'u2' });

      const root = render();
      expect((root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement).value).toBe('');
    });

    it("clears the sending account's draft when its reply is confirmed after an account switch", () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      const confirmed = new Subject<unknown>();
      reply.and.returnValue(confirmed);
      const drafts = TestBed.inject(ReportDraftsService);
      const root = render();
      type(root, 'Sent by one');
      send(root);
      currentUser.set({ id: 'u2' });
      drafts.set(1, 'Typed by two');

      confirmed.next({
        id: 9,
        body: 'Sent by one',
        created_at: '2026-12-03T10:00:00Z',
        is_mine: true,
        author_label: null,
      });

      expect(drafts.get(1)).toBe('Typed by two');
      currentUser.set({ id: 'u1' });
      expect(drafts.get(1)).toBe('');
    });

    it('reloads for the new account when another tab signs in while the page is open', () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      const drafts = TestBed.inject(ReportDraftsService);
      const root = render();
      type(root, 'Typed by one');
      const box = () => root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement;

      currentUser.set({ id: 'u2' });
      fixture.detectChanges();

      expect(report).toHaveBeenCalledTimes(2);
      expect(box().value).toBe('');
      expect(drafts.get(1)).toBe('');
      send(root);
      expect(reply).not.toHaveBeenCalled();
      currentUser.set({ id: 'u1' });
      expect(drafts.get(1)).toBe('Typed by one');
    });

    it('keeps the draft of a reply dropped before it was confirmed', () => {
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      reply.and.returnValue(new Subject<unknown>());
      const root = render();
      type(root, 'Unconfirmed');
      send(root);
      params.next(convertToParamMap({ id: '2' }));
      params.next(convertToParamMap({ id: '1' }));
      fixture.detectChanges();
      expect((root.querySelector('[data-test="reply-box"]') as HTMLTextAreaElement).value).toBe(
        'Unconfirmed'
      );
    });

    it('drops a reply still in flight so it never lands on the next report', () => {
      const pending = new Subject<unknown>();
      report.and.callFake((id: number) => of(detail({ id, comments: [], comment_count: 0 })));
      reply.and.returnValue(pending);
      const root = render();
      type(root, 'Hello');
      send(root);
      expect(fixture.componentInstance.sending()).toBeTrue();
      params.next(convertToParamMap({ id: '2' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.sending()).toBeFalse();
      expect(pending.observed).toBeFalse();
      pending.next({
        id: 9,
        body: 'Hello',
        created_at: '2026-12-03T10:00:00Z',
        is_mine: true,
        author_label: null,
      });
      expect(fixture.componentInstance.report()?.id).toBe(2);
      expect(root.querySelectorAll('[data-test="comment"]').length).toBe(0);
    });
  });
});
