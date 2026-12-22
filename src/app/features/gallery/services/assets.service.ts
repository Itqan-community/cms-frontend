import { Categories, GALLERY_TEXT_TAGS } from '../../../core/enums/categories.enum';
import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import {
  ApiAssets,
  AssetDetails,
  AssetFileStructure,
  FontPreview,
  RecitationPreview,
  RecitationPreviewTimings,
} from '../models/assets.model';
import type { TimingLevel } from '../../../shared/components/timing-level-badge/timing-level-badge.component';
import { callerShowsErrors } from '../../../core/interceptors/caller-shows-errors.context';
import { map } from 'rxjs';
import {
  RecitationFilterOptions,
  RecitationFilters,
} from '../../../shared/components/recitation-filters/recitation-filters.model';

@Injectable({
  providedIn: 'root',
})
export class AssetsService {
  private readonly http = inject(HttpClient);
  private readonly BASE_URL = environment.API_BASE_URL;

  /**
   * Get assets
   * @returns {Observable<ApiAssets>}
   * @description Get assets list, filtered by categories, search query, licenses and publisher
   * @example
   * this.assetsService.getAssets(categories, searchQuery, licenses, publisherId).subscribe((assets) => {
   *   console.log(assets.results);
   * });
   */
  getAssets(
    categories: string[],
    searchQuery: string,
    licenses: string[],
    publisherId?: number | null,
    page = 1,
    page_size = 12,
    recitation?: RecitationFilters
  ) {
    let params = new HttpParams().set('page', String(page)).set('page_size', String(page_size));

    // Tafsir and translation are tags of the text category: send them as tags, plus the
    // text category once, so the backend lists them next to the other categories picked.
    const tags = (categories ?? []).filter((c) =>
      (GALLERY_TEXT_TAGS as readonly string[]).includes(c)
    );
    const others = (categories ?? []).filter((c) => !tags.includes(c));
    for (const c of tags.length ? [...others, Categories.TEXT] : others) {
      params = params.append('category', c);
    }
    for (const tag of tags) {
      params = params.append('tag', tag);
    }

    (licenses ?? []).forEach((l) => {
      params = params.append('license_code', l);
    });

    if (searchQuery && searchQuery.trim() !== '') {
      params = params.set('search', searchQuery.trim());
    }

    if (publisherId) {
      params = params.set('publisher_id', String(publisherId));
    }

    if (recitation) {
      for (const level of recitation.timingLevels) params = params.append('timing_level', level);
      for (const id of recitation.riwayahIds) params = params.append('riwayah_id', String(id));
      for (const id of recitation.qiraahIds) params = params.append('qiraah_id', String(id));
      if (recitation.minBitrateKbps !== null) {
        params = params.set('min_bitrate_kbps', String(recitation.minBitrateKbps));
      }
    }

    return this.http.get<ApiAssets>(`${this.BASE_URL}/assets/`, { params });
  }

  /** Riwayahs and qiraahs the gallery's recitations use, with counts. The caller shows errors. */
  getRecitationFilterOptions() {
    return this.http.get<RecitationFilterOptions>(`${this.BASE_URL}/recitation-filters/`, {
      context: callerShowsErrors(),
    });
  }

  /**
   * Get asset details
   * @param id {string}
   * @returns {Observable<AssetDetails>}
   * @description Get asset details by id
   * @example
   * this.assetsService.getAssetDetails(id).subscribe((asset) => {
   *   console.log(asset);
   * });
   */
  getAssetDetails(id: string) {
    return this.http.get<AssetDetails>(`${this.BASE_URL}/assets/${id}/`);
  }

  /** A translation's / tafsir's download layout and sample rows for one language
   *  (the source when ``language`` is null). */
  getFileStructure(id: number | string, language: string | null) {
    const params = language ? new HttpParams().set('language', language) : undefined;
    return this.http.get<AssetFileStructure>(`${this.BASE_URL}/assets/${id}/file-structure/`, {
      params,
    });
  }

  getRecitationPreview(id: number | string) {
    // A backend from before timing levels omits them: its tracks just play, without following.
    return this.http
      .get<RecitationPreview>(`${this.BASE_URL}/assets/${id}/recitation-preview/`)
      .pipe(
        map((preview) => ({
          ...preview,
          tracks: preview.tracks.map((track) => ({
            ...track,
            timing_levels: track.timing_levels ?? [],
          })),
        }))
      );
  }

  /**
   * One preview surah's timings at one level, to highlight what is recited. `track` (the preview
   * track's `track_id`) asks for the recording being played, even if the default changed since.
   * The caller shows errors inline.
   */
  getRecitationPreviewTimings(
    id: number | string,
    surah: number,
    level: TimingLevel,
    track?: number
  ) {
    let params = new HttpParams().set('level', level);
    if (track !== undefined) params = params.set('track', track);
    return this.http.get<RecitationPreviewTimings>(
      `${this.BASE_URL}/assets/${id}/recitation-preview/surahs/${surah}/timings/`,
      { params, context: callerShowsErrors() }
    );
  }

  getFontPreview(id: number | string, language: string | null) {
    const params = language ? new HttpParams().set('language', language) : undefined;
    return this.http.get<FontPreview>(`${this.BASE_URL}/assets/${id}/font-preview/`, { params });
  }
}
