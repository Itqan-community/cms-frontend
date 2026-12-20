import { HttpEventType } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RecitationsService } from './recitations.service';
import { CALLER_SHOWS_ERRORS } from '../../../../core/interceptors/caller-shows-errors.context';

describe('RecitationsService', () => {
  let service: RecitationsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [RecitationsService],
    });
    service = TestBed.inject(RecitationsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should expose qiraah and riwayah options from API list', (done) => {
    service.qiraahOptions().subscribe((q) => {
      expect(q).toEqual([{ id: 1, name: 'حفص' }]);

      service.riwayahOptions().subscribe((r) => {
        expect(r).toEqual([{ id: 11, name: 'عن عاصم' }]);
        done();
      });

      const req2 = httpMock.expectOne((req) => req.url.includes('/portal/filters/riwayahs/'));
      req2.flush({
        count: 1,
        results: [{ id: 11, name: 'عن عاصم' }],
      });
    });

    const req1 = httpMock.expectOne((req) => req.url.includes('/portal/filters/qiraahs/'));
    req1.flush({
      count: 1,
      results: [{ id: 1, name: 'حفص' }],
    });
  });

  it('getList should request recitations list from API', (done) => {
    service
      .getList({
        page: 1,
        page_size: 10,
        search: 'تلاوة',
      })
      .subscribe((res) => {
        expect(res.count).toBe(1);
        expect(Array.isArray(res.results)).toBe(true);
        done();
      });

    const req = httpMock.expectOne((r) => r.url.includes('/portal/recitations/'));
    expect(req.request.method).toBe('GET');
    req.flush({ count: 1, results: [] });
  });

  it('getDetail should request detail from API by slug', (done) => {
    service.getDetail('recitation-1').subscribe((d) => {
      expect(d.id).toBe(1);
      done();
    });

    const req = httpMock.expectOne((r) => r.url.includes('/portal/recitations/recitation-1/'));
    expect(req.request.method).toBe('GET');
    req.flush({ id: 1 });
  });

  it('getDetail should leave errors to the caller only when asked', () => {
    service.getDetail('recitation-1').subscribe();
    service.getDetail('recitation-1', true).subscribe();

    const [plain, quiet] = httpMock.match((r) =>
      r.url.includes('/portal/recitations/recitation-1/')
    );
    expect(plain.request.context.get(CALLER_SHOWS_ERRORS)).toBeFalse();
    expect(quiet.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    plain.flush({ id: 1 });
    quiet.flush({ id: 1 });
  });

  it('delete should request API delete by slug', (done) => {
    service.delete('recitation-1').subscribe(() => done());
    const req = httpMock.expectOne((r) => r.url.includes('/portal/recitations/recitation-1/'));
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('recitationTracksList should GET recitation-scoped tracks with page params', (done) => {
    service
      .recitationTracksList({
        recitation_slug: 'my-recitation',
        asset_id: 42,
        page: 2,
        page_size: 10,
      })
      .subscribe((res) => {
        expect(res.count).toBe(1);
        expect(res.results.length).toBe(1);
        expect(res.results[0].id).toBe(7);
        expect(res.results[0].asset_id).toBe(42);
        expect(res.results[0].surah_number).toBe(1);
        expect(res.results[0].filename).toBe('001.mp3');
        expect(res.results[0].audio_url).toBe('https://example.com/a.mp3');
        expect(res.results[0].waveform_peaks_url).toBe('https://example.com/a.peaks.bin');
        expect(res.results[0].waveform_peaks_per_second).toBe(100);
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/recitation-tracks/') && r.method === 'GET'
    );
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('page_size')).toBe('10');
    expect(req.request.params.get('quality')).toBeNull();
    req.flush({
      count: 1,
      results: [
        {
          id: 7,
          surah_number: 1,
          audio_url: 'https://example.com/a.mp3',
          duration_ms: 120000,
          size_bytes: 500000,
          filename: '001.mp3',
          waveform_peaks_url: 'https://example.com/a.peaks.bin',
          waveform_peaks_per_second: 100,
        },
      ],
    });
  });

  it('recitationTracksList should pass quality query when provided', (done) => {
    service
      .recitationTracksList({
        recitation_slug: 'my-recitation',
        asset_id: 42,
        page: 1,
        page_size: 10,
        quality: 'with-echo',
      })
      .subscribe((res) => {
        expect(res.count).toBe(0);
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/recitation-tracks/') && r.method === 'GET'
    );
    expect(req.request.params.get('quality')).toBe('with-echo');
    req.flush({ count: 0, results: [] });
  });

  it('should list recitation qualities', (done) => {
    service.recitationQualitiesList('my-recitation').subscribe((qualities) => {
      expect(qualities.length).toBe(1);
      expect(qualities[0].slug).toBe('default');
      expect(qualities[0].is_default).toBeTrue();
      done();
    });

    const req = httpMock.expectOne(
      (r) => r.url.includes('/portal/recitations/my-recitation/qualities/') && r.method === 'GET'
    );
    req.flush([
      {
        id: 1,
        name: 'Default',
        name_ar: 'افتراضي',
        name_en: 'Default',
        slug: 'default',
        is_default: true,
        tracks_count: 2,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);
  });

  it('should create a recitation quality', (done) => {
    service
      .recitationQualityCreate('my-recitation', { name_ar: 'صدى', name_en: 'Echo' })
      .subscribe((quality) => {
        expect(quality.slug).toBe('echo');
        expect(quality.is_default).toBeFalse();
        done();
      });

    const req = httpMock.expectOne(
      (r) => r.url.includes('/portal/recitations/my-recitation/qualities/') && r.method === 'POST'
    );
    expect(req.request.body).toEqual({ name_ar: 'صدى', name_en: 'Echo' });
    req.flush({
      id: 2,
      name: 'صدى',
      name_ar: 'صدى',
      name_en: 'Echo',
      slug: 'echo',
      is_default: false,
      tracks_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  it('should patch a recitation quality by slug', (done) => {
    service
      .recitationQualityPatch('my-recitation', 'echo', { name_en: 'With echo' })
      .subscribe((quality) => {
        expect(quality.name_en).toBe('With echo');
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/qualities/echo/') && r.method === 'PATCH'
    );
    expect(req.request.body).toEqual({ name_en: 'With echo' });
    req.flush({
      id: 2,
      name: 'With echo',
      name_ar: 'صدى',
      name_en: 'With echo',
      slug: 'echo',
      is_default: false,
      tracks_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  it('should ask the quality to generate lower qualities, showing its own errors', (done) => {
    service
      .recitationQualityGenerateLower('my-recitation', 'default', {
        bitrates_kbps: [64],
        dry_run: true,
      })
      .subscribe((res) => {
        expect(res.queued).toBe(3);
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.endsWith(
          '/portal/recitations/my-recitation/qualities/default/generate-lower-qualities/'
        ) && r.method === 'POST'
    );
    expect(req.request.body).toEqual({ bitrates_kbps: [64], dry_run: true });
    expect(req.request.context.get(CALLER_SHOWS_ERRORS)).toBeTrue();
    req.flush({
      queued: 3,
      skipped_in_progress: 0,
      skipped_existing: 0,
      skipped_upscale: 0,
      dry_run: true,
    });
  });

  it('should patch quality visibility', (done) => {
    service
      .recitationQualityPatch('my-recitation', 'echo', { is_visible: false })
      .subscribe((quality) => {
        expect(quality.is_visible).toBeFalse();
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/qualities/echo/') && r.method === 'PATCH'
    );
    expect(req.request.body).toEqual({ is_visible: false });
    req.flush({
      id: 2,
      name: 'Echo',
      name_ar: 'صدى',
      name_en: 'Echo',
      slug: 'echo',
      is_default: false,
      is_visible: false,
      tracks_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  it('should patch quality as default', (done) => {
    service
      .recitationQualityPatch('my-recitation', 'echo', { is_default: true })
      .subscribe((quality) => {
        expect(quality.is_default).toBeTrue();
        done();
      });

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/qualities/echo/') && r.method === 'PATCH'
    );
    expect(req.request.body).toEqual({ is_default: true });
    req.flush({
      id: 2,
      name: 'Echo',
      name_ar: 'صدى',
      name_en: 'Echo',
      slug: 'echo',
      is_default: true,
      is_visible: true,
      tracks_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  it('should delete a recitation quality by slug', (done) => {
    service.recitationQualityDelete('my-recitation', 'echo').subscribe(() => done());

    const req = httpMock.expectOne(
      (r) =>
        r.url.includes('/portal/recitations/my-recitation/qualities/echo/') && r.method === 'DELETE'
    );
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('recitationTimingUpload should append quality_id when provided', (done) => {
    const file = new File(['{}'], '001.json', { type: 'application/json' });
    service.recitationTimingUpload(42, [file], 9).subscribe((res) => {
      expect(res.quality_id).toBe(9);
      done();
    });

    const req = httpMock.expectOne((r) => r.url.includes('/portal/timing/upload/'));
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('asset_id')).toBe('42');
    expect(body.get('quality_id')).toBe('9');
    req.flush({
      asset_id: 42,
      quality_id: 9,
      created_total: 1,
      updated_total: 0,
      skipped_total: 0,
      missing_tracks: [],
      file_errors: [],
      synced_file_url: null,
      synced_filename: '',
    });
  });
  it('recitationTimingUpload should report upload progress as a 0..1 fraction', (done) => {
    const file = new File(['{}'], '001.json', { type: 'application/json' });
    const progress: number[] = [];
    service
      .recitationTimingUpload(42, [file], null, (fraction) => progress.push(fraction))
      .subscribe((res) => {
        expect(progress).toEqual([0.25, 1]);
        expect(res.asset_id).toBe(42);
        done();
      });

    const req = httpMock.expectOne((r) => r.url.includes('/portal/timing/upload/'));
    expect(req.request.reportProgress).toBeTrue();
    req.event({ type: HttpEventType.UploadProgress, loaded: 25, total: 100 });
    req.event({ type: HttpEventType.UploadProgress, loaded: 50 });
    req.event({ type: HttpEventType.UploadProgress, loaded: 100, total: 100 });
    req.flush({
      asset_id: 42,
      quality_id: null,
      created_total: 1,
      updated_total: 0,
      skipped_total: 0,
      missing_tracks: [],
      file_errors: [],
      synced_file_url: null,
      synced_filename: '',
    });
  });

  it('recitationTimingDelete should DELETE with asset_id and quality_id', (done) => {
    service.recitationTimingDelete(42, 9).subscribe((res) => {
      expect(res.deleted_total).toBe(114);
      done();
    });

    const req = httpMock.expectOne((r) => r.url.includes('/portal/timing/'));
    expect(req.request.method).toBe('DELETE');
    expect(req.request.params.get('asset_id')).toBe('42');
    expect(req.request.params.get('quality_id')).toBe('9');
    req.flush({
      asset_id: 42,
      quality_id: 9,
      deleted_total: 114,
      synced_file_url: null,
      synced_filename: '',
    });
  });
});
