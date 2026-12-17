import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalRef, NzModalService } from 'ng-zorro-antd/modal';
import { ReplaySubject, Subject, of, throwError } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { RecitationsService } from '../../../recitations/services/recitations.service';
import type { RecitationSurahTrackListItem } from '../../../recitations/models/recitation-tracks.models';
import type { TimingAyah, TrackIssue, TrackTimings } from '../../models/audio-timestamps.models';
import type { IssueReportOut } from '../../../issues/models/issues.models';
import { IssuesService } from '../../../issues/services/issues.service';
import {
  AudioTimestampsService,
  TimingsConflictError,
  TimingsInvalidError,
} from '../../services/audio-timestamps.service';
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

function timingAyah(number: number, startMs: number | null, endMs: number | null): TimingAyah {
  return {
    ayahKey: `1:${number}`,
    number,
    text: 'بِسۡمِ ٱللَّهِ',
    startMs,
    endMs,
    reviewStatus: startMs == null ? null : 'unreviewed',
    reviewedBy: null,
    reviewedAt: null,
  };
}

/** Ayahs 1 and 2 timed (with a 1 s pause between them), ayah 3 untimed. */
const TIMINGS: TrackTimings = {
  trackId: 12,
  assetId: 7,
  qualityId: 3,
  surahNumber: 1,
  durationMs: 60_000,
  revision: 'rev-1',
  ayahs: [timingAyah(1, 0, 9_000), timingAyah(2, 10_000, 19_000), timingAyah(3, null, null)],
};

describe('TimestampEditorComponent', () => {
  let fixture: ComponentFixture<TimestampEditorComponent>;
  let component: TimestampEditorComponent;
  let recitations: jasmine.SpyObj<RecitationsService>;
  let timestamps: jasmine.SpyObj<AudioTimestampsService>;
  let modal: jasmine.SpyObj<NzModalService>;
  let issues: jasmine.SpyObj<IssuesService>;

  /** Query params decide whether the page has enough context to load anything. */
  async function setup(
    queryParams: Record<string, string>,
    options: {
      failTimestamps?: boolean;
      trackMissing?: boolean;
      noDuration?: boolean;
      longTrack?: boolean;
      precomputedPeaks?: boolean;
      timings?: TrackTimings;
      issues?: Map<string, TrackIssue[]>;
      failIssues?: boolean;
      staff?: boolean;
      /** Permissions the user lacks at the tenant (everything else is granted). */
      denied?: string[];
    } = {}
  ): Promise<void> {
    recitations = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'recitationTracksList',
    ]);
    timestamps = jasmine.createSpyObj<AudioTimestampsService>('AudioTimestampsService', [
      'loadTrackTimings',
      'saveTrackTimings',
      'setReview',
      'listIssues',
    ]);
    timestamps.listIssues.and.returnValue(
      options.failIssues
        ? throwError(() => new Error('issues down'))
        : of(options.issues ?? new Map<string, TrackIssue[]>())
    );
    issues = jasmine.createSpyObj<IssuesService>('IssuesService', ['patch']);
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
    timestamps.loadTrackTimings.and.returnValue(
      options.failTimestamps
        ? throwError(() => new Error('unavailable'))
        : of(options.timings ?? TIMINGS)
    );

    await TestBed.configureTestingModule({
      imports: [TimestampEditorComponent, TranslateModule.forRoot()],
      providers: [
        { provide: RecitationsService, useValue: recitations },
        { provide: AudioTimestampsService, useValue: timestamps },
        {
          provide: AdminAuthService,
          useValue: {
            hasPermission: (code: string) => !(options.denied ?? []).includes(code),
            isStaff: () => options.staff ?? true,
          },
        },
        { provide: IssuesService, useValue: issues },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', [
            'success',
            'error',
            'info',
            'warning',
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

  describe('language', () => {
    it('follows a language switch made while the editor is open', async () => {
      await setup({ recitation: 'sample-recitation' });
      const translate = TestBed.inject(TranslateService);
      translate.use('en');
      expect(component.isRtl()).toBeFalse();

      translate.use('ar');

      expect(component.isRtl()).toBeTrue();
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
      expect(component.markers().length).toBe(4);
      expect(timestamps.loadTrackTimings).toHaveBeenCalledWith(12);
      expect(component.ayahs().length).toBe(3);
    });

    it('passes the quality through to the track lookup', async () => {
      // A quality the recitation actually has (see RECITATION.qualities).
      await setup({ recitation: 'sample-recitation', quality: '128kbps' });

      expect(recitations.recitationTracksList).toHaveBeenCalledWith(
        jasmine.objectContaining({ quality: '128kbps' })
      );
    });

    it('opens a non-default quality with its timings', async () => {
      await setup({ recitation: 'sample-recitation', quality: 'echo' });

      // Timings are read by track id, so every quality has them — not just the default one.
      expect(timestamps.loadTrackTimings).toHaveBeenCalledWith(12);
      expect(component.markers().length).toBe(4);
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

    it('names a word by its ayah and place at word level', async () => {
      await setup(
        { recitation: 'sample-recitation' },
        {
          timings: {
            ...TIMINGS,
            levels: ['ayah', 'word'],
            words: [
              {
                ayahKey: '1:1',
                ayahNumber: 1,
                order: 1,
                position: 1,
                text: 'a',
                startMs: 0,
                endMs: 4_000,
                confidence: 1,
                repetitionType: '',
              },
              {
                ayahKey: '1:1',
                ayahNumber: 1,
                order: 2,
                position: 2,
                text: 'b',
                startMs: 3_000,
                endMs: 9_000,
                confidence: 1,
                repetitionType: '',
              },
            ],
          },
        }
      );
      component.setLevel('word');

      expect(component.issueRows()).toEqual([
        jasmine.objectContaining({
          whereKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.WHERE_WORD',
          whereParams: jasmine.objectContaining({ label: '1:2' }),
          whatKey: 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.OVERLAP_UNIT',
          whatParams: jasmine.objectContaining({ previous: '1:1' }),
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

    it('a button clicked with the mouse gives Space back to playback', async () => {
      await setup({ recitation: 'sample-recitation' });
      const button = document.createElement('button');
      fixture.nativeElement.appendChild(button);
      button.focus();

      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

      expect(document.activeElement).not.toBe(button);
    });

    it('a button pressed from the keyboard keeps its focus', async () => {
      await setup({ recitation: 'sample-recitation' });
      const button = document.createElement('button');
      fixture.nativeElement.appendChild(button);
      button.focus();

      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));

      expect(document.activeElement).toBe(button);
    });

    it('leaves Enter and Space to a focused menu item', async () => {
      await setup({ recitation: 'sample-recitation' });
      const item = document.createElement('li');
      item.className = 'ant-dropdown-menu-item';
      item.tabIndex = 0;
      document.body.appendChild(item);
      const snap = spyOn(component, 'snapToPlayhead');

      try {
        expect(press('Enter', item).defaultPrevented).toBeFalse();
        expect(press(' ', item).defaultPrevented).toBeFalse();
        expect(snap).not.toHaveBeenCalled();
      } finally {
        item.remove();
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
    const saved = (ayah2Start: number): TrackTimings & { changed: string[] } => ({
      ...TIMINGS,
      revision: 'rev-2',
      ayahs: [
        timingAyah(1, 0, 9_000),
        timingAyah(2, ayah2Start, 19_000),
        timingAyah(3, null, null),
      ],
      changed: ['1:2'],
    });

    it('sends the edited boundaries and clears the dirty flag', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.saveTrackTimings.and.returnValue(of(saved(9_900)));

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      expect(timestamps.saveTrackTimings).toHaveBeenCalledWith(
        12,
        'rev-1',
        [{ ayahKey: '1:2', startMs: 9_900, endMs: 19_000 }],
        { words: [], sentences: null }
      );
      expect(component.dirty()).toBeFalse();
    });

    it('save sends only ayah rows (no surah bounds)', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.saveTrackTimings.and.returnValue(of(saved(9_900)));

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      const rows = timestamps.saveTrackTimings.calls.mostRecent().args[2];
      expect(rows.every((r) => /^1:\d+$/.test(r.ayahKey))).toBeTrue();
    });

    it('sends the new revision on the next save', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.saveTrackTimings.and.returnValue(of(saved(9_900)));
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      component.nudge(-100);
      await component.save();

      expect(timestamps.saveTrackTimings.calls.mostRecent().args[1]).toBe('rev-2');
    });

    it('conflict opens the reload dialog', async () => {
      await setup({ recitation: 'sample-recitation' });
      timestamps.saveTrackTimings.and.returnValue(
        throwError(() => new TimingsConflictError('rev-9'))
      );

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();

      expect(modal.confirm).toHaveBeenCalled();
      expect(component.dirty()).toBeTrue();
    });

    describe('approving an edited ayah before saving', () => {
      type ReviewAnswer =
        ReturnType<typeof timestamps.setReview> extends import('rxjs').Observable<infer T>
          ? T
          : never;
      const accepted = (keys: string[], status: ReviewAnswer['ayahs'][number]['reviewStatus']) => ({
        ayahs: keys.map((k) => ({
          ayahKey: k,
          reviewStatus: status,
          reviewedBy: 'Me',
          reviewedAt: 't',
        })),
        reviewedCount: keys.length,
        timedCount: 2,
      });
      /** Answers for the next review calls, in order; later calls succeed at once. */
      let pending: Subject<ReviewAnswer>[];

      beforeEach(async () => {
        await setup({ recitation: 'sample-recitation' });
        pending = [];
        timestamps.setReview.and.callFake(
          (_id, keys, status) => pending.shift() ?? of(accepted(keys, status))
        );
        // The server resets an approved ayah whose times change, so the save answers unreviewed.
        timestamps.saveTrackTimings.and.returnValue(of(saved(9_900)));
      });

      it('keeps the approval given after the edit', async () => {
        component.selectMarker('ayah-2-start');
        component.nudge(-100);
        await component.approve(component.reviewRows()[1]);

        await component.save();

        expect(timestamps.setReview.calls.mostRecent().args).toEqual([
          12,
          ['1:2'],
          'approved',
          'rev-2',
        ]);
        expect(component.reviewRows()[1].ayah.reviewStatus).toBe('approved');
      });

      it('lets an edit made after the approval reset it', async () => {
        await component.approve(component.reviewRows()[1]);
        component.selectMarker('ayah-2-start');
        component.nudge(-100);

        await component.save();

        expect(timestamps.setReview).toHaveBeenCalledTimes(1);
        expect(component.reviewRows()[1].ayah.reviewStatus).toBe('unreviewed');
      });

      it('keeps the times approved, not ones moved while the approval was on its way', async () => {
        const answer = new Subject<
          ReturnType<typeof timestamps.setReview> extends import('rxjs').Observable<infer T>
            ? T
            : never
        >();
        timestamps.setReview.and.returnValue(answer);
        component.selectMarker('ayah-2-start');
        component.nudge(-200);
        const approving = component.approve(component.reviewRows()[1]);
        component.selectMarker('ayah-2-start');
        component.nudge(100);
        answer.next({
          ayahs: [{ ayahKey: '1:2', reviewStatus: 'approved', reviewedBy: 'Me', reviewedAt: 't' }],
          reviewedCount: 1,
          timedCount: 2,
        });
        answer.complete();
        await approving;

        await component.save();

        expect(timestamps.setReview).toHaveBeenCalledTimes(1);
      });

      describe('with a flag still on its way', () => {
        let approval: Subject<ReviewAnswer>;
        let flag: Subject<ReviewAnswer>;

        beforeEach(() => {
          approval = new ReplaySubject<ReviewAnswer>(1);
          flag = new ReplaySubject<ReviewAnswer>(1);
          pending = [approval, flag];
          component.selectMarker('ayah-2-start');
          component.nudge(-100);
        });

        const startAll = () => {
          const approving = component.approve(component.reviewRows()[1]);
          component.toggleFlag(component.reviewRows()[1]);
          return { approving, saving: component.save() };
        };

        it('the save waits for it, and a flag that lands is not overwritten by a replay', async () => {
          const { approving, saving } = startAll();
          approval.next(accepted(['1:2'], 'approved'));
          approval.complete();
          await approving;
          await new Promise((resolve) => setTimeout(resolve));

          expect(timestamps.saveTrackTimings).not.toHaveBeenCalled();

          flag.next(accepted(['1:2'], 'flagged'));
          flag.complete();
          await saving;

          expect(timestamps.saveTrackTimings).toHaveBeenCalledTimes(1);
          expect(timestamps.setReview.calls.allArgs().map((a) => a[2])).toEqual([
            'approved',
            'flagged',
          ]);
        });

        it('a flag that fails leaves the approval to replay after the save', async () => {
          const { approving, saving } = startAll();
          approval.next(accepted(['1:2'], 'approved'));
          approval.complete();
          await approving;
          flag.error(new Error('down'));
          await saving;

          expect(timestamps.setReview.calls.mostRecent().args).toEqual([
            12,
            ['1:2'],
            'approved',
            'rev-2',
          ]);
          expect(component.reviewRows()[1].ayah.reviewStatus).toBe('approved');
        });
      });

      describe('with a flag asked for while the save is on its way', () => {
        let flag: ReplaySubject<ReviewAnswer>;
        const flush = () => new Promise((resolve) => setTimeout(resolve));

        beforeEach(async () => {
          flag = new ReplaySubject<ReviewAnswer>(1);
          timestamps.setReview.and.callFake((_id, keys, status) =>
            status === 'flagged' ? flag : of(accepted(keys, status))
          );
          component.selectMarker('ayah-2-start');
          component.nudge(-100);
          await component.approve(component.reviewRows()[1]);
        });

        const saveThenFlag = async () => {
          const answer = new Subject<TrackTimings & { changed: string[] }>();
          timestamps.saveTrackTimings.and.returnValue(answer);
          const saving = component.save();
          component.toggleFlag(component.reviewRows()[1]);
          answer.next(saved(9_900));
          answer.complete();
          await saving;
        };

        it('replays the approval before the flag, so a flag that lands wins', async () => {
          await saveThenFlag();
          flag.next(accepted(['1:2'], 'flagged'));
          flag.complete();
          await flush();

          expect(timestamps.setReview.calls.allArgs().map((a) => a[2])).toEqual([
            'approved',
            'approved',
            'flagged',
          ]);
          expect(component.reviewRows()[1].ayah.reviewStatus).toBe('flagged');
        });

        it('keeps the replayed approval when the flag fails', async () => {
          await saveThenFlag();

          expect(component.reviewRows()[1].ayah.reviewStatus).toBe('flagged'); // still pending

          flag.error(new Error('down'));
          await flush();

          expect(component.reviewRows()[1].ayah.reviewStatus).toBe('approved');
        });
      });

      it('drops the approval when the ayah is edited again before saving', async () => {
        component.selectMarker('ayah-2-start');
        component.nudge(-200);
        await component.approve(component.reviewRows()[1]);
        component.selectMarker('ayah-2-start');
        component.nudge(100);

        await component.save();

        expect(timestamps.setReview).toHaveBeenCalledTimes(1);
      });
    });

    it('holds edits while a save is in flight', async () => {
      await setup({ recitation: 'sample-recitation' });
      const answer = new Subject<TrackTimings & { changed: string[] }>();
      timestamps.saveTrackTimings.and.returnValue(answer);
      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      const saving = component.save();
      // The answer replaces every marker, so anything moved now would silently vanish.
      expect(component.canMoveMarkers()).toBeFalse();
      component.nudge(-100);
      component.onMarkerDragged({ markerId: 'ayah-1-end', ms: 8_000, unlink: false });
      component.undo();
      component.discardChanges();
      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(9_900);
      expect(component.markers().find((m) => m.id === 'ayah-1-end')?.ms).toBe(9_000);

      answer.next(saved(9_900));
      answer.complete();
      await saving;

      expect(component.canMoveMarkers()).toBeTrue();
      expect(component.dirty()).toBeFalse();
    });

    it('a refused save names the ayahs and selects the first', async () => {
      await setup({ recitation: 'sample-recitation' });
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      timestamps.saveTrackTimings.and.returnValue(
        throwError(
          () =>
            new TimingsInvalidError([
              { ayahKey: '1:2', code: 'overlap' },
              { ayahKey: '1:1', code: 'end_after_track' },
            ])
        )
      );
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      component.selectedAyahKey.set(null);

      await component.save();

      expect(message.error).toHaveBeenCalledTimes(1);
      expect(message.error.calls.mostRecent().args[0]).toContain('1:1');
      expect(message.error.calls.mostRecent().args[0]).toContain('1:2');
      expect(component.selectedAyahKey()).toBe('1:1');
      expect(component.dirty()).toBeTrue();
    });

    it('a refused word or sentence is named by its place', async () => {
      await setup({ recitation: 'sample-recitation' });
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      timestamps.saveTrackTimings.and.returnValue(
        throwError(
          () =>
            new TimingsInvalidError([
              { ayahKey: '1:2', code: 'word_overlap', level: 'word', order: 3 },
              { ayahKey: '1:2', code: 'sentence_overlap', level: 'sentence', index: 4 },
            ])
        )
      );
      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      await component.save();

      const text = message.error.calls.mostRecent().args[0] as string;
      expect(text).toContain('1:2 · 3');
      expect(text).toContain('#4');
    });

    it('a failed reload after a conflict keeps the draft', async () => {
      await setup({ recitation: 'sample-recitation' });
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      timestamps.saveTrackTimings.and.returnValue(
        throwError(() => new TimingsConflictError('rev-9'))
      );
      let reload: () => Promise<void> | void = () => undefined;
      modal.confirm.and.callFake(((options: { nzOnOk: () => Promise<void> | void }) => {
        reload = options.nzOnOk;
        return {} as never;
      }) as never);
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      await component.save();
      timestamps.loadTrackTimings.and.returnValue(throwError(() => new Error('offline')));

      await reload();

      expect(component.dirty()).toBeTrue();
      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(9_900);
      expect(message.error).toHaveBeenCalled();
    });

    it('does not call the API when nothing has changed', async () => {
      await setup({ recitation: 'sample-recitation' });

      await component.save();

      expect(timestamps.saveTrackTimings).not.toHaveBeenCalled();
    });

    it('beforeunload is prevented only when dirty', async () => {
      await setup({ recitation: 'sample-recitation' });
      const clean = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      component.onBeforeUnload(clean);
      expect(clean.defaultPrevented).toBeFalse();

      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      const dirty = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      component.onBeforeUnload(dirty);
      expect(dirty.defaultPrevented).toBeTrue();
    });
  });

  describe('review workflow', () => {
    /** Six evenly paced ayahs and one three times too long (1:7): a clear duration outlier. */
    const REVIEW_TIMINGS: TrackTimings = {
      ...TIMINGS,
      ayahs: [
        ...[0, 1, 2, 3, 4, 5].map((i) => timingAyah(i + 1, i * 2_000, i * 2_000 + 1_000)),
        timingAyah(7, 12_000, 15_000),
      ],
    };

    const reviewOk = (keys: string[], status: 'approved' | 'flagged' | 'unreviewed') =>
      of({
        ayahs: keys.map((k) => ({
          ayahKey: k,
          reviewStatus: status,
          reviewedBy: 'Me',
          reviewedAt: 't',
        })),
        reviewedCount: 1,
        timedCount: 7,
      });

    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: REVIEW_TIMINGS });
      timestamps.setReview.and.callFake((_id, keys, status) => reviewOk(keys, status));
    });

    it('lists the outlier as a suspect', () => {
      expect(component.suspectRows().map((r) => r.ayah.ayahKey)).toEqual(['1:7']);
    });

    it('capsule next selects next suspect and seeks', () => {
      component.goToSuspect(1);

      expect(component.selectedAyahKey()).toBe('1:7');
      expect(component.playheadMs()).toBe(12_000);
    });

    it('approve & next moves to next suspect', async () => {
      component.selectAyah(component.reviewRows()[0]);

      await component.approveAndNext();

      expect(timestamps.setReview).toHaveBeenCalledWith(12, ['1:1'], 'approved', 'rev-1');
      expect(component.selectedAyahKey()).toBe('1:7');
      expect(component.reviewRows()[0].ayah.reviewStatus).toBe('approved');
    });

    it('approve rolls back on error and shows one toast', async () => {
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      timestamps.setReview.and.returnValue(throwError(() => new Error('down')));
      component.selectAyah(component.reviewRows()[1]);

      const ok = await component.approve();

      expect(ok).toBeFalse();
      expect(component.reviewRows()[1].ayah.reviewStatus).toBe('unreviewed');
      expect(message.error).toHaveBeenCalledTimes(1);
    });

    it('a failed review rolls back only its own ayahs', async () => {
      const first = new Subject<never>();
      timestamps.setReview.and.returnValues(first, reviewOk(['1:2'], 'approved'));

      const failing = component.approve(component.reviewRows()[0]);
      const second = component.approve(component.reviewRows()[1]);
      first.error(new Error('down'));
      await Promise.all([failing, second]);

      expect(component.reviewRows()[0].ayah.reviewStatus).toBe('unreviewed');
      expect(component.reviewRows()[1].ayah.reviewStatus).toBe('approved');
    });

    it('a review refused as stale opens the reload dialog and rolls back', async () => {
      timestamps.setReview.and.returnValue(throwError(() => new TimingsConflictError('rev-9')));

      const ok = await component.approve(component.reviewRows()[0]);

      expect(ok).toBeFalse();
      expect(component.reviewRows()[0].ayah.reviewStatus).toBe('unreviewed');
      expect(modal.confirm).toHaveBeenCalled();
    });

    describe('overlapping reviews of one ayah', () => {
      type Answer =
        ReturnType<typeof reviewOk> extends import('rxjs').Observable<infer T> ? T : never;
      let approval: Subject<Answer>;
      let flag: Subject<Answer>;

      beforeEach(() => {
        approval = new ReplaySubject<Answer>(1);
        flag = new ReplaySubject<Answer>(1);
        timestamps.setReview.and.returnValues(approval, flag);
      });

      const status = () => component.reviewRows()[0].ayah.reviewStatus;
      // Queued requests go out on later microtasks; a timer lets them all run.
      const settled = () => new Promise((resolve) => setTimeout(resolve));
      const answer = (subject: Subject<Answer>, state: 'approved' | 'flagged') => {
        reviewOk(['1:1'], state).subscribe((r) => subject.next(r));
        subject.complete();
      };

      it('reaches the server one review at a time, in the order asked', async () => {
        const row = component.reviewRows()[0];
        const approving = component.approve(row);
        component.toggleFlag(row);
        await settled();

        expect(timestamps.setReview).toHaveBeenCalledTimes(1);
        expect(status()).toBe('flagged');

        answer(approval, 'approved');
        await approving;
        await settled();

        expect(timestamps.setReview).toHaveBeenCalledTimes(2);
        expect(timestamps.setReview.calls.mostRecent().args[2]).toBe('flagged');
        expect(status()).toBe('flagged'); // the approval's answer does not hide the queued flag
        answer(flag, 'flagged');
        await settled();
        expect(status()).toBe('flagged');
      });

      it('a failed review does not undo a later one on the same ayah', async () => {
        const row = component.reviewRows()[0];
        const approving = component.approve(row);
        component.toggleFlag(row);

        approval.error(new Error('down'));
        await approving;
        answer(flag, 'flagged');
        await settled();

        expect(status()).toBe('flagged');
      });

      it('both failing leaves the last confirmed state, not an unconfirmed approval', async () => {
        const row = component.reviewRows()[0];
        const approving = component.approve(row);
        component.toggleFlag(row);

        approval.error(new Error('down'));
        await approving;
        flag.error(new Error('down'));
        await settled();

        expect(status()).toBe('unreviewed');
      });

      it('an approval that succeeded is shown when the flag after it fails', async () => {
        const row = component.reviewRows()[0];
        const approving = component.approve(row);
        component.toggleFlag(row);

        answer(approval, 'approved');
        await approving;
        flag.error(new Error('down'));
        await settled();

        expect(status()).toBe('approved');
      });

      it('a reload waits for a pending review and then shows the reloaded state', async () => {
        timestamps.setReview.and.returnValue(flag);
        component.toggleFlag(component.reviewRows()[0]);
        timestamps.loadTrackTimings.and.returnValue(
          of({
            ...REVIEW_TIMINGS,
            revision: 'rev-2',
            ayahs: REVIEW_TIMINGS.ayahs.map((a, i) =>
              i === 0 ? { ...a, reviewStatus: 'approved' as const } : a
            ),
          })
        );
        timestamps.loadTrackTimings.calls.reset();
        const reloading = (
          component as unknown as { loadTimestamps(reload: boolean): Promise<void> }
        ).loadTimestamps(true);
        await settled();

        expect(timestamps.loadTrackTimings).not.toHaveBeenCalled();

        flag.error(new Error('down'));
        await reloading;

        expect(status()).toBe('approved');
      });

      it('a reload keeps showing a review queued behind it', async () => {
        const answerLater = new Subject<TrackTimings>();
        timestamps.loadTrackTimings.and.returnValue(answerLater);
        const reloading = (
          component as unknown as { loadTimestamps(reload: boolean): Promise<void> }
        ).loadTimestamps(true);
        timestamps.setReview.and.returnValue(flag);
        component.toggleFlag(component.reviewRows()[0]);

        answerLater.next(REVIEW_TIMINGS);
        answerLater.complete();
        await reloading;
        await settled();

        expect(status()).toBe('flagged');
        expect(timestamps.setReview).toHaveBeenCalledTimes(1);
      });

      const reloadWhileApproving = async (moveFirstAyah: boolean) => {
        const answerLater = new Subject<TrackTimings>();
        timestamps.loadTrackTimings.and.returnValue(answerLater);
        const reloading = (
          component as unknown as { loadTimestamps(reload: boolean): Promise<void> }
        ).loadTimestamps(true);
        timestamps.setReview.and.returnValue(reviewOk(['1:1'], 'approved'));
        const approving = component.approve(component.reviewRows()[0]);

        answerLater.next({
          ...REVIEW_TIMINGS,
          revision: 'rev-2',
          ayahs: REVIEW_TIMINGS.ayahs.map((a, i) =>
            i === 0 && moveFirstAyah ? { ...a, endMs: a.endMs! - 200 } : a
          ),
        });
        answerLater.complete();
        await reloading;
        return approving;
      };

      it('an approval queued behind a reload that moved the ayah is not sent', async () => {
        const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;

        const ok = await reloadWhileApproving(true);

        expect(ok).toBeFalse();
        expect(timestamps.setReview).not.toHaveBeenCalled();
        expect(status()).toBe('unreviewed');
        expect(message.warning).toHaveBeenCalledTimes(1);
      });

      it('an approval queued behind a reload that left the ayah alone is sent', async () => {
        const ok = await reloadWhileApproving(false);

        expect(ok).toBeTrue();
        expect(timestamps.setReview.calls.mostRecent().args[3]).toBe('rev-2');
        expect(status()).toBe('approved');
      });

      it('one stale baseline opens one reload dialog', async () => {
        timestamps.setReview.and.returnValue(throwError(() => new TimingsConflictError('rev-9')));
        const afterClose = new Subject<void>();
        modal.confirm.and.returnValue({ afterClose } as unknown as NzModalRef);

        await component.approve(component.reviewRows()[0]);
        await component.approve(component.reviewRows()[1]);

        expect(modal.confirm).toHaveBeenCalledTimes(1);
        afterClose.next(); // closed without reloading: a later conflict asks again
        await component.approve(component.reviewRows()[1]);
        expect(modal.confirm).toHaveBeenCalledTimes(2);
        modal.confirm.calls.reset();
        await component.approve(component.reviewRows()[1]);

        expect(modal.confirm).not.toHaveBeenCalled();
        expect(component.reviewRows()[1].ayah.reviewStatus).toBe('unreviewed');
      });
    });

    it('an approved suspect no longer counts', async () => {
      component.goToSuspect(1);

      await component.approve();

      expect(component.suspectRows()).toEqual([]);
      expect(component.reviewedCount()).toBe(1);
    });

    it('flag toggles flagged and back', async () => {
      component.selectAyah(component.reviewRows()[2]);

      component.toggleFlag();
      await fixture.whenStable();
      expect(component.reviewRows()[2].ayah.reviewStatus).toBe('flagged');

      component.toggleFlag();
      await fixture.whenStable();
      expect(timestamps.setReview.calls.mostRecent().args[2]).toBe('unreviewed');
    });

    it('approve all non-suspects waits until the waveform has been sound-checked', () => {
      component.peaks.set(null);

      component.approveNonSuspects();

      expect(modal.confirm).not.toHaveBeenCalled();
    });

    it('approve all non-suspects confirms with count and batches by 300', async () => {
      const many: TrackTimings = {
        ...TIMINGS,
        ayahs: Array.from({ length: 301 }, (_, i) =>
          timingAyah(i + 1, i * 2_000, i * 2_000 + 1_000)
        ),
      };
      TestBed.resetTestingModule();
      // No known length: 301 ayahs run past the 60 s fixture track and would all be out of range.
      await setup({ recitation: 'sample-recitation' }, { timings: many, noDuration: true });
      timestamps.setReview.and.callFake((_id, keys, status) => reviewOk(keys, status));
      // A flat waveform: decoded, so the sound check ran, but it hints at nothing.
      component.peaks.set({
        durationMs: 602_000,
        resolution: 100,
        data: new Float32Array(120_400),
      });
      let done: Promise<void> = Promise.resolve();
      modal.confirm.and.callFake(((options: { nzOnOk: () => Promise<void> }) => {
        done = options.nzOnOk();
        return {} as never;
      }) as never);

      component.approveNonSuspects();
      await done;

      const confirmOptions = modal.confirm.calls.mostRecent().args[0] as { nzTitle: string };
      expect(confirmOptions.nzTitle).toContain('APPROVE_NON_SUSPECTS_TITLE');
      expect(timestamps.setReview.calls.count()).toBe(2);
      expect(timestamps.setReview.calls.argsFor(0)[1].length).toBe(300);
      expect(timestamps.setReview.calls.argsFor(1)[1].length).toBe(1);
    });

    it('?show=flagged restores the list filter', async () => {
      TestBed.resetTestingModule();
      await setup({ recitation: 'sample-recitation', show: 'flagged' });

      expect(component.listFilter()).toBe('flagged');
    });

    it('changing the filter writes it to the URL without a history entry', () => {
      const router = TestBed.inject(Router) as unknown as { navigate: jasmine.Spy };

      component.setListFilter('suspects');

      expect(router.navigate).toHaveBeenCalledWith(
        [],
        jasmine.objectContaining({ queryParams: { show: 'suspects' }, replaceUrl: true })
      );
    });
  });

  describe('linked boundaries and undo', () => {
    /** Ayah 1 ends 20 ms before ayah 2 starts: one joint. */
    const JOINED: TrackTimings = {
      ...TIMINGS,
      ayahs: [timingAyah(1, 0, 9_990), timingAyah(2, 10_010, 19_000)],
    };

    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: JOINED });
    });

    const ms = (id: string) => component.markers().find((m) => m.id === id)?.ms;

    it('hides the closing edge of a joint from the canvas', () => {
      expect(component.canvasMarkers().map((m) => m.id)).not.toContain('ayah-1-end');
    });

    it('a drag moves both edges of a joint and shows the badge', () => {
      component.selectMarker('ayah-2-start');
      component.onMarkerDragged({ markerId: 'ayah-2-start', ms: 11_000, unlink: false });

      expect(ms('ayah-1-end')).toBe(11_000);
      expect(ms('ayah-2-start')).toBe(11_000);
      expect(component.dragBadge()).toEqual({ ms: 11_000, unlinked: false });

      component.onMarkerReleased();
      expect(component.dragBadge()).toBeNull();
    });

    it('selecting the hidden end of a joint selects its drawn start', () => {
      component.selectMarker('ayah-1-end');

      expect(component.selectedId()).toBe('ayah-2-start');
      expect(component.selectedAyahKey()).toBe('1:2');
    });

    it('shift-drag splits the joint', () => {
      component.onMarkerDragged({ markerId: 'ayah-2-start', ms: 11_000, unlink: true });

      expect(ms('ayah-1-end')).toBe(9_990);
      expect(ms('ayah-2-start')).toBe(11_000);
    });

    it('undo after drag restores previous ms', () => {
      component.onMarkerDragged({ markerId: 'ayah-2-start', ms: 10_500, unlink: false });
      component.onMarkerDragged({ markerId: 'ayah-2-start', ms: 11_000, unlink: false });
      component.onMarkerReleased();

      component.undo();

      expect(ms('ayah-2-start')).toBe(10_010);
      expect(ms('ayah-1-end')).toBe(9_990);
      expect(component.canRedo()).toBeTrue();

      component.redo();
      expect(ms('ayah-2-start')).toBe(11_000);
    });
  });

  describe('a lone edge brought next to its neighbour', () => {
    // TIMINGS: ayah 1 ends at 9 000, ayah 2 starts at 10 000 — a real pause, not a joint.
    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' });
    });

    const ms = (id: string) => component.markers().find((m) => m.id === id)?.ms;

    it('does not pick the neighbour up later in the same drag', () => {
      component.onMarkerDragged({ markerId: 'ayah-1-end', ms: 9_985, unlink: false });
      component.onMarkerDragged({ markerId: 'ayah-1-end', ms: 9_988, unlink: false });
      component.onMarkerReleased();

      expect(ms('ayah-1-end')).toBe(9_988);
      expect(ms('ayah-2-start')).toBe(10_000);
    });

    it('does not pick the neighbour up on the next nudge', () => {
      component.selectMarker('ayah-1-end');
      component.nudge(980);
      component.nudge(10);

      expect(ms('ayah-1-end')).toBe(9_990);
      expect(ms('ayah-2-start')).toBe(10_000);
    });

    it('moves as a joint once the handle is picked up again', () => {
      component.onMarkerDragged({ markerId: 'ayah-1-end', ms: 9_990, unlink: false });
      component.onMarkerReleased();

      component.onMarkerDragged({ markerId: 'ayah-1-end', ms: 9_500, unlink: false });

      expect(ms('ayah-2-start')).toBe(9_500);
    });
  });

  describe('reviewer tools', () => {
    // TIMINGS: ayah 1 0–9 000, ayah 2 10 000–19 000.
    const ms = (id: string) => component.activeMarkers().find((m) => m.id === id)?.ms;

    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' });
    });

    it('a double-click opens exact times for the unit under it', () => {
      component.onEditAt(12_000);

      expect(component.selectedId()).toBe('ayah-2-start');
      expect(component.editingTimes()).toEqual(
        jasmine.objectContaining({ unit: 2, start: '00:00:10.000', end: '00:00:19.000' })
      );
    });

    it('typed times move both edges as one undo step', () => {
      component.onEditAt(12_000);

      expect(component.applyEditTimes('10.250', '0:18.5')).toBeTrue();

      expect([ms('ayah-2-start'), ms('ayah-2-end')]).toEqual([10_250, 18_500]);
      expect(component.editingTimes()).toBeNull();
      component.undo();
      expect([ms('ayah-2-start'), ms('ayah-2-end')]).toEqual([10_000, 19_000]);
    });

    it('OK in the dialog applies what was typed into its fields', () => {
      component.onEditAt(12_000);
      component.typeEditTime('start', '10.5');
      component.typeEditTime('end', '18');

      component.confirmEditTimes();

      expect([ms('ayah-2-start'), ms('ayah-2-end')]).toEqual([10_500, 18_000]);
    });

    it('typed times that are not times, or end before they start, are refused', () => {
      component.onEditAt(12_000);

      expect(component.applyEditTimes('abc', '18')).toBeFalse();
      expect(component.editingTimes()?.error).toBeTruthy();
      expect(component.applyEditTimes('18', '12')).toBeFalse();
      expect(ms('ayah-2-start')).toBe(10_000);
    });

    it('resets one unit to its loaded times', () => {
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      component.selectMarker('ayah-1-end');
      component.nudge(100);

      component.resetUnit(2);

      expect(ms('ayah-2-start')).toBe(10_000);
      expect(ms('ayah-1-end')).toBe(9_100);
    });

    it('closes tiny gaps after confirming how many', () => {
      component.selectMarker('ayah-1-end');
      component.nudge(800); // gap 9 800 → 10 000: 200 ms
      let ok: () => void = () => undefined;
      modal.confirm.and.callFake(((options: { nzOnOk: () => void }) => {
        ok = options.nzOnOk;
        return {} as never;
      }) as never);

      component.closeTinyGaps();
      ok();

      expect(ms('ayah-1-end')).toBe(9_900);
      expect(ms('ayah-2-start')).toBe(9_900);
    });

    it('says so when there is no tiny gap to close', () => {
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;

      component.closeTinyGaps();

      expect(modal.confirm).not.toHaveBeenCalled();
      expect(message.info).toHaveBeenCalled();
    });

    it('centres the view on the playhead (C)', () => {
      component.onViewChanged({ startMs: 0, endMs: 4_000 });
      component.seekTo(30_000);

      component.centerOnPlayhead();

      expect(component.view()).toEqual({ startMs: 28_000, endMs: 32_000 });
    });

    it('the right-click menu plays, zooms to and resets the unit it was opened on', () => {
      const playRange = spyOn(
        (
          component as unknown as {
            playback: { playRange: (from: number, to: number, opts?: object) => void };
          }
        ).playback,
        'playRange'
      );
      component.onContextMenu({ ms: 12_000, event: new MouseEvent('contextmenu') });

      expect(component.menuUnit()).toBe(2);
      component.playUnit(2);
      expect(playRange).toHaveBeenCalledWith(10_000, 19_000, { loop: false });
      component.zoomToUnit(2);
      expect(component.view().startMs).toBeLessThan(10_000);
      expect(component.view().endMs).toBeGreaterThan(19_000);
      expect(component.view().endMs - component.view().startMs).toBeLessThan(20_000);
    });

    it('the waveform height follows a drag of its bottom edge, within limits', () => {
      component.setWaveformHeight(240);

      component.onResizeStart(new PointerEvent('pointerdown', { clientY: 500 }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientY: 560 }));
      expect(component.waveformHeight()).toBe(300);
      window.dispatchEvent(new PointerEvent('pointermove', { clientY: 2_000 }));
      expect(component.waveformHeight()).toBe(500);
      window.dispatchEvent(new PointerEvent('pointerup', { clientY: 2_000 }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientY: 500 }));
      expect(component.waveformHeight()).toBe(500);
    });
  });

  describe('word and sentence levels', () => {
    function w(ayah: number, order: number, startMs: number, endMs: number, rep = '') {
      return {
        ayahKey: `1:${ayah}`,
        ayahNumber: ayah,
        order,
        position: order,
        text: `w${ayah}${order}`,
        startMs,
        endMs,
        confidence: 1,
        repetitionType: rep,
      };
    }
    function sen(index: number, ayah: number, startMs: number, endMs: number) {
      return {
        index,
        startAyah: ayah,
        endAyah: ayah,
        text: `s${index}`,
        startMs,
        endMs,
        confidence: null,
        repetitionType: '',
      };
    }
    const LEVELED: TrackTimings = {
      ...TIMINGS,
      levels: ['ayah', 'sentence', 'word'],
      words: [
        w(1, 1, 0, 4_000),
        w(1, 2, 4_500, 9_000),
        w(2, 1, 10_000, 14_000),
        w(2, 2, 14_200, 15_000, 'waqf_ibtida'),
        w(2, 3, 15_100, 19_000),
      ],
      sentences: [sen(1, 1, 0, 9_000), sen(2, 2, 10_000, 14_000), sen(3, 2, 14_200, 19_000)],
    };
    const ms = (id: string) => component.activeMarkers().find((m) => m.id === id)?.ms;

    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: LEVELED });
    });

    it('offers every level the track has and starts on ayahs', () => {
      expect(component.levels()).toEqual(['ayah', 'sentence', 'word']);
      expect(component.level()).toBe('ayah');
    });

    it('a track with ayah timings only stays on ayahs', async () => {
      TestBed.resetTestingModule();
      await setup({ recitation: 'sample-recitation' });

      component.setLevel('word');

      expect(component.levels()).toEqual(['ayah']);
      expect(component.level()).toBe('ayah');
    });

    it('at word level the handles are the words, labelled ayah:order', () => {
      component.setLevel('word');

      expect(component.activeMarkers().length).toBe(10);
      expect(component.activeMarkers()[2].label).toBe('1:2');
      expect(component.regions()[3].tint).toBe('repetition');
    });

    it('an ayah’s last word and the next ayah’s first never move as one', () => {
      const touching: TrackTimings = {
        ...LEVELED,
        words: [w(1, 1, 0, 9_000), w(2, 1, 9_010, 19_000)],
      };
      TestBed.resetTestingModule();
      return setup({ recitation: 'sample-recitation' }, { timings: touching }).then(() => {
        component.setLevel('word');
        expect(component.canvasMarkers().map((m) => m.id)).toContain('ayah-1-end');

        component.onMarkerDragged({ markerId: 'ayah-2-start', ms: 9_500, unlink: false });

        expect(ms('ayah-2-start')).toBe(9_500);
        expect(ms('ayah-1-end')).toBe(9_000);
      });
    });

    it('selecting a word selects its ayah', () => {
      component.setLevel('word');

      component.selectMarker('ayah-4-start');

      expect(component.selectedAyahKey()).toBe('1:2');
    });

    it('a moved word is saved on its own, the ayahs untouched', async () => {
      timestamps.saveTrackTimings.and.returnValue(of({ ...LEVELED, changed: ['1:1'] }));
      component.setLevel('word');
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      expect(component.dirty()).toBeTrue();

      await component.save();

      expect(timestamps.saveTrackTimings).toHaveBeenCalledWith(12, 'rev-1', [], {
        words: [{ ayahKey: '1:1', order: 2, startMs: 4_400, endMs: 9_000 }],
        sentences: null,
      });
    });

    it('splits a sentence at the playhead and merges it back, each one undo step', () => {
      component.setLevel('sentence');
      component.selectMarker('ayah-1-start');
      component.seekTo(4_000);

      component.splitSentence();
      expect(component.sentences().map((x) => [x.startMs, x.endMs])).toEqual([
        [0, 4_000],
        [4_000, 9_000],
        [10_000, 14_000],
        [14_200, 19_000],
      ]);

      component.mergeSentence();
      expect(component.sentences().length).toBe(3);

      component.undo();
      expect(component.sentences().length).toBe(4);
      component.undo();
      expect(component.sentences().length).toBe(3);
      expect(component.dirty()).toBeFalse();
    });

    it('S splits the sentence under the playhead, not an older selection', () => {
      component.setLevel('sentence');
      component.selectMarker('ayah-1-start');
      component.seekTo(16_000);

      component.splitSentence();

      expect(component.sentences().map((x) => [x.startMs, x.endMs])).toEqual([
        [0, 9_000],
        [10_000, 14_000],
        [14_200, 16_000],
        [16_000, 19_000],
      ]);
    });

    it('merging the last sentence says there is nothing after it', () => {
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      component.setLevel('sentence');

      component.mergeSentence(3);

      expect(component.sentences().length).toBe(3);
      expect(message.info).toHaveBeenCalled();
    });

    it('after a split elsewhere, an untouched sentence still resets to its own loaded times', () => {
      component.setLevel('sentence');
      component.selectMarker('ayah-3-end');
      component.nudge(-100);
      component.seekTo(4_000);
      component.splitSentence();

      component.resetUnit(4);

      expect(component.sentences()[3].endMs).toBe(19_000);
    });

    it('a changed sentence list is saved whole', async () => {
      timestamps.saveTrackTimings.and.returnValue(of({ ...LEVELED, changed: ['1:2'] }));
      component.setLevel('sentence');
      component.selectMarker('ayah-2-start');
      component.mergeSentence();

      await component.save();

      const finer = timestamps.saveTrackTimings.calls.mostRecent().args[3]!;
      expect(finer.words).toEqual([]);
      expect(finer.sentences!.map((x) => [x.startMs, x.endMs, x.text])).toEqual([
        [0, 9_000, 's1'],
        [10_000, 19_000, 's2 s3'],
      ]);
    });

    it('undo goes back to the level the edit was made at', () => {
      component.setLevel('word');
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      component.setLevel('ayah');

      component.undo();

      expect(component.level()).toBe('word');
      expect(ms('ayah-2-start')).toBe(4_500);
    });

    it('the panel gets the selected ayah’s words with their live times', () => {
      component.selectAyah(component.reviewRows()[1]);

      expect(component.panelWords().map((x) => x.order)).toEqual([1, 2, 3]);
    });

    it('lists repetitions and steps through them (R / Shift+R)', () => {
      expect(component.repetitions()).toEqual([
        jasmine.objectContaining({ ayahKey: '1:2', startMs: 14_200, endMs: 15_000 }),
      ]);
      component.seekTo(0);

      component.goToRepetition(1);

      expect(component.playheadMs()).toBe(14_200);
      expect(component.selectedAyahKey()).toBe('1:2');
    });

    it('a word below the confidence threshold makes its ayah a hint', () => {
      const low: TrackTimings = {
        ...LEVELED,
        words: LEVELED.words!.map((x, i) => (i === 0 ? { ...x, confidence: 0.85 } : x)),
      };
      TestBed.resetTestingModule();
      return setup({ recitation: 'sample-recitation' }, { timings: low }).then(() => {
        component.setConfidenceThreshold(90);
        expect(component.reviewRows()[0].reasons.map((r) => r.reason)).toContain('low-confidence');

        component.setConfidenceThreshold(80);
        expect(component.reviewRows()[0].reasons.map((r) => r.reason)).not.toContain(
          'low-confidence'
        );
      });
    });

    it('the panel gets the sentences of its ayah', () => {
      component.selectAyah(component.reviewRows()[1]);

      expect(component.panelSentences().map((x) => x.index)).toEqual([2, 3]);
    });

    it('panel Edit with nothing selected edits the panel ayah’s first unit at this level', () => {
      component.setLevel('word');
      component.selectedAyahKey.set('1:2');

      component.editPanelTimes();

      expect(component.editingTimes()?.unit).toBe(3);
    });

    it('a refused word selects that word', async () => {
      timestamps.saveTrackTimings.and.returnValue(
        throwError(
          () =>
            new TimingsInvalidError([
              { ayahKey: '1:2', code: 'word_overlap', level: 'word', order: 2 },
            ])
        )
      );
      component.setLevel('word');
      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      await component.save();

      expect(component.level()).toBe('word');
      expect(component.selectedId()).toBe('ayah-4-start');
    });

    it('typed times that had to be adjusted say so', () => {
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      component.onEditAt(12_000); // ayah 2: 10 000–19 000; ayah 1 ends at 9 000

      component.applyEditTimes('5', '18');

      expect(message.info).toHaveBeenCalled();
    });

    it('discarding resets every level', () => {
      component.setLevel('word');
      component.selectMarker('ayah-2-start');
      component.nudge(-100);
      component.setLevel('sentence');
      component.selectMarker('ayah-1-start');
      component.seekTo(4_000);
      component.splitSentence();

      component.discardChanges();

      expect(component.dirty()).toBeFalse();
      expect(component.sentences().length).toBe(3);
    });
  });

  describe('review keyboard', () => {
    function key(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: k,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      document.body.dispatchEvent(event);
      return event;
    }

    const playback = () =>
      (
        component as unknown as {
          playback: { playRange: jasmine.Spy; positionMs: { set(v: number): void } };
        }
      ).playback;

    beforeEach(async () => {
      await setup({ recitation: 'sample-recitation' });
      spyOn(playback() as never, 'playRange' as never);
      timestamps.setReview.and.callFake((_id, keys, status) =>
        of({
          ayahs: keys.map((k) => ({
            ayahKey: k,
            reviewStatus: status,
            reviewedBy: 'Me',
            reviewedAt: 't',
          })),
          reviewedCount: 0,
          timedCount: 2,
        })
      );
    });

    it('M moves nearest handle to playhead while playing', () => {
      playback().positionMs.set(9_400);

      key('m');

      expect(component.markers().find((m) => m.id === 'ayah-1-end')?.ms).toBe(9_400);
    });

    it('P plays the selected ayah range', () => {
      component.selectAyah(component.reviewRows()[1]);

      key('p');

      expect(playback().playRange).toHaveBeenCalledWith(10_000, 19_000, { loop: false });
    });

    it('L toggles loop', () => {
      component.selectAyah(component.reviewRows()[0]);

      key('l');

      expect(playback().playRange).toHaveBeenCalledWith(0, 9_000, { loop: true });
    });

    it('B plays PREROLL/POSTROLL around the selected handle', () => {
      component.selectMarker('ayah-2-start');

      key('b');

      expect(playback().playRange).toHaveBeenCalledWith(8_500, 11_500);
    });

    it('A, Shift+A, F set review', async () => {
      component.selectAyah(component.reviewRows()[0]);

      key('a');
      await fixture.whenStable();
      expect(timestamps.setReview).toHaveBeenCalledWith(12, ['1:1'], 'approved', 'rev-1');

      key('f');
      await fixture.whenStable();
      expect(timestamps.setReview).toHaveBeenCalledWith(12, ['1:1'], 'flagged', 'rev-1');

      key('A', { shiftKey: true });
      await fixture.whenStable();
      expect(timestamps.setReview.calls.count()).toBe(3);
    });

    it('a held review or move key acts once, not on every repeat', () => {
      component.selectAyah(component.reviewRows()[0]);

      for (const k of ['a', 'f', 'm']) key(k, { repeat: true });
      key('A', { shiftKey: true, repeat: true });

      expect(timestamps.setReview).not.toHaveBeenCalled();
      expect(component.dirty()).toBeFalse();
    });

    it('held nudge and seek keys keep repeating', () => {
      component.selectMarker('ayah-2-start');

      key('.', { repeat: true });

      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(10_010);
    });

    it('works on an Arabic keyboard layout (matched by physical key)', async () => {
      component.selectAyah(component.reviewRows()[0]);
      component.selectMarker('ayah-2-start');

      key('و', { code: 'Comma' });
      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(9_990);
      key('ز', { code: 'Period', shiftKey: true });
      expect(component.markers().find((m) => m.id === 'ayah-2-start')?.ms).toBe(10_090);

      key('ش', { code: 'KeyA' });
      await fixture.whenStable();
      expect(timestamps.setReview).toHaveBeenCalledWith(12, ['1:2'], 'approved', 'rev-1');
    });

    it('Caps Lock does not turn A into Shift+A', () => {
      const approveAndNext = spyOn(component, 'approveAndNext').and.resolveTo();
      component.selectAyah(component.reviewRows()[0]);

      key('A', { code: 'KeyA' });

      expect(approveAndNext).not.toHaveBeenCalled();
      expect(timestamps.setReview).toHaveBeenCalledWith(12, ['1:1'], 'approved', 'rev-1');
    });

    it('review keys act on the selected ayah only, not the one playing', () => {
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      playback().positionMs.set(12_000); // inside ayah 2, nothing selected

      key('a');
      key('A', { shiftKey: true });
      key('f');

      expect(timestamps.setReview).not.toHaveBeenCalled();
      expect(message.info).toHaveBeenCalled();
    });

    it('an untimed ayah is never sent for review', async () => {
      const untimed = component.reviewRows().find((r) => r.ayah.ayahKey === '1:3')!;

      expect(await component.approve(untimed)).toBeFalse();
      component.toggleFlag(untimed);

      expect(timestamps.setReview).not.toHaveBeenCalled();
    });

    it('shortcuts stay quiet while a dialog is open', () => {
      const dialog = document.createElement('div');
      dialog.className = 'ant-modal-wrap';
      document.body.appendChild(dialog);
      spyOn(component, 'save').and.resolveTo();
      component.selectAyah(component.reviewRows()[0]);
      try {
        key('s', { metaKey: true });
        key('a');
        key('.');

        expect(component.save).not.toHaveBeenCalled();
        expect(timestamps.setReview).not.toHaveBeenCalled();
        expect(component.dirty()).toBeFalse();
      } finally {
        dialog.remove();
      }
    });

    it('Esc with the review drawer open leaves the selection alone', () => {
      component.selectAyah(component.reviewRows()[0]);
      component.reviewDrawerOpen.set(true);

      key('Escape');

      expect(component.selectedAyahKey()).toBe('1:1');
    });

    it('Cmd+Z / Cmd+Shift+Z / Ctrl+Y undo and redo', () => {
      component.selectMarker('ayah-2-start');
      component.nudge(-100);

      key('z', { metaKey: true });
      expect(component.dirty()).toBeFalse();
      key('z', { metaKey: true, shiftKey: true });
      expect(component.dirty()).toBeTrue();
      key('z', { ctrlKey: true });
      key('y', { ctrlKey: true });
      expect(component.dirty()).toBeTrue();
    });

    it('Esc cancels loop and deselects', () => {
      component.selectAyah(component.reviewRows()[0]);

      key('Escape');

      expect(component.selectedAyahKey()).toBeNull();
      expect(component.selectedId()).toBeNull();
    });

    it('selecting an untimed ayah leaves no handle selected', () => {
      component.selectMarker('ayah-2-start');

      component.selectAyah(component.reviewRows().find((r) => r.ayah.ayahKey === '1:3')!);

      expect(component.selectedId()).toBeNull();
      component.nudge(-100);
      expect(component.dirty()).toBeFalse();
    });

    it('↓ selects the next ayah', () => {
      component.selectAyah(component.reviewRows()[0]);

      key('ArrowDown');

      expect(component.selectedAyahKey()).toBe('1:2');
    });

    it('keys are ignored while typing in an input', () => {
      const input = document.createElement('input');
      document.body.appendChild(input);
      try {
        const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
        input.dispatchEvent(event);
        expect(timestamps.setReview).not.toHaveBeenCalled();
      } finally {
        input.remove();
      }
    });
  });

  describe('approve all (B38)', () => {
    /** 1:1 approved, 1:2 flagged, 1:3 unreviewed, 1:4 untimed. */
    const MIXED: TrackTimings = {
      ...TIMINGS,
      ayahs: [
        { ...timingAyah(1, 0, 9_000), reviewStatus: 'approved' },
        { ...timingAyah(2, 10_000, 19_000), reviewStatus: 'flagged' },
        timingAyah(3, 20_000, 29_000),
        timingAyah(4, null, null),
      ],
    };

    const reviewOk = (keys: string[]) =>
      of({
        ayahs: keys.map((k) => ({
          ayahKey: k,
          reviewStatus: 'approved' as const,
          reviewedBy: 'Me',
          reviewedAt: 't',
        })),
        reviewedCount: 3,
        timedCount: 3,
      });

    it('confirms with how many will change and approves every timed ayah not yet approved', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: MIXED });
      timestamps.setReview.and.callFake((_id, keys) => reviewOk(keys));
      let done: Promise<void> = Promise.resolve();
      modal.confirm.and.callFake(((options: { nzOnOk: () => Promise<void> }) => {
        done = options.nzOnOk();
        return {} as never;
      }) as never);
      const translate = TestBed.inject(TranslateService);
      spyOn(translate, 'instant').and.callFake(((key: string, params?: object) =>
        params ? `${key} ${JSON.stringify(params)}` : key) as never);

      component.approveAll();
      await done;

      const options = modal.confirm.calls.mostRecent().args[0] as { nzTitle: string };
      expect(options.nzTitle).toContain('APPROVE_ALL_TITLE');
      expect(options.nzTitle).toContain('PLURAL.AYAHS.other {\\"count\\":2}');
      expect(options.nzTitle).toContain('"surah":"Al-Fatihah"');
      expect(timestamps.setReview).toHaveBeenCalledOnceWith(
        12,
        ['1:2', '1:3'],
        'approved',
        'rev-1'
      );
      expect(component.reviewedCount()).toBe(3);
      expect(component.reviewedPercent()).toBe(100);
    });

    it('says the count in the right Arabic plural form', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: MIXED });
      const translate = TestBed.inject(TranslateService);
      translate.use('ar');
      spyOn(translate, 'instant').and.callFake(((key: string, params?: object) =>
        params ? `${key} ${JSON.stringify(params)}` : key) as never);

      component.approveAll();

      const options = modal.confirm.calls.mostRecent().args[0] as { nzTitle: string };
      expect(options.nzTitle).toContain('PLURAL.AYAHS.two');
      expect(options.nzTitle).toContain('"surah":"الفاتحة"');
    });

    it('needs no waveform: suspects are approved too', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: MIXED });
      component.peaks.set(null);

      component.approveAll();

      expect(modal.confirm).toHaveBeenCalled();
    });

    it('asks nothing when every timed ayah is already approved', async () => {
      await setup(
        { recitation: 'sample-recitation' },
        {
          timings: {
            ...TIMINGS,
            ayahs: [{ ...timingAyah(1, 0, 9_000), reviewStatus: 'approved' }],
          },
        }
      );

      component.approveAll();

      expect(component.approveAllCount()).toBe(0);
      expect(modal.confirm).not.toHaveBeenCalled();
    });
  });

  describe('issue reports (B39)', () => {
    const report = (id: number, status: TrackIssue['status'] = 'pending'): TrackIssue => ({
      id,
      description: 'Starts too late',
      status,
      createdAt: '2026-12-08T10:00:00Z',
      sourceApp: null,
    });
    const THREE: TrackTimings = {
      ...TIMINGS,
      ayahs: [
        timingAyah(1, 0, 9_000),
        timingAyah(2, 10_000, 19_000),
        timingAyah(3, 20_000, 29_000),
      ],
    };
    const ISSUES = () =>
      new Map<string, TrackIssue[]>([
        ['1:1', [report(5)]],
        ['1:3', [report(6), report(7, 'under_review')]],
      ]);

    it("loads the track's open reports and counts them per ayah row and region", async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });

      expect(timestamps.listIssues).toHaveBeenCalledWith(12);
      expect(component.reviewRows().map((r) => r.openIssues)).toEqual([1, 0, 2]);
      expect(component.regions().map((r) => r.issues)).toEqual([1, 0, 2]);
      expect(component.reportRows().map((r) => r.ayah.ayahKey)).toEqual(['1:1', '1:3']);
    });

    it("shows the selected ayah's reports", async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });

      component.selectAyah(component.reviewRows()[2]);

      expect(component.panelReports().map((i) => i.id)).toEqual([6, 7]);
    });

    it('names the panel ayah by surah name in the interface language', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });
      const translate = TestBed.inject(TranslateService);
      spyOn(translate, 'instant').and.callFake(((key: string, params?: object) =>
        params ? `${key} ${JSON.stringify(params)}` : key) as never);

      component.selectAyah(component.reviewRows()[2]);

      expect(component.panelPlace()).toBe(
        'ADMIN.AUDIO.TIMESTAMPS.REPORTS.PLACE {"surah":"Al-Fatihah","ayah":"3"}'
      );
      expect(component.ayahPlace(3, true)).toBe(
        'ADMIN.AUDIO.TIMESTAMPS.REPORTS.PLACE {"surah":"الفاتحة","ayah":"٣"}'
      );
    });

    it('steps through ayahs with reports, seeking and wrapping around', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });
      component.selectAyah(component.reviewRows()[0]);

      component.goToReport(1);
      expect(component.selectedAyahKey()).toBe('1:3');
      expect(component.playheadMs()).toBe(20_000);

      component.goToReport(1);
      expect(component.selectedAyahKey()).toBe('1:1');

      component.goToReport(-1);
      expect(component.selectedAyahKey()).toBe('1:3');
    });

    it('resolving a report saves its status and drops it from the open ones', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });
      issues.patch.and.returnValue(of({ id: 6, status: 'resolved' } as IssueReportOut));

      await component.setReportStatus({ issue: report(6), status: 'resolved' });

      expect(issues.patch).toHaveBeenCalledOnceWith(6, { status: 'resolved' });
      const toast = (
        TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>
      ).success.calls.mostRecent().args[0] as string;
      expect(toast).not.toContain('1:3');
      expect(component.reviewRows()[2].openIssues).toBe(1);
      expect(component.reportBusy().has(6)).toBeFalse();
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      expect(message.success).toHaveBeenCalledTimes(1);
    });

    it('a report moved to under review stays open with its new status', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });
      issues.patch.and.returnValue(of({ id: 5, status: 'under_review' } as IssueReportOut));

      await component.setReportStatus({ issue: report(5), status: 'under_review' });

      component.selectAyah(component.reviewRows()[0]);
      expect(component.panelReports().map((i) => i.status)).toEqual(['under_review']);
    });

    it("a refused status change keeps the report and shows the backend's message once", async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, issues: ISSUES() });
      issues.patch.and.returnValue(
        throwError(() => ({ status: 403, error: { message: 'Not allowed here.' } }))
      );
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;

      await component.setReportStatus({ issue: report(5), status: 'resolved' });

      expect(component.reviewRows()[0].openIssues).toBe(1);
      expect(message.error).toHaveBeenCalledTimes(1);
      expect(component.reportBusy().has(5)).toBeFalse();
    });

    it("a member who may update the recitation may change a report's status", async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, staff: false });

      expect(component.canChangeReportStatus()).toBeTrue();
    });

    it("a member who may not update the recitation may not change a report's status", async () => {
      await setup(
        { recitation: 'sample-recitation' },
        { timings: THREE, staff: false, denied: ['portal_update_recitation'] }
      );

      expect(component.canChangeReportStatus()).toBeFalse();
    });

    it("staff may change a report's status without the recitation permission", async () => {
      await setup(
        { recitation: 'sample-recitation' },
        { timings: THREE, staff: true, denied: ['portal_update_recitation'] }
      );

      expect(component.canChangeReportStatus()).toBeTrue();
    });

    it('without the view permission loads no reports', async () => {
      await setup(
        { recitation: 'sample-recitation' },
        {
          timings: THREE,
          issues: ISSUES(),
          staff: false,
          denied: ['portal_view_issue_reports'],
        }
      );

      expect(timestamps.listIssues).not.toHaveBeenCalled();
      expect(component.canViewReports()).toBeFalse();
      expect(component.reviewRows().map((r) => r.openIssues)).toEqual([0, 0, 0]);
      expect(component.reportRows()).toEqual([]);
    });

    it('staff see the reports without the view permission', async () => {
      await setup(
        { recitation: 'sample-recitation' },
        { timings: THREE, issues: ISSUES(), staff: true, denied: ['portal_view_issue_reports'] }
      );

      expect(timestamps.listIssues).toHaveBeenCalledWith(12);
      expect(component.reportRows().length).toBe(2);
    });

    it('a show=issues link opens on every ayah without the view permission', async () => {
      await setup(
        { recitation: 'sample-recitation', show: 'issues' },
        { timings: THREE, staff: false, denied: ['portal_view_issue_reports'] }
      );

      expect(component.listFilter()).toBe('all');
    });

    it('reports that fail to load leave the timings usable', async () => {
      await setup({ recitation: 'sample-recitation' }, { timings: THREE, failIssues: true });

      expect(component.reviewRows().length).toBe(3);
      expect(component.reportRows()).toEqual([]);
      const message = TestBed.inject(NzMessageService) as jasmine.SpyObj<NzMessageService>;
      expect(message.error).toHaveBeenCalledTimes(1);
    });
  });
});
