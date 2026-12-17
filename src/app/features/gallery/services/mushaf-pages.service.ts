import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import type { QvpGeometry, QvpLitePage } from '@quran.ws/engine/lite';
import { Observable, combineLatest, defer, map, shareReplay } from 'rxjs';
import { callerShowsErrors } from '../../../core/interceptors/caller-shows-errors.context';

/**
 * Printed pages of the King Fahd Complex Madinah mushaf (Hafs, version 4, 1441 AH) as vectors,
 * from the quran.ws page data (`@quran.ws/engine`). Versioned, immutable files, so each is
 * fetched once per session, and only when shown: the gallery plays a few sample surahs, so a
 * reader loads the page on screen and the pages the recitation reaches, never the whole mushaf.
 * The artwork is the Complex's, reusable for anything but printing.
 */
export const MUSHAF_DATA_URL = 'https://cdn.quran.ws/qvp/v0.8.0';

/** The cross-page index: each page's first and last ayah, as `[page, "s:a", "s:a", words]`. */
interface MushafAtlas {
  pages: [number, string, string, number][];
}

/** A printed page and the ayahs it holds, as `surah * 1000 + ayah` (first and last). */
export interface MushafPageRange {
  page: number;
  first: number;
  last: number;
}

/**
 * A printed page and the band of it that holds ink, in page units. The opening pages (Al-Fatiha,
 * the start of Al-Baqarah) print their text in the middle of the page; the band leaves out the
 * empty paper above and below it.
 */
export interface MushafPage {
  page: QvpLitePage;
  top: number;
  bottom: number;
}

/** Room kept above and below a page's ink, in page units. */
const INK_MARGIN = 8;

export function inkBand(geometry: QvpGeometry): Pick<MushafPage, 'top' | 'bottom'> {
  const boxes = [...geometry.words.map((w) => w.box), ...geometry.decorations.map((d) => d.box)];
  let top = geometry.height;
  let bottom = 0;
  for (const box of boxes) {
    if (!box) continue;
    top = Math.min(top, box[1]);
    bottom = Math.max(bottom, box[3]);
  }
  if (bottom <= top) return { top: 0, bottom: geometry.height };
  return {
    top: Math.max(0, top - INK_MARGIN),
    bottom: Math.min(geometry.height, bottom + INK_MARGIN),
  };
}

export type MushafDecoder = Pick<
  typeof import('@quran.ws/engine/lite'),
  'decodeGeometry' | 'QvpLitePage'
>;

/** Loads the page decoder (about 15 KB) with the first page rather than with every asset page. */
export const MUSHAF_DECODER = new InjectionToken<() => Promise<MushafDecoder>>('MUSHAF_DECODER', {
  providedIn: 'root',
  factory: () => () => import('@quran.ws/engine/lite'),
});

export function ayahOrder(key: string): number {
  const [surah, ayah] = key.split(':').map(Number);
  return surah * 1000 + ayah;
}

@Injectable({ providedIn: 'root' })
export class MushafPagesService {
  private readonly http = inject(HttpClient);
  private readonly loadDecoder = inject(MUSHAF_DECODER);
  private readonly pages = new Map<number, Observable<MushafPage>>();
  private atlas$?: Observable<MushafAtlas>;
  private decoder$?: Observable<MushafDecoder>;

  /** The pages a surah is printed on, in order, with the ayahs each holds. */
  surahPages(surah: number): Observable<MushafPageRange[]> {
    this.atlas$ ??= this.http
      .get<MushafAtlas>(`${MUSHAF_DATA_URL}/atlas.json`, { context: callerShowsErrors() })
      .pipe(shareReplay(1));
    const first = surah * 1000 + 1;
    const last = surah * 1000 + 999;
    return this.atlas$.pipe(
      map((atlas) =>
        atlas.pages
          .map(([page, from, to]) => ({ page, first: ayahOrder(from), last: ayahOrder(to) }))
          .filter((range) => range.first <= last && range.last >= first)
      )
    );
  }

  page(number: number): Observable<MushafPage> {
    let page$ = this.pages.get(number);
    if (!page$) {
      // Deferred, so a page asked for again after a failed download loads the decoder anew.
      this.decoder$ ??= defer(() => this.loadDecoder()).pipe(shareReplay(1));
      const bytes$ = this.http.get(`${MUSHAF_DATA_URL}/${String(number).padStart(3, '0')}.qvp`, {
        responseType: 'arraybuffer',
        context: callerShowsErrors(),
      });
      page$ = combineLatest([this.decoder$, bytes$]).pipe(
        map(([decoder, bytes]) => {
          const geometry = decoder.decodeGeometry(bytes);
          return { page: new decoder.QvpLitePage(geometry), ...inkBand(geometry) };
        }),
        shareReplay(1)
      );
      this.pages.set(number, page$);
    }
    return page$;
  }
}
