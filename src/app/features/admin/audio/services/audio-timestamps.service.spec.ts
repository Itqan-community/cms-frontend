import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { CALLER_SHOWS_ERRORS } from '../../../../core/interceptors/caller-shows-errors.context';
import {
  AudioTimestampsService,
  TimingsConflictError,
  TimingsInvalidError,
} from './audio-timestamps.service';

const URL = `${environment.ADMIN_API_BASE_URL}/recitation-tracks/12/timings/`;

const OUT = {
  track_id: 12,
  asset_id: 7,
  quality_id: 4,
  surah_number: 2,
  duration_ms: 60_000,
  revision: 'abc',
  ayahs: [
    {
      ayah_key: '2:1',
      number: 1,
      text: 'الٓمٓ',
      start_ms: 0,
      end_ms: 9_500,
      review_status: 'approved',
      reviewed_by: 'Ahmad',
      reviewed_at: '2026-12-03T10:00:00Z',
      confidence: 0.98,
    },
    {
      ayah_key: '2:2',
      number: 2,
      text: 'ذَٰلِكَ',
      start_ms: null,
      end_ms: null,
      review_status: null,
      reviewed_by: null,
      reviewed_at: null,
    },
  ],
};

describe('AudioTimestampsService', () => {
  let service: AudioTimestampsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AudioTimestampsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loadTrackTimings maps snake_case to TimingAyah', async () => {
    const result = firstValueFrom(service.loadTrackTimings(12));
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush(OUT);

    const timings = await result;
    expect(timings.trackId).toBe(12);
    expect(timings.revision).toBe('abc');
    expect(timings.ayahs[0]).toEqual({
      ayahKey: '2:1',
      number: 1,
      text: 'الٓمٓ',
      startMs: 0,
      endMs: 9_500,
      reviewStatus: 'approved',
      reviewedBy: 'Ahmad',
      reviewedAt: '2026-12-03T10:00:00Z',
      confidence: 0.98,
    });
    expect(timings.ayahs[1].startMs).toBeNull();
    expect(timings.ayahs[1].confidence).toBeNull();
    expect(timings.levels).toEqual(['ayah']);
    expect(timings.words).toEqual([]);
    expect(timings.sentences).toEqual([]);
  });

  it('loadTrackTimings maps word and sentence timings', async () => {
    const result = firstValueFrom(service.loadTrackTimings(12));
    http.expectOne(URL).flush({
      ...OUT,
      levels: ['ayah', 'sentence', 'word'],
      words: [
        {
          ayah_key: '2:1',
          order: 2,
          position: 1,
          text: 'الٓمٓ',
          start_ms: 1_200,
          end_ms: 2_000,
          confidence: 0.7,
          repetition_type: 'waqf_ibtida',
        },
      ],
      sentences: [
        {
          index: 1,
          start_ayah: 1,
          end_ayah: 1,
          text: 'الٓمٓ',
          start_ms: 0,
          end_ms: 9_500,
          confidence: null,
          repetition_type: '',
        },
      ],
    });

    const timings = await result;
    expect(timings.levels).toEqual(['ayah', 'sentence', 'word']);
    expect(timings.words![0]).toEqual({
      ayahKey: '2:1',
      ayahNumber: 1,
      order: 2,
      position: 1,
      text: 'الٓمٓ',
      startMs: 1_200,
      endMs: 2_000,
      confidence: 0.7,
      repetitionType: 'waqf_ibtida',
    });
    expect(timings.sentences![0]).toEqual({
      index: 1,
      startAyah: 1,
      endAyah: 1,
      text: 'الٓمٓ',
      startMs: 0,
      endMs: 9_500,
      confidence: null,
      repetitionType: '',
    });
  });

  it('saveTrackTimings sends changed words and the full sentence list when given', async () => {
    const result = firstValueFrom(
      service.saveTrackTimings(12, 'abc', [], {
        words: [{ ayahKey: '2:1', order: 2, startMs: 1_250, endMs: 2_000 }],
        sentences: [{ startAyah: 1, endAyah: 1, startMs: 0, endMs: 9_500, text: 'الٓمٓ' }],
      })
    );
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({
      revision: 'abc',
      ayahs: [],
      words: [{ ayah_key: '2:1', order: 2, start_ms: 1_250, end_ms: 2_000 }],
      sentences: [{ start_ayah: 1, end_ayah: 1, start_ms: 0, end_ms: 9_500, text: 'الٓمٓ' }],
    });
    req.flush({ ...OUT, changed: ['2:1'] });
    await result;
  });

  it('saveTrackTimings PUTs revision and ms rows', async () => {
    const result = firstValueFrom(
      service.saveTrackTimings(12, 'abc', [{ ayahKey: '2:1', startMs: 100, endMs: 9_400 }])
    );
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      revision: 'abc',
      ayahs: [{ ayah_key: '2:1', start_ms: 100, end_ms: 9_400 }],
    });
    req.flush({ ...OUT, revision: 'def', changed: ['2:1'] });

    const saved = await result;
    expect(saved.revision).toBe('def');
    expect(saved.changed).toEqual(['2:1']);
  });

  it('saveTrackTimings maps 409 timings_conflict to TimingsConflictError', async () => {
    const result = firstValueFrom(service.saveTrackTimings(12, 'old', []));
    http
      .expectOne(URL)
      .flush(
        { error_name: 'timings_conflict', message: 'x', extra: { revision: 'new' } },
        { status: 409, statusText: 'Conflict' }
      );

    await expectAsync(result).toBeRejectedWith(jasmine.any(TimingsConflictError));
    await result.catch((error: TimingsConflictError) => expect(error.revision).toBe('new'));
  });

  it('saveTrackTimings maps per-ayah validation errors to TimingsInvalidError', async () => {
    const result = firstValueFrom(service.saveTrackTimings(12, 'abc', []));
    http.expectOne(URL).flush(
      {
        error_name: 'validation_error',
        message: 'Some ayah timings are not valid.',
        extra: [
          { ayah_key: '1:2', code: 'overlap' },
          { ayah_key: '1:5', code: 'end_after_track' },
        ],
      },
      { status: 400, statusText: 'Bad' }
    );

    await expectAsync(result).toBeRejectedWith(jasmine.any(TimingsInvalidError));
    await result.catch((error: TimingsInvalidError) =>
      expect(error.issues).toEqual([
        { ayahKey: '1:2', code: 'overlap' },
        { ayahKey: '1:5', code: 'end_after_track' },
      ])
    );
  });

  it('saveTrackTimings keeps the level and unit of word and sentence validation errors', async () => {
    const result = firstValueFrom(service.saveTrackTimings(12, 'abc', []));
    http.expectOne(URL).flush(
      {
        error_name: 'validation_error',
        message: 'x',
        extra: [
          { ayah_key: '2:1', code: 'word_overlap', level: 'word', order: 3 },
          { ayah_key: '2:1', code: 'sentence_overlap', level: 'sentence', index: 2 },
        ],
      },
      { status: 400, statusText: 'Bad' }
    );

    await result.catch((error: TimingsInvalidError) =>
      expect(error.issues).toEqual([
        { ayahKey: '2:1', code: 'word_overlap', level: 'word', order: 3 },
        { ayahKey: '2:1', code: 'sentence_overlap', level: 'sentence', index: 2 },
      ])
    );
  });

  it('saveTrackTimings leaves schema-level validation errors (no ayah list) untouched', async () => {
    const result = firstValueFrom(service.saveTrackTimings(12, 'abc', []));
    http
      .expectOne(URL)
      .flush(
        { error_name: 'validation_error', message: 'x', extra: [{ loc: ['body'], msg: 'bad' }] },
        { status: 400, statusText: 'Bad' }
      );

    await expectAsync(result).toBeRejectedWith(jasmine.objectContaining({ status: 400 }));
  });

  it('saveTrackTimings passes other errors through untouched', async () => {
    const result = firstValueFrom(service.saveTrackTimings(12, 'abc', []));
    http
      .expectOne(URL)
      .flush({ error_name: 'validation_error', message: 'x' }, { status: 400, statusText: 'Bad' });

    await expectAsync(result).toBeRejectedWith(jasmine.objectContaining({ status: 400 }));
  });

  it('setReview sends the revision the reviewer read', async () => {
    const result = firstValueFrom(service.setReview(12, ['2:1'], 'approved', 'rev-7'));
    const req = http.expectOne(`${URL}review/`);
    expect(req.request.body).toEqual({ ayah_keys: ['2:1'], status: 'approved', revision: 'rev-7' });
    req.flush(
      { error_name: 'timings_conflict', message: 'x', extra: { revision: 'rev-8' } },
      { status: 409, statusText: 'Conflict' }
    );

    await expectAsync(result).toBeRejectedWith(jasmine.any(TimingsConflictError));
  });

  it('setReview POSTs keys and status', async () => {
    const result = firstValueFrom(service.setReview(12, ['2:1'], 'flagged'));
    const req = http.expectOne(`${URL}review/`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ ayah_keys: ['2:1'], status: 'flagged' });
    req.flush({
      ayahs: [{ ayah_key: '2:1', review_status: 'flagged', reviewed_by: 'A', reviewed_at: 't' }],
      reviewed_count: 0,
      timed_count: 1,
    });

    expect(await result).toEqual({
      ayahs: [{ ayahKey: '2:1', reviewStatus: 'flagged', reviewedBy: 'A', reviewedAt: 't' }],
      reviewedCount: 0,
      timedCount: 1,
    });
  });

  it("listIssues GETs the track's open reports by ayah, showing its own errors", async () => {
    const result = firstValueFrom(service.listIssues(12));
    const req = http.expectOne(`${environment.ADMIN_API_BASE_URL}/recitation-tracks/12/issues/`);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush([
      {
        ayah_key: '2:3',
        ayah: 3,
        issues: [
          {
            id: 5,
            description: 'Starts late',
            status: 'pending',
            created_at: '2026-12-08T10:00:00Z',
            source_app: { name: 'Tilawah', slug: 'tilawah' },
          },
          {
            id: 6,
            description: 'Cut short',
            status: 'under_review',
            created_at: '2026-12-09T10:00:00Z',
            source_app: null,
          },
        ],
      },
    ]);

    expect(await result).toEqual(
      new Map([
        [
          '2:3',
          [
            {
              id: 5,
              description: 'Starts late',
              status: 'pending',
              createdAt: '2026-12-08T10:00:00Z',
              sourceApp: 'Tilawah',
            },
            {
              id: 6,
              description: 'Cut short',
              status: 'under_review',
              createdAt: '2026-12-09T10:00:00Z',
              sourceApp: null,
            },
          ],
        ],
      ])
    );
  });
});
