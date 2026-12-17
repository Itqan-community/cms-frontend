import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { QvpGeometry } from '@quran.ws/engine/lite';
import { MUSHAF_DATA_URL, MushafPagesService, inkBand } from './mushaf-pages.service';

describe('MushafPagesService', () => {
  let service: MushafPagesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MushafPagesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the pages a surah is printed on from the atlas, fetched once', () => {
    // Arrange
    const results: number[][] = [];

    // Act
    service.surahPages(2).subscribe((r) => results.push(r.map((p) => p.page)));
    service.surahPages(1).subscribe((r) => results.push(r.map((p) => p.page)));
    httpMock.expectOne(`${MUSHAF_DATA_URL}/atlas.json`).flush({
      pages: [
        [1, '1:1', '1:7', 29],
        [2, '2:1', '2:5', 36],
        [3, '2:6', '2:16', 140],
        [50, '3:1', '3:9', 120],
      ],
    });

    // Assert
    expect(results).toEqual([[2, 3], [1]]);
  });

  it('asks for a page once, however often it is shown', () => {
    // Arrange / Act
    service.page(7).subscribe({ error: () => undefined });
    service.page(7).subscribe({ error: () => undefined });

    // Assert
    const request = httpMock.expectOne(`${MUSHAF_DATA_URL}/007.qvp`);
    expect(request.request.responseType).toBe('arraybuffer');
    request.flush(new ArrayBuffer(0));
  });
});

describe('inkBand', () => {
  const geometry = (boxes: ([number, number, number, number] | null)[]) =>
    ({
      width: 345,
      height: 550,
      number: 1,
      words: [],
      decorations: boxes.map((box) => ({ box })),
    }) as unknown as QvpGeometry;

  it('keeps the band of the page that holds ink, with a margin, leaving out empty paper', () => {
    // Arrange: the surah banner and the text of an opening page, mid-page
    const page = geometry([[60, 137, 280, 160], null, [70, 170, 275, 412]]);

    // Act
    const band = inkBand(page);

    // Assert
    expect(band).toEqual({ top: 129, bottom: 420 });
  });

  it('keeps the whole page when it is full, or holds no ink', () => {
    // Arrange / Act / Assert
    expect(inkBand(geometry([[5, 2, 330, 548]]))).toEqual({ top: 0, bottom: 550 });
    expect(inkBand(geometry([]))).toEqual({ top: 0, bottom: 550 });
  });
});
