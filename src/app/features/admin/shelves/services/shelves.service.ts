import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { callerShowsErrors } from '../../../../core/interceptors/caller-shows-errors.context';
import { environment } from '../../../../../environments/environment';
import {
  ShelfAssetOut,
  ShelfCreateIn,
  ShelfDetailOut,
  ShelfOut,
  ShelfUpdateIn,
} from '../models/shelves.models';

/** /portal/shelves/: the selected publisher's shelves. Every caller shows its own errors. */
@Injectable({ providedIn: 'root' })
export class ShelvesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.ADMIN_API_BASE_URL}/shelves`;

  list(): Observable<ShelfOut[]> {
    return this.http.get<ShelfOut[]>(`${this.baseUrl}/`, { context: callerShowsErrors() });
  }

  get(id: number): Observable<ShelfDetailOut> {
    return this.http.get<ShelfDetailOut>(`${this.baseUrl}/${id}/`, {
      context: callerShowsErrors(),
    });
  }

  create(body: ShelfCreateIn): Observable<ShelfOut> {
    return this.http.post<ShelfOut>(`${this.baseUrl}/`, body, { context: callerShowsErrors() });
  }

  update(id: number, body: ShelfUpdateIn): Observable<ShelfOut> {
    return this.http.patch<ShelfOut>(`${this.baseUrl}/${id}/`, body, {
      context: callerShowsErrors(),
    });
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/`, { context: callerShowsErrors() });
  }

  availableAssets(id: number): Observable<ShelfAssetOut[]> {
    return this.http.get<ShelfAssetOut[]>(`${this.baseUrl}/${id}/available-assets/`, {
      context: callerShowsErrors(),
    });
  }

  addAsset(id: number, assetId: number): Observable<ShelfAssetOut> {
    return this.http.put<ShelfAssetOut>(`${this.baseUrl}/${id}/assets/${assetId}/`, null, {
      context: callerShowsErrors(),
    });
  }

  removeAsset(id: number, assetId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/assets/${assetId}/`, {
      context: callerShowsErrors(),
    });
  }
}
