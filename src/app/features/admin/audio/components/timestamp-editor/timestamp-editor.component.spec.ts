import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { RecitationsService } from '../../../recitations/services/recitations.service';
import type { RecitationDetails } from '../../../recitations/models/recitations.models';
import type { RecitationTimingUploadOut } from '../../../recitations/models/recitation-timings.models';
import type { RecitationSurahTrackListItem } from '../../../recitations/models/recitation-tracks.models';
import type { TrackTimestamps } from '../../models/audio-timestamps.models';
import { AudioTimestampsService } from '../../services/audio-timestamps.service';
import { TimestampEditorComponent } from './timestamp-editor.component';

const TRACK: RecitationSurahTrackListItem = {
  id: 12,
  asset_id: 7,
  surah_number: 1,
  filename: '001.mp3',
  duration_ms: 60_000,
  size_bytes: 1_024,
  audio_url: 'https://example.com/001.mp3',
  available_ayah_timings_url: 'https://example.com/timings/001.json',
  timing_status: 'full',
  timed_ayahs_count: 7,
  ayahs_count: 7,
};

const PEAKS_URL = 'https://example.com/001.peaks.bin';

/** Only the fields the editor reads off the recitation: the asset id and the quality ids. */
const RECITATION = {
  id: 7,
  qualities: [
    { id: 3, name: 'Default', slug: 'default', is_default: true },
    { id: 9, name: '128kbps', slug: '128kbps', is_default: false },
  ],
} as RecitationDetails;

const UPLOAD_OK: RecitationTimingUploadOut = {
  asset_id: 7,
  created_total: 0,
  updated_total: 1,
  skipped_total: 0,
  missing_tracks: [],
  file_errors: [],
  synced_file_url: 'https://example.com/timings/001.json',
  synced_filename: '001.json',
};

const TIMESTAMPS: TrackTimestamps = {
  track_id: 12,
  surah_number: 1,
  surah: { start_ms: 0, end_ms: 29_000 },
  ayahs: [
    { ayah: 1, start_ms: 0, end_ms: 9_000 },
    { ayah: 2, start_ms: 10_000, end_ms: 19_000 },
  ],
};

describe('TimestampEditorComponent', () => {
  let fixture: ComponentFixture<TimestampEditorComponent>;
  let component: TimestampEditorComponent;
  let recitations: jasmine.SpyObj<RecitationsService>;
  let timestamps: jasmine.SpyObj<AudioTimestampsService>;
  let modal: jasmine.SpyObj<NzModalService>;

  /** Query params decide whether the page has enough context to load anything. */
  async function setup(
    queryParams: Record<string, string>,
    options: {
      failTimestamps?: boolean;
      trackMissing?: boolean;
      noDuration?: boolean;
      longTrack?: boolean;
      precomputedPeaks?: boolean;
    } = {}
  ): Promise<void> {
    recitations = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'recitationTracksList',
      'getDetail',
    ]);
    recitations.getDetail.and.returnValue(of(RECITATION));
    timestamps = jasmine.createSpyObj<AudioTimestampsService>('AudioTimestampsService', [
      'load',
      'save',
    ]);
    modal = jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']);

    const baseTrack = options.noDuration
      ? { ...TRACK, duration_ms: null }
      : options.longTrack
        ? { ...TRACK, duration_ms: 90 * 60 * 1_000 }
        : TRACK;
    const track = options.precomputedPeaks
      ? { ...baseTrack, waveform_peaks_url: PEAKS_URL, waveform_peaks_per_second: 100 }
      : baseTrack;
    recitations.recitationTracksList.and.returnValue(
      of(options.trackMissing ? { results: [], count: 0 } : { results: [track], count: 1 })
    );
    timestamps.load.and.returnValue(
      options.failTimestamps ? throwError(() => new Error('unavailable')) : of(TIMESTAMPS)
    );

    await TestBed.configureTestingModule({
      imports: [TimestampEditorComponent, TranslateModule.forRoot()],
      providers: [
        { provide: RecitationsService, useValue: recitations },
        { provide: AudioTimestampsService, useValue: timestamps },
        { provide: AdminAuthService, useValue: { hasPermission: () => true } },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'success',
            'error',
          ]),
        },
        { provide: NzModalService, useValue: modal },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ trackId: '12' }),
              queryParamMap: convertToParamMap(queryParams),
            },
          },
        },
      ],
    })
      // NzModalService is not injected from the root here: the component imports NzModalModule,
      // whose providers land in the component's own standalone injector and shadow anything
      // `providers` above declares. Overriding the provider itself is what actually binds the
      // spy — without it the real service runs and opens modal DOM during the spec.
      .overrideProvider(NzModalService, { useValue: modal })
      // The behaviour under test is in the class; an empty template keeps the spec free of
      // the ng-zorro and icon setup the real markup needs. `set` replaces only the template,
      // so the component's own imports — and the DI they bring — stay in place.
      .overrideComponent(TimestampEditorComponent, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(TimestampEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // Loading runs through firstValueFrom, so the signals settle a microtask later.
    await fixture.whenStable();
  }

  describe('construction', () => {
    it('resolves every injected dependency', async () => {
      // Regression guard: every field initialiser on the class runs at construction, so a new
      // `inject()` with no provider here fails the whole spec rather than one assertion.
      await expectAsync(setup({ recitation: 'sample-recitation' })).toBeResolved();

      expect(component).toBeTruthy();
    });
  });

  describe('route context', () => {
    it('refuses to load when the recitation slug is missing from the link', async () => {
      await setup({});

      expect(component.loadError()).toBeTruthy();
      expect(recitations.recitationTracksList).not.toHaveBeenCalled();
    });

    it('loads the track and its boundaries when the link is complete', async () => {
      await setup({ recitation: 'sample-recitation' });

      expect(component.loadError()).toBeNull();
      expect(component.track()?.id).toBe(12);
      expect(component.markers().length).toBe(6);
    });

    it('passes the quality through to the track lookup', async () => {
      // A quality the recitation actually has (see RECITATION.qualities).
      await setup({ recitation: 'sample-recitation', quality: '128kbps' });

      expect(recitations.recitationTracksList).toHaveBeenCalledWith(
        jasmine.objectContaining({ quality: '128kbps' })
      );
    });

    it('refuses a quality the recitation does not have instead of using the default one', async () => {
      await setup({ recitation: 'sample-recitation', quality: 'high-quality' });

      expect(component.loadError()).toBeTruthy();
      expect(recitations.recitationTracksList).not.toHaveBeenCalled();
    });

    it('reports a track that is not in the recitation', async () => {
      await setup({ recitation: 'sample-recitation' }, { trackMissing: true });

      expect(component.loadError()).toBeTruthy();
      expect(component.track()).toBeNull();
    });
  });

  describe('boundary loading failures', () => {
    it('keeps the audio playable when the timestamps cannot be read', async () => {
      await setup({ recitation: 'sample-recitation' }, { failTimestamps: true });

      // Non-fatal by design: metadata and playback still work while the contract settles.
      expect(component.track()?.id).toBe(12);
      expect(component.loadError()).toBeNull();
      expect(component.timestampsError()).toBeTruthy();
      expect(component.markers().length).toBe(0);
    });
  });

  describe('editing', () => {
    it('starts clean and becomes dirty once a marker moves', async () => {
      await setup({ recitation: 'sample-recitation' });

      expect(component.dirty()).toBeFalse();

      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      expect(component.dirty()).toBeTrue();
      expect(component.selectedDriftMs()).toBe(-100);
    });

    it('ignores nudges while nothing is selected', async () => {
      await setup({ recitation: 'sample-recitation' });

      component.nudge(-100);

      expect(component.dirty()).toBeFalse();
    });

    it('restores the loaded values when changes are discarded', async () => {
      await setup({ recitation: 'sample-recitation' });

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      component.discardChanges();

      expect(component.dirty()).toBeFalse();
      expect(component.selectedId()).toBeNull();
    });

    it('leaves without confirming while there is nothing to lose', async () => {
      await setup({ recitation: 'sample-recitation' });

      expect(component.canDeactivate()).toBeTrue();
      expect(modal.confirm).not.toHaveBeenCalled();
    });

    it('asks before leaving with a marker still moved', async () => {
      await setup({ recitation: 'sample-recitation' });

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      // The promise settles from the modal's own callbacks, which the spy never invokes.
      void component.canDeactivate();

      expect(modal.confirm).toHaveBeenCalled();
    });
  });

  describe('an unknown track length', () => {
    it('refuses to move a marker until a duration is known', async () => {
      await setup({ recitation: 'sample-recitation' }, { noDuration: true });

      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      // A zero duration clamps every marker to 0, and a save would then persist those zeros.
      expect(component.canMoveMarkers()).toBeFalse();
      expect(component.dirty()).toBeFalse();
      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(10_000);
    });

    it('reports no range issues while there is no range to check against', async () => {
      await setup({ recitation: 'sample-recitation' }, { noDuration: true });

      expect(component.issues()).toEqual([]);
    });

    it('takes the duration the decode discovered and unlocks editing', async () => {
      await setup({ recitation: 'sample-recitation' }, { noDuration: true });

      component.peaks.set({ durationMs: 60_000, resolution: 100, data: new Float32Array(0) });

      expect(component.durationMs()).toBe(60_000);
      expect(component.canMoveMarkers()).toBeTrue();
    });
  });

  describe('a track over the waveform length cap', () => {
    let fetchSpy: jasmine.Spy;

    beforeEach(async () => {
      fetchSpy = spyOn(window, 'fetch').and.returnValue(new Promise<Response>(() => undefined));
      await setup({ recitation: 'sample-recitation' }, { longTrack: true });
    });

    it('does not download the audio until asked', () => {
      expect(component.peaksOptInRequired()).toBeTrue();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('decodes the waveform once the user opts in', () => {
      component.loadWaveformAnyway();

      expect(fetchSpy).toHaveBeenCalledWith(TRACK.audio_url, jasmine.any(Object));
      expect(component.peaksOptInRequired()).toBeFalse();
      expect(component.peaksError()).toBeNull();
      expect(component.peaksLoading()).toBeTrue();
    });
  });

  /** The peaks fetch reads its body through native promises that `whenStable` does not track. */
  async function peaksSettled(): Promise<void> {
    for (let tick = 0; tick < 100 && component.peaksLoading(); tick++) {
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  describe('a long track whose peaks the backend precomputed', () => {
    let fetchSpy: jasmine.Spy;

    beforeEach(async () => {
      // 90 minutes at 100 pairs a second, as the backend stores it.
      const stored = new Int8Array(2 * 90 * 60 * 100).fill(64);
      fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve(new Response(stored.buffer))
      );
      await setup({ recitation: 'sample-recitation' }, { longTrack: true, precomputedPeaks: true });
      await peaksSettled();
    });

    it('draws the stored peaks without asking first or downloading the audio', () => {
      expect(fetchSpy).toHaveBeenCalledOnceWith(PEAKS_URL, jasmine.any(Object));
      expect(component.peaksOptInRequired()).toBeFalse();
      expect(component.peaksError()).toBeNull();
      expect(component.peaks()?.durationMs).toBe(90 * 60 * 1_000);
      expect(component.peaks()?.data[1]).toBe(0.5);
    });
  });

  describe('a track whose precomputed peaks cannot be fetched', () => {
    beforeEach(async () => {
      spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response('', { status: 403 })));
      await setup({ recitation: 'sample-recitation' }, { precomputedPeaks: true });
      await peaksSettled();
    });

    it('shows the waveform error and keeps the editor usable', () => {
      expect(component.peaks()).toBeNull();
      expect(component.peaksError()).toBe('ADMIN.AUDIO.TIMESTAMPS.ERRORS.WAVEFORM_FAILED');
      expect(component.canMoveMarkers()).toBeTrue();
    });
  });

  describe('a track with no length on its row', () => {
    let fetchSpy: jasmine.Spy;

    /** Stands in for the `<audio>` element reporting its metadata. */
    function metadataArrives(durationSeconds: number): void {
      component['playback'].attach({
        paused: true,
        currentTime: 0,
        duration: durationSeconds,
        play: () => Promise.resolve(),
        pause: () => undefined,
      });
      component.onLoadedMetadata();
    }

    beforeEach(async () => {
      fetchSpy = spyOn(window, 'fetch').and.returnValue(new Promise<Response>(() => undefined));
      await setup({ recitation: 'sample-recitation' }, { noDuration: true });
    });

    it('waits for the media metadata before deciding whether to decode', () => {
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(component.peaksOptInRequired()).toBeFalse();
    });

    it('decodes once the metadata shows the track is under the cap', () => {
      metadataArrives(60);

      expect(fetchSpy).toHaveBeenCalledWith(TRACK.audio_url, jasmine.any(Object));
    });

    it('asks first once the metadata shows the track is over the cap', () => {
      metadataArrives(90 * 60);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(component.peaksOptInRequired()).toBeTrue();
    });

    it('asks first when the metadata carries no usable length', () => {
      metadataArrives(Number.POSITIVE_INFINITY);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(component.peaksOptInRequired()).toBeTrue();
    });

    it('asks first when the media fails to load at all', () => {
      component.onMediaError();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(component.peaksOptInRequired()).toBeTrue();
    });
  });

  describe('boundary issues', () => {
    /** Ayah 2 starting at 8 s overlaps ayah 1, which ends at 9 s. */
    async function setupWithOverlap(): Promise<void> {
      await setup({ recitation: 'sample-recitation' });
      component.markers.update((markers) =>
        markers.map((m) => (m.id === 'ayah-2-start' ? { ...m, ms: 8_000 } : m))
      );
    }

    it('says what each issue is, on which ayah, and the times involved', async () => {
      await setupWithOverlap();

      expect(component.issueRows()).toEqual([
        jasmine.objectContaining({
          whereKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.WHERE_AYAH',
          whereParams: { surah: 1, ayah: 2 },
          whatKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.OVERLAP',
          whatParams: { at: '00:00:08.000', other: '00:00:09.000', surah: 1, previous: 1 },
        }),
      ]);
    });

    it('names a surah bound by its surah rather than an ayah', async () => {
      await setup({ recitation: 'sample-recitation' });
      component.markers.update((markers) =>
        markers.map((m) => (m.id === 'surah-end' ? { ...m, ms: 90_000 } : m))
      );

      expect(component.issueRows()).toEqual([
        jasmine.objectContaining({
          whereKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.WHERE_SURAH_END',
          whatKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.PAST_END',
          whatParams: jasmine.objectContaining({ at: '00:01:30.000', other: '00:01:00.000' }),
        }),
      ]);
    });

    it('selects the boundary an issue names and brings it into view', async () => {
      await setupWithOverlap();
      component.view.set({ startMs: 40_000, endMs: 50_000 });

      component.goToIssue(component.issues()[0]);
      fixture.detectChanges();

      expect(component.selectedId()).toBe('ayah-2-start');
      expect(component.playheadMs()).toBe(8_000);
      const view = component.view();
      expect(view.startMs <= 8_000 && view.endMs >= 8_000).toBeTrue();
    });

    it('clears the issue once the boundary is moved back', async () => {
      await setupWithOverlap();
      component.goToIssue(component.issues()[0]);

      component.nudge(1_000);
      component.nudge(100);

      expect(component.issues()).toEqual([]);
    });
  });

  describe('following the playhead', () => {
    it('turns the page when a seek takes the playhead off screen, keeping the zoom', async () => {
      await setup({ recitation: 'sample-recitation' });
      component.view.set({ startMs: 0, endMs: 2_000 });

      component.seekTo(5_000);
      fixture.detectChanges();

      expect(component.view()).toEqual({ startMs: 4_800, endMs: 6_800 });
    });

    it('keeps a pan made while the playhead stays put', async () => {
      await setup({ recitation: 'sample-recitation' });
      component.seekTo(1_000);
      fixture.detectChanges();

      component.onViewChanged({ startMs: 3_000, endMs: 5_000 });
      fixture.detectChanges();

      expect(component.view()).toEqual({ startMs: 3_000, endMs: 5_000 });
    });
  });

  describe('keyboard shortcuts', () => {
    function press(key: string, target: EventTarget): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);

      return event;
    }

    it('claims Space for playback when nothing else has focus', async () => {
      await setup({ recitation: 'sample-recitation' });

      expect(press(' ', document.body).defaultPrevented).toBeTrue();
    });

    it('leaves Space and Enter to the control that has focus', async () => {
      await setup({ recitation: 'sample-recitation' });
      const button = document.createElement('button');
      document.body.appendChild(button);

      try {
        // Cancelling these would stop every button on the page — nudge, zoom, save, each ayah
        // bound — from being usable from the keyboard.
        expect(press(' ', button).defaultPrevented).toBeFalse();
        expect(press('Enter', button).defaultPrevented).toBeFalse();
      } finally {
        button.remove();
      }
    });

    it('keeps the seek and nudge keys working while a button has focus', async () => {
      await setup({ recitation: 'sample-recitation' });
      const button = document.createElement('button');
      document.body.appendChild(button);

      try {
        // Only the activation keys are conceded; a button does nothing with these.
        expect(press('ArrowRight', button).defaultPrevented).toBeTrue();
        expect(press('.', button).defaultPrevented).toBeTrue();
      } finally {
        button.remove();
      }
    });
  });

  describe('saving', () => {
    it('sends the edited boundaries and clears the dirty flag', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.save.and.returnValue(of(UPLOAD_OK));

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      expect(timestamps.save).toHaveBeenCalled();
      expect(component.dirty()).toBeFalse();
    });

    it('saves against the recitation id and the quality the route names', async () => {
      await setup({ recitation: 'sample-recitation', quality: '128kbps' });
      timestamps.save.and.returnValue(of(UPLOAD_OK));

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      const input = timestamps.save.calls.mostRecent().args[0];
      expect(input.assetId).toBe(7);
      expect(input.qualityId).toBe(9);
      expect(input.track.id).toBe(12);
      expect(input.timestamps.ayahs[1].start_ms).toBe(9_900);
    });

    it('falls back to the default quality when the route names none', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.save.and.returnValue(of(UPLOAD_OK));

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      expect(timestamps.save.calls.mostRecent().args[0].qualityId).toBeNull();
    });

    it('does not call the API when nothing has changed', async () => {
      await setup({ recitation: 'sample-recitation' });

      await component.save();

      expect(timestamps.save).not.toHaveBeenCalled();
    });
  });
});
