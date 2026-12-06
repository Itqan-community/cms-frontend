import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { config as rxjsConfig, of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import type { RecitationDetails } from '../../models/recitations.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationTracksUploadOrchestratorService } from '../../services/recitation-tracks-upload.orchestrator';
import { RecitationDetailComponent } from './recitation-detail.component';

describe('RecitationDetailComponent recitation delete', () => {
  let component: RecitationDetailComponent;
  let service: jasmine.SpyObj<RecitationsService>;
  let modal: jasmine.SpyObj<NzModalService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let previousUnhandled: typeof rxjsConfig.onUnhandledError;

  beforeEach(() => {
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'getDetail',
      'recitationQualitiesList',
      'recitationTracksList',
      'delete',
    ]);
    service.getDetail.and.returnValue(of({ id: 42, slug: 'rec' } as unknown as RecitationDetails));
    service.recitationTracksList.and.returnValue(of({ results: [], count: 0 }));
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
        {
          provide: AdminAuthService,
          useValue: { hasPermission: () => true },
        },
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
  });

  beforeEach(() => {
    service.recitationQualitiesList.and.returnValue(of([]));
    const fixture = TestBed.createComponent(RecitationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    previousUnhandled = rxjsConfig.onUnhandledError;
  });

  afterEach(() => {
    rxjsConfig.onUnhandledError = previousUnhandled;
  });

  it('a delete the backend refuses is handled, not left as an unhandled error', fakeAsync(() => {
    const unhandled = jasmine.createSpy('onUnhandledError');
    rxjsConfig.onUnhandledError = unhandled;
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'In use' } }))
    );

    component.onDelete();
    (modal.confirm.calls.mostRecent().args[0]!.nzOnOk as () => unknown)();
    flush(); // RxJS reports an unhandled error from a timer

    expect(service.delete).toHaveBeenCalledWith('rec');
    expect(unhandled).not.toHaveBeenCalled();
    expect(message.success).not.toHaveBeenCalled();
  }));
});
