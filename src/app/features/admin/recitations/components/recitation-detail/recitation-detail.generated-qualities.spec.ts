import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { Subject, of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import type { RecitationDetails } from '../../models/recitations.models';
import type { RecitationQualityOut } from '../../models/recitation-qualities.models';
import type { RecitationSurahTrackListItem } from '../../models/recitation-tracks.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationTracksUploadOrchestratorService } from '../../services/recitation-tracks-upload.orchestrator';
import { RecitationDetailComponent } from './recitation-detail.component';

function makeQuality(overrides: Partial<RecitationQualityOut> = {}): RecitationQualityOut {
  return {
    id: 9,
    name: 'Default',
    name_ar: null,
    name_en: 'Default',
    slug: 'default',
    is_default: true,
    tracks_count: 3,
    created_at: '',
    updated_at: '',
    timing_status: 'full',
    timed_ayahs_count: 10,
    ayahs_count: 10,
    ...overrides,
  };
}

function makeTrack(
  overrides: Partial<RecitationSurahTrackListItem> = {}
): RecitationSurahTrackListItem {
  return {
    id: 501,
    asset_id: 42,
    surah_number: 1,
    filename: '001.mp3',
    duration_ms: 1000,
    size_bytes: 10,
    audio_url: '',
    available_ayah_timings_url: null,
    timing_status: 'none',
    timed_ayahs_count: 0,
    ayahs_count: 7,
    generation_status: '',
    generation_bitrates_kbps: [],
    ...overrides,
  };
}

describe('RecitationDetailComponent generated qualities', () => {
  let component: RecitationDetailComponent;
  let service: jasmine.SpyObj<RecitationsService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let detail: Partial<RecitationDetails>;

  let fixture: ComponentFixture<RecitationDetailComponent>;

  function setup(qualities: RecitationQualityOut[], query: Record<string, string> = {}): void {
    service.recitationQualitiesList.and.returnValue(of(qualities));
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { params: { slug: 'rec' }, queryParamMap: convertToParamMap(query) } },
    });
    fixture = TestBed.createComponent(RecitationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    detail = {
      id: 42,
      slug: 'rec',
      generate_lower_qualities: true,
      generated_bitrates_kbps: [32, 64],
    };
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'getDetail',
      'recitationQualitiesList',
      'recitationTracksList',
      'recitationTracksGenerateQualities',
      'patchGenerationDefaults',
      'recitationQualityGenerateLower',
      'recitationQualityTimingsExport',
    ]);
    service.getDetail.and.callFake(() => of(detail as RecitationDetails));
    service.recitationTracksList.and.returnValue(of({ results: [], count: 0 }));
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
          useValue: { hasInFlight: () => false, fileConcurrency: signal(1) },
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
    TestBed.overrideProvider(NzModalService, {
      useValue: jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']),
    });
  });

  it('sends the recitation default as the automatic copies of each upload', () => {
    setup([makeQuality()]);

    expect(component.autoGeneratedBitrates()).toEqual([64, 32]);

    component.recitation.set({ ...detail, generate_lower_qualities: false } as RecitationDetails);

    expect(component.autoGeneratedBitrates()).toEqual([]);
  });

  it('treats a generated quality as read-only for uploads and timings', () => {
    const source = makeQuality();
    const generated = makeQuality({
      id: 10,
      slug: '64-kbps',
      name_en: '64 kbps',
      is_default: false,
      generated_from_id: 9,
      generated_bitrate_kbps: 64,
    });
    setup([source, generated], { quality: '64-kbps' });

    expect(component.selectedQualityIsGenerated()).toBeTrue();
    expect(component.selectedQualitySource()?.id).toBe(9);
    expect(component.canDeleteTimings()).toBeFalse();
  });

  describe('generate lower qualities for uploaded tracks', () => {
    const preview = (queued: number, dryRun = true) => ({
      queued,
      skipped_in_progress: 1,
      skipped_existing: 2,
      skipped_upscale: 0,
      dry_run: dryRun,
    });

    it('opens with the recitation default and counts the tracks to queue', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));

      component.openGenerateExisting();

      expect(component.generateExistingVisible()).toBeTrue();
      expect(component.generateExistingBitrates()).toEqual([64, 32]);
      expect(service.recitationQualityGenerateLower).toHaveBeenCalledWith('rec', 'default', {
        bitrates_kbps: [64, 32],
        dry_run: true,
      });
      expect(component.generateExistingPreview()?.queued).toBe(4);
      expect(component.canConfirmGenerateExisting()).toBeTrue();
    });

    it('counts again when a bitrate is picked', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));
      component.openGenerateExisting();

      component.toggleGenerateExistingBitrate(128, true);

      expect(service.recitationQualityGenerateLower).toHaveBeenCalledWith('rec', 'default', {
        bitrates_kbps: [128, 64, 32],
        dry_run: true,
      });
    });

    it('cannot be confirmed when nothing would be queued or no bitrate is picked', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(0)));
      component.openGenerateExisting();

      expect(component.canConfirmGenerateExisting()).toBeFalse();

      component.toggleGenerateExistingBitrate(64, false);
      service.recitationQualityGenerateLower.calls.reset();
      component.toggleGenerateExistingBitrate(32, false);

      expect(component.generateExistingPreview()).toBeNull();
      expect(component.canConfirmGenerateExisting()).toBeFalse();
      expect(service.recitationQualityGenerateLower).not.toHaveBeenCalled();
    });

    it('queues the tracks, reports how many and refreshes the list', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));
      component.openGenerateExisting();
      service.recitationTracksList.calls.reset();
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4, false)));

      component.confirmGenerateExisting();

      expect(service.recitationQualityGenerateLower).toHaveBeenCalledWith('rec', 'default', {
        bitrates_kbps: [64, 32],
      });
      expect(message.success).toHaveBeenCalledOnceWith(
        'ADMIN.RECITATIONS.GENERATED.EXISTING_QUEUED:{"count":4}'
      );
      expect(component.generateExistingVisible()).toBeFalse();
      expect(service.recitationTracksList).toHaveBeenCalled();
    });

    it('shows the backend message once and stays open when queuing fails', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));
      component.openGenerateExisting();
      service.recitationQualityGenerateLower.and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { error_name: 'invalid_bitrate', message: 'Unsupported bitrate(s): 100.' },
            })
        )
      );

      component.confirmGenerateExisting();

      expect(message.error).toHaveBeenCalledOnceWith('Unsupported bitrate(s): 100.');
      expect(component.generateExistingVisible()).toBeTrue();
    });

    const qualities = () => [
      makeQuality(),
      makeQuality({ id: 10, slug: '64-kbps', is_default: false, generated_from_id: 9 }),
      makeQuality({ id: 11, slug: 'empty', is_default: false, tracks_count: 0 }),
    ];

    it('is offered on an uploaded quality that has tracks', () => {
      setup(qualities());

      expect(component.canGenerateExisting()).toBeTrue();
    });

    it('is not offered on a generated quality', () => {
      setup(qualities(), { quality: '64-kbps' });

      expect(component.canGenerateExisting()).toBeFalse();
    });

    it('is offered on a quality without tracks, to set the automatic copies', () => {
      setup(qualities(), { quality: 'empty' });

      expect(component.canGenerateExisting()).toBeTrue();
    });

    it('offers only bitrates below the uploaded audio and drops higher stored ones', () => {
      detail.generated_bitrates_kbps = [128, 64, 32];
      setup([makeQuality({ source_bitrate_kbps: 96 })]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));

      component.openGenerateExisting();

      expect(component.generatedBitrateChoices()).toEqual([64, 48, 32]);
      expect(component.generateExistingBitrates()).toEqual([64, 32]);
      // The stored 128 kbps stays: this quality just can't offer it.
      expect(component.generateAutoChanged()).toBeFalse();
    });

    it('keeps stored bitrates this quality cannot offer when saving the automatic choice', () => {
      detail.generated_bitrates_kbps = [128, 64, 32];
      setup([makeQuality({ source_bitrate_kbps: 96, tracks_count: 0 })]);
      service.patchGenerationDefaults.and.returnValue(of(detail as RecitationDetails));
      component.openGenerateExisting();

      component.toggleGenerateExistingBitrate(48, true);
      component.confirmGenerateExisting();

      expect(service.patchGenerationDefaults).toHaveBeenCalledOnceWith('rec', {
        generate_lower_qualities: true,
        generated_bitrates_kbps: [128, 64, 48, 32],
      });
    });

    it('offers every bitrate while the uploaded audio is not measured', () => {
      setup([makeQuality({ source_bitrate_kbps: null })]);

      expect(component.generatedBitrateChoices()).toEqual([192, 128, 96, 64, 48, 32]);
    });

    it('saves the automatic choice without queuing when nothing is uploaded', () => {
      setup([makeQuality({ tracks_count: 0 })]);
      service.patchGenerationDefaults.and.returnValue(
        of({ ...detail, generate_lower_qualities: false } as RecitationDetails)
      );
      component.openGenerateExisting();
      expect(service.recitationQualityGenerateLower).not.toHaveBeenCalled();
      expect(component.canConfirmGenerateExisting()).toBeFalse();

      component.generateAuto.set(false);
      component.confirmGenerateExisting();

      expect(service.patchGenerationDefaults).toHaveBeenCalledOnceWith('rec', {
        generate_lower_qualities: false,
        generated_bitrates_kbps: [64, 32],
      });
      expect(service.recitationQualityGenerateLower).not.toHaveBeenCalled();
      expect(message.success).toHaveBeenCalledOnceWith(
        'ADMIN.RECITATIONS.GENERATED.DEFAULTS_SAVED'
      );
      expect(component.autoGeneratedBitrates()).toEqual([]);
      expect(component.generateExistingVisible()).toBeFalse();
    });

    it('keeps hidden bitrates as stored now, not as the page loaded them', () => {
      detail.generated_bitrates_kbps = [128, 64, 32];
      setup([makeQuality({ source_bitrate_kbps: 96, tracks_count: 0 })]);
      component.openGenerateExisting();
      // Another editor removed 128 kbps meanwhile.
      service.getDetail.and.returnValue(
        of({ ...detail, generated_bitrates_kbps: [64, 32] } as RecitationDetails)
      );
      service.patchGenerationDefaults.and.returnValue(of(detail as RecitationDetails));

      component.toggleGenerateExistingBitrate(48, true);
      component.confirmGenerateExisting();

      expect(service.patchGenerationDefaults).toHaveBeenCalledOnceWith('rec', {
        generate_lower_qualities: true,
        generated_bitrates_kbps: [64, 48, 32],
      });
      // Read with its errors left to this dialog, which reports them once.
      expect(service.getDetail).toHaveBeenCalledWith('rec', true);
    });

    it('says the automatic choice was saved when queuing fails afterwards', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));
      service.patchGenerationDefaults.and.returnValue(
        of({ ...detail, generated_bitrates_kbps: [128, 64, 32] } as RecitationDetails)
      );
      component.openGenerateExisting();
      component.toggleGenerateExistingBitrate(128, true);
      service.recitationQualityGenerateLower.and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { error_name: 'invalid_bitrate', message: 'Too high.' },
            })
        )
      );

      component.confirmGenerateExisting();

      expect(message.success).toHaveBeenCalledOnceWith(
        'ADMIN.RECITATIONS.GENERATED.DEFAULTS_SAVED'
      );
      expect(message.error).toHaveBeenCalledOnceWith('Too high.');
      expect(component.autoGeneratedBitrates()).toEqual([128, 64, 32]);
      expect(component.generateExistingVisible()).toBeTrue();
    });

    it('saves new automatic bitrates and queues the uploaded tracks in one confirmation', () => {
      setup([makeQuality()]);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4)));
      service.patchGenerationDefaults.and.returnValue(
        of({ ...detail, generated_bitrates_kbps: [128, 64, 32] } as RecitationDetails)
      );
      component.openGenerateExisting();
      component.toggleGenerateExistingBitrate(128, true);
      service.recitationQualityGenerateLower.and.returnValue(of(preview(4, false)));

      component.confirmGenerateExisting();

      expect(service.patchGenerationDefaults).toHaveBeenCalledOnceWith('rec', {
        generate_lower_qualities: true,
        generated_bitrates_kbps: [128, 64, 32],
      });
      expect(service.recitationQualityGenerateLower).toHaveBeenCalledWith('rec', 'default', {
        bitrates_kbps: [128, 64, 32],
      });
      expect(message.success).toHaveBeenCalledOnceWith(
        'ADMIN.RECITATIONS.GENERATED.EXISTING_QUEUED:{"count":4}'
      );
    });
  });

  describe('timing download', () => {
    it('offers the levels the selected quality holds', () => {
      setup([makeQuality({ timing_levels: ['ayah', 'word'] })]);

      expect(component.timingExportLevels()).toEqual(['ayah', 'word']);
    });

    it('offers nothing for a quality without timings', () => {
      setup([makeQuality({ timing_levels: [] })]);

      expect(component.timingExportLevels()).toEqual([]);
    });

    it('downloads the zip of the chosen level', () => {
      setup([makeQuality({ timing_levels: ['ayah', 'sentence'] })]);
      service.recitationQualityTimingsExport.and.returnValue(of(new Blob(['zip'])));
      const click = spyOn(HTMLAnchorElement.prototype, 'click');

      component.downloadTimings('sentence');

      expect(service.recitationQualityTimingsExport).toHaveBeenCalledOnceWith(
        'rec',
        'default',
        'sentence'
      );
      expect(click).toHaveBeenCalledTimes(1);
      expect(component.timingsExportLevel()).toBeNull();
    });

    it('shows the backend message of a failed download', async () => {
      setup([makeQuality({ timing_levels: ['ayah'] })]);
      const body = new Blob([
        JSON.stringify({ error_name: 'timings_not_found', message: 'No timings here.' }),
      ]);
      service.recitationQualityTimingsExport.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 404, error: body }))
      );

      component.downloadTimings('ayah');
      // The error body is a Blob, read asynchronously before the message shows.
      for (let i = 0; i < 50 && message.error.calls.count() === 0; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      expect(message.error).toHaveBeenCalledOnceWith('No timings here.');
    });
  });

  it('queues the copies again for a failed track with its bitrates', () => {
    setup([makeQuality()]);
    service.recitationTracksGenerateQualities.and.returnValue(
      of({ queued: 1, skipped_in_progress: 0 })
    );

    component.retryGeneration(
      makeTrack({ generation_status: 'failed', generation_bitrates_kbps: [64] })
    );

    expect(service.recitationTracksGenerateQualities).toHaveBeenCalledWith({
      track_ids: [501],
      bitrates_kbps: [64],
    });
    expect(message.success).toHaveBeenCalledTimes(1);
  });

  it('shows the backend message once when the retry fails', () => {
    setup([makeQuality()]);
    service.recitationTracksGenerateQualities.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { error_name: 'track_not_found', message: 'Some track IDs are invalid.' },
          })
      )
    );

    component.retryGeneration(makeTrack({ generation_status: 'failed' }));

    expect(message.error).toHaveBeenCalledOnceWith('Some track IDs are invalid.');
  });

  it('refreshes the list while copies are being made', fakeAsync(() => {
    service.recitationTracksList.and.returnValue(
      of({ results: [makeTrack({ generation_status: 'running' })], count: 1 })
    );
    setup([makeQuality()]);
    const callsBefore = service.recitationTracksList.calls.count();
    service.recitationTracksList.and.returnValue(
      of({ results: [makeTrack({ generation_status: 'done' })], count: 1 })
    );

    tick(8000);

    expect(service.recitationTracksList.calls.count()).toBe(callsBefore + 1);
    tick(8000);
    expect(service.recitationTracksList.calls.count()).toBe(callsBefore + 1);
  }));

  it('does not poll again when a track list arrives after the page was left', fakeAsync(() => {
    setup([makeQuality()]);
    const late = new Subject<{ results: RecitationSurahTrackListItem[]; count: number }>();
    service.recitationTracksList.and.returnValue(late);
    component.loadTracksPage(true);
    const callsBefore = service.recitationTracksList.calls.count();

    fixture.destroy();
    late.next({ results: [makeTrack({ generation_status: 'running' })], count: 1 });
    tick(30000);

    expect(service.recitationTracksList.calls.count()).toBe(callsBefore);
  }));

  it('does not reload the tracks when a retry completes after the page was left', () => {
    setup([makeQuality()]);
    const late = new Subject<{ queued: number; skipped_in_progress: number }>();
    service.recitationTracksGenerateQualities.and.returnValue(late);
    component.retryGeneration(makeTrack({ generation_status: 'failed' }));
    const callsBefore = service.recitationTracksList.calls.count();

    fixture.destroy();
    late.next({ queued: 1, skipped_in_progress: 0 });

    expect(service.recitationTracksList.calls.count()).toBe(callsBefore);
  });

  it('keeps polling after a refresh fails, up to a limit', fakeAsync(() => {
    service.recitationTracksList.and.returnValue(
      of({ results: [makeTrack({ generation_status: 'running' })], count: 1 })
    );
    setup([makeQuality()]);
    const callsBefore = service.recitationTracksList.calls.count();
    service.recitationTracksList.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 0 }))
    );

    tick(8000);
    expect(service.recitationTracksList.calls.count()).toBe(callsBefore + 1);
    tick(8000);
    expect(service.recitationTracksList.calls.count()).toBe(callsBefore + 2);
    tick(8000 * 10);
    expect(service.recitationTracksList.calls.count()).toBe(callsBefore + 6);
  }));
});
