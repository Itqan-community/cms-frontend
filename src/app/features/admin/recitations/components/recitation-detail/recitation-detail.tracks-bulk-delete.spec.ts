import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { Subject, of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import type { RecitationSurahTrackListItem } from '../../models/recitation-tracks.models';
import type { RecitationDetails } from '../../models/recitations.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationTracksUploadOrchestratorService } from '../../services/recitation-tracks-upload.orchestrator';
import { RecitationDetailComponent } from './recitation-detail.component';

function track(id: number): RecitationSurahTrackListItem {
  return { id, surah_number: id } as unknown as RecitationSurahTrackListItem;
}

function page(ids: number[], count: number) {
  return of({ results: ids.map(track), count });
}

describe('RecitationDetailComponent bulk track delete', () => {
  let component: RecitationDetailComponent;
  let service: jasmine.SpyObj<RecitationsService>;
  let modal: jasmine.SpyObj<NzModalService>;
  let message: jasmine.SpyObj<NzMessageService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'getDetail',
      'recitationQualitiesList',
      'recitationTracksList',
      'recitationTracksDelete',
    ]);
    service.getDetail.and.returnValue(of({ id: 42, slug: 'rec' } as unknown as RecitationDetails));
    service.recitationQualitiesList.and.returnValue(of([]));
    service.recitationTracksList.and.returnValue(page([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 12));
    modal = jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']);
    message = jasmine.createSpyObj<NzMessageService>('NzMessageService', ['success', 'error']);

    TestBed.configureTestingModule({
      imports: [RecitationDetailComponent],
      providers: [
        { provide: RecitationsService, useValue: service },
        { provide: NzMessageService, useValue: message },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { slug: 'rec' }, queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: AdminAuthService, useValue: { hasPermission: () => true } },
        {
          provide: RecitationTracksUploadOrchestratorService,
          useValue: jasmine.createSpyObj('Orchestrator', ['hasInFlight']),
        },
        {
          provide: GoogleAnalyticsService,
          useValue: jasmine.createSpyObj<GoogleAnalyticsService>('GA', ['trackEvent']),
        },
        {
          provide: TranslateService,
          useValue: {
            currentLang: 'en',
            instant: (key: string, params?: Record<string, unknown>) =>
              params ? `${key}:${JSON.stringify(params)}` : key,
          },
        },
      ],
    });
    TestBed.overrideComponent(RecitationDetailComponent, { set: { template: '' } });
    TestBed.overrideProvider(NzModalService, { useValue: modal });

    const fixture = TestBed.createComponent(RecitationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.loadTracksPage();
  });

  function confirmModal(): void {
    (modal.confirm.calls.mostRecent().args[0]!.nzOnOk as () => unknown)();
  }

  it('ticks and unticks the whole page from the header checkbox', () => {
    component.toggleTrackSelection(3, true);
    expect(component.pageTracksIndeterminate()).toBeTrue();

    component.togglePageTracksSelection(true);
    expect(component.selectedTrackIds().size).toBe(10);
    expect(component.pageTracksChecked()).toBeTrue();

    component.togglePageTracksSelection(false);
    expect(component.selectedTrackIds().size).toBe(0);
  });

  it('keeps the selection when paging, and drops it on any other reload', () => {
    component.toggleTrackSelection(1, true);
    service.recitationTracksList.and.returnValue(page([11, 12], 12));

    component.onTracksPageChange(2);
    expect(component.selectedTrackIds().has(1)).toBeTrue();
    expect(component.pageTracksChecked()).toBeFalse();

    component.loadTracksPage();
    expect(component.selectedTrackIds().size).toBe(0);
  });

  it('selects every track of the quality across pages', () => {
    service.recitationTracksList.and.returnValue(page([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12));

    component.selectAllTracks();

    expect(service.recitationTracksList.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ page: 1, page_size: 114 })
    );
    expect(component.selectedTrackIds().size).toBe(12);
    expect(component.selectAllTracksLoading()).toBeFalse();
  });

  it('ignores a "select all" that answers after the selection was cleared', () => {
    const pending = new Subject<{ results: RecitationSurahTrackListItem[]; count: number }>();
    service.recitationTracksList.and.returnValue(pending);

    component.selectAllTracks();
    component.clearTrackSelection();
    pending.next({ results: [1, 2, 3].map(track), count: 3 });
    pending.complete();

    expect(component.selectedTrackIds().size).toBe(0);
  });

  it("drops another quality's rows when the new quality fails to load", () => {
    component.selectedQualitySlug.set('with-echo');
    service.recitationTracksList.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );

    component.loadTracksPage();
    expect(component.tracksList()).toEqual([]);
    expect(component.tracksTotal()).toBe(0);
  });

  it('blocks selecting while the rows on screen still belong to the previous quality', () => {
    service.recitationTracksList.and.returnValue(new Subject());
    component.selectedQualitySlug.set('with-echo');
    component.loadTracksPage();

    component.togglePageTracksSelection(true);

    expect(component.tracksSelectable()).toBeFalse();
    expect(component.selectedTrackIds().size).toBe(0);
  });

  it('deletes the selected tracks in one request and clears the selection', () => {
    component.toggleTrackSelection(2, true);
    component.toggleTrackSelection(5, true);
    service.recitationTracksDelete.and.returnValue(of(undefined));

    component.confirmDeleteSelectedTracks();
    expect(modal.confirm.calls.mostRecent().args[0]!.nzContent).toContain(
      'ADMIN.RECITATIONS.TRACKS.BULK.CONFIRM_BODY:'
    );
    confirmModal();

    expect(service.recitationTracksDelete).toHaveBeenCalledOnceWith({
      asset_id: 42,
      track_ids: [2, 5],
    });
    expect(message.success).toHaveBeenCalledWith(
      'ADMIN.RECITATIONS.TRACKS.BULK.DELETE_OK:{"count":2}'
    );
    expect(component.selectedTrackIds().size).toBe(0);
  });

  it('warns that the whole quality goes when every track is selected', () => {
    service.recitationTracksList.and.returnValue(page([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12));
    component.selectAllTracks();

    component.confirmDeleteSelectedTracks();

    expect(modal.confirm.calls.mostRecent().args[0]!.nzContent).toContain('CONFIRM_BODY_ALL');
  });

  it('steps back a page when the deleted tracks emptied the current one', () => {
    service.recitationTracksList.and.returnValue(page([11, 12], 12));
    component.onTracksPageChange(2);
    component.togglePageTracksSelection(true);
    service.recitationTracksDelete.and.returnValue(of(undefined));
    service.recitationTracksList.and.returnValue(page([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10));

    component.confirmDeleteSelectedTracks();
    confirmModal();

    expect(component.tracksPage()).toBe(1);
    expect(service.recitationTracksList.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ page: 1 })
    );
  });

  it("shows the backend's message when the delete is refused and keeps the selection", () => {
    component.toggleTrackSelection(2, true);
    service.recitationTracksDelete.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { error_name: 'track_not_found', message: 'Some track IDs are invalid.' },
          })
      )
    );

    component.confirmDeleteSelectedTracks();
    confirmModal();

    expect(message.error).toHaveBeenCalledWith('Some track IDs are invalid.');
    expect(message.success).not.toHaveBeenCalled();
    expect(component.selectedTrackIds().has(2)).toBeTrue();
  });
});
