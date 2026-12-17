import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { QvpGeometry, QvpLitePage } from '@quran.ws/engine/lite';
import {
  MUSHAF_DATA_URL,
  MUSHAF_DECODER,
  type MushafDecoder,
  type MushafPage,
  MushafPagesService,
  inkBand,
} from './mushaf-pages.service';

/** A decoder that reads any bytes as a page holding one word box, from y 100 to 200. */
const FAKE_DECODER = {
  decodeGeometry: (bytes: ArrayBuffer) =>
    ({
      width: 345,
      height: 550,
      number: bytes.byteLength,
      words: [{ box: [10, 108, 300, 192] }],
      decorations: [],
    }) as unknown as QvpGeometry,
  QvpLitePage: class {
    constructor(readonly geometry: QvpGeometry) {}
  } as unknown as MushafDecoder['QvpLitePage'],
} as unknown as MushafDecoder;

describe('MushafPagesService', () => {
  let service: MushafPagesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MUSHAF_DECODER, useValue: () => Promise.resolve(FAKE_DECODER) },
      ],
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

  it('decodes a page once, however often and whenever it is shown', fakeAsync(() => {
    // Arrange
    const seen: MushafPage[] = [];
    const show = () => service.page(7).subscribe((page) => seen.push(page));

    // Act: shown twice while loading, then again once loaded
    show();
    show();
    flushMicrotasks();
    const request = httpMock.expectOne(`${MUSHAF_DATA_URL}/007.qvp`);
    request.flush(new ArrayBuffer(3));
    show();

    // Assert: one request, the same decoded page each time, cut to its ink
    expect(request.request.responseType).toBe('arraybuffer');
    expect(seen.length).toBe(3);
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
    expect((seen[0].page as unknown as { geometry: QvpGeometry }).geometry.number).toBe(3);
    expect(seen[0].page).toEqual(jasmine.any(FAKE_DECODER.QvpLitePage) as unknown as QvpLitePage);
    expect([seen[0].top, seen[0].bottom]).toEqual([100, 200]);
  }));

  it('loads the decoder again when its download failed', fakeAsync(() => {
    // Arrange: the first download of the decoder fails
    const loads = jasmine
      .createSpy('loadDecoder')
      .and.returnValues(Promise.reject(new Error('offline')), Promise.resolve(FAKE_DECODER));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MUSHAF_DECODER, useValue: loads },
      ],
    });
    const pagesService = TestBed.inject(MushafPagesService);
    const http = TestBed.inject(HttpTestingController);
    const seen: MushafPage[] = [];
    pagesService.page(7).subscribe({ error: () => undefined });
    http.expectOne(`${MUSHAF_DATA_URL}/007.qvp`).flush(new ArrayBuffer(3));
    flushMicrotasks();

    // Act
    pagesService.page(7).subscribe((page) => seen.push(page));
    flushMicrotasks();
    http.expectOne(`${MUSHAF_DATA_URL}/007.qvp`).flush(new ArrayBuffer(3));

    // Assert
    expect(loads).toHaveBeenCalledTimes(2);
    expect(seen.length).toBe(1);
    http.verify();
  }));

  it('asks again for a page whose load failed', fakeAsync(() => {
    // Arrange
    const seen: MushafPage[] = [];
    service.page(7).subscribe({ error: () => undefined });
    flushMicrotasks();
    httpMock
      .expectOne(`${MUSHAF_DATA_URL}/007.qvp`)
      .flush(null, { status: 503, statusText: 'Unavailable' });

    // Act
    service.page(7).subscribe((page) => seen.push(page));
    flushMicrotasks();
    httpMock.expectOne(`${MUSHAF_DATA_URL}/007.qvp`).flush(new ArrayBuffer(3));

    // Assert
    expect(seen.length).toBe(1);
  }));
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
