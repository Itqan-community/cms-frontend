import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { AssetsService } from './assets.service';

describe('AssetsService', () => {
  it('getAssets filters by publisher with the publisher_id param the backend reads', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);

    // Act
    TestBed.inject(AssetsService).getAssets([], '', [], 7).subscribe();

    // Assert
    const req = http.expectOne((r) => r.url === `${environment.API_BASE_URL}/assets/`);
    expect(req.request.params.get('publisher_id')).toBe('7');
    expect(req.request.params.has('publisher')).toBeFalse();
    http.verify();
  });

  it('getAssets sends the recitation filters as the params the backend reads', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);

    // Act
    TestBed.inject(AssetsService)
      .getAssets(['recitation'], '', [], null, 1, 12, {
        timingLevels: ['word', 'none'],
        riwayahIds: [3],
        qiraahIds: [1, 2],
        bitrateKbps: [192, 128],
      })
      .subscribe();

    // Assert
    const req = http.expectOne((r) => r.url === `${environment.API_BASE_URL}/assets/`);
    expect(req.request.params.getAll('timing_level')).toEqual(['word', 'none']);
    expect(req.request.params.getAll('riwayah_id')).toEqual(['3']);
    expect(req.request.params.getAll('qiraah_id')).toEqual(['1', '2']);
    expect(req.request.params.getAll('bitrate_kbps')).toEqual(['192', '128']);
    http.verify();
  });

  it('getAssets without recitation filters sends none of their params', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);

    // Act
    TestBed.inject(AssetsService).getAssets(['recitation'], '', []).subscribe();

    // Assert
    const req = http.expectOne((r) => r.url === `${environment.API_BASE_URL}/assets/`);
    for (const key of ['timing_level', 'riwayah_id', 'qiraah_id', 'bitrate_kbps']) {
      expect(req.request.params.has(key)).withContext(key).toBeFalse();
    }
    http.verify();
  });

  it('getRecitationPreview reads tracks without timing levels as having none', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    let levels: unknown;

    // Act: a backend from before timing levels
    TestBed.inject(AssetsService)
      .getRecitationPreview(9)
      .subscribe((preview) => (levels = preview.tracks[0].timing_levels));
    http
      .expectOne(`${environment.API_BASE_URL}/assets/9/recitation-preview/`)
      .flush({ tracks: [{ surah_number: 1, audio_url: 'https://example.com/001.mp3' }] });

    // Assert
    expect(levels).toEqual([]);
    http.verify();
  });
});
