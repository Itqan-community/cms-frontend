import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import type { RecitationDetails } from '../../models/recitations.models';
import type { RecitationQualityOut } from '../../models/recitation-qualities.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationTracksUploadOrchestratorService } from '../../services/recitation-tracks-upload.orchestrator';
import { RecitationDetailComponent } from './recitation-detail.component';

function makeQuality(overrides: Partial<RecitationQualityOut> = {}): RecitationQualityOut {
  return {
    id: 9,
    name: '128',
    name_ar: null,
    name_en: 'High',
    slug: 'high',
    is_default: true,
    tracks_count: 114,
    created_at: '',
    updated_at: '',
    timing_status: 'full',
    timed_ayahs_count: 6236,
    ayahs_count: 6236,
    ...overrides,
  };
}

describe('RecitationDetailComponent timings delete', () => {
  let component: RecitationDetailComponent;
  let service: jasmine.SpyObj<RecitationsService>;
  let modal: jasmine.SpyObj<NzModalService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let canUpload: boolean;

  function setup(quality: RecitationQualityOut): void {
    service.recitationQualitiesList.and.returnValue(of([quality]));
    const fixture = TestBed.createComponent(RecitationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  async function confirmAndRun(): Promise<unknown> {
    component.confirmDeleteTimings();
    const config = modal.confirm.calls.mostRecent().args[0]!;
    return (config.nzOnOk as () => Promise<unknown>)();
  }

  beforeEach(() => {
    canUpload = true;
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'getDetail',
      'recitationQualitiesList',
      'recitationTracksList',
      'recitationTimingDelete',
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
          useValue: { hasPermission: () => canUpload },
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

  it('can delete timings when the user can upload and the quality has timings', () => {
    setup(makeQuality());
    expect(component.canDeleteTimings()).toBeTrue();
  });

  it('cannot delete timings without the upload permission', () => {
    canUpload = false;
    setup(makeQuality());
    expect(component.canDeleteTimings()).toBeFalse();
  });

  it('cannot delete timings when the selected quality has none', () => {
    setup(makeQuality({ timing_status: 'none', timed_ayahs_count: 0 }));
    expect(component.canDeleteTimings()).toBeFalse();
  });

  it('opens a danger confirmation naming the quality', () => {
    setup(makeQuality());
    component.confirmDeleteTimings();
    const config = modal.confirm.calls.mostRecent().args[0]!;
    expect(config.nzOkDanger).toBeTrue();
    expect(config.nzContent as string).toContain('"name":"High"');
    expect(service.recitationTimingDelete).not.toHaveBeenCalled();
  });

  it('confirm calls the backend, toasts the count and reloads the recitation', async () => {
    setup(makeQuality());
    service.recitationTimingDelete.and.returnValue(
      of({
        asset_id: 42,
        quality_id: 9,
        deleted_total: 114,
        synced_file_url: null,
        synced_filename: '',
      })
    );
    service.getDetail.calls.reset();

    await confirmAndRun();

    expect(service.recitationTimingDelete).toHaveBeenCalledWith(42, 9);
    expect(message.success).toHaveBeenCalledWith(jasmine.stringContaining('"count":114'));
    expect(service.getDetail).toHaveBeenCalledTimes(1);
    expect(component.timingsDeleteLoading()).toBeFalse();
  });

  it('shows the backend message in a single toast and does not reload on failure', async () => {
    setup(makeQuality());
    service.recitationTimingDelete.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            error: { error_name: 'boom', message: 'Backend said no' },
          })
      )
    );
    service.getDetail.calls.reset();

    const result = await confirmAndRun();

    expect(result).toBeFalse();
    expect(message.error).toHaveBeenCalledOnceWith('Backend said no');
    expect(service.getDetail).not.toHaveBeenCalled();
    expect(component.timingsDeleteLoading()).toBeFalse();
  });
});
