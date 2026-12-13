import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { Retailer, RetailerRecord, RetailerStats, RetailersPage } from '../models/retailer.model';
import { RetailerChainResult } from '../models/retailer-chain-result.model';

@Injectable({ providedIn: 'root' })
export class RetailersService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/retailers`;

  // GET /v1/retailers filter keys must match the backend model's json attrs
  getRetailers(filter: Record<string, string | number> = {}): Observable<RetailersPage> {
    let params = new HttpParams();
    Object.entries(filter).forEach(([key, value]) => {
      params = params.set(key, String(value));
    });

    return this.http
      .get<ApiResponse<RetailerRecord[]>>(this.baseUrl, { params })
      .pipe(
        // minimum 300ms so the table skeleton is always visible even on fast responses
        delay(300),
        map(res => {
          const pager = (res.metadata ?? {}) as { total?: number; limit?: number; skip?: number };
          return {
            items: (res.data ?? []).map(toRetailer),
            total: pager.total ?? 0,
            limit: pager.limit ?? 0,
            skip: pager.skip ?? 0,
          };
        })
      );
  }

  // POST /v1/retailers the endpoint accepts an array for bulk adds/imports
  saveRetailers(rows: SaveRetailerRow[]): Observable<Retailer[]> {
    const records = rows.map(row => ({
      name: row.name,
      address: row.location,
      phone_number: row.phoneNumber,
      landmark: row.landmark,
      state: canonicalState(row.state),
      lga: row.lga,
      ...(row.source || row.chainRef || row.placeId
        ? { meta_data: { source: row.source, chain_ref: row.chainRef, place_id: row.placeId } }
        : {}),
      ...(row.latitude != null && row.longitude != null
        ? { location: { type: 'Point', coordinates: [row.longitude, row.latitude] } }
        : {}),
    }));
    return this.http
      .post<ApiResponse<RetailerRecord[]>>(this.baseUrl, records)
      .pipe(map(res => (res.data ?? []).map(toRetailer)));
  }

  // GET /v1/retailers/stats total/active/inactive counts
  getRetailerStats(): Observable<RetailerStats> {
    return this.http
      .get<ApiResponse<RetailerStats>>(`${this.baseUrl}/stats`)
      .pipe(map(res => res.data ?? { total: 0, active: 0, inactive: 0 }));
  }

  getRetailer(id: string): Observable<Retailer> {
    return this.http
      .get<ApiResponse<RetailerRecord>>(`${this.baseUrl}/${id}`)
      .pipe(map(res => toRetailer(res.data ?? {} as RetailerRecord)));
  }

  updateRetailer(id: string, changes: Partial<Retailer>): Observable<Retailer> {
    return this.http
      .put<ApiResponse<RetailerRecord>>(`${this.baseUrl}/${id}`, toRecord(changes))
      .pipe(map(res => toRetailer(res.data ?? {} as RetailerRecord)));
  }

  // PATCH /v1/retailers/{id}/status status is 'ACTIVE' or 'DEACTIVATED'
  updateRetailerStatus(id: string, status: 'ACTIVE' | 'DEACTIVATED'): Observable<Retailer> {
    return this.http
      .patch<ApiResponse<RetailerRecord>>(`${this.baseUrl}/${id}/status`, { status })
      .pipe(map(res => toRetailer(res.data ?? {} as RetailerRecord)));
  }

  deleteRetailer(id: string): Observable<void> {
    return this.http
      .delete<ApiResponse<null>>(`${this.baseUrl}/${id}`)
      .pipe(map(() => void 0));
  }

  // NIBO-curated chain stores — searched client-side against the bundled JSON.
  // Swap for a backend endpoint when the list outgrows a static asset.
  searchRetailerChains(term: string, state: string): Observable<RetailerChainResult[]> {
    const tokens = term.toLowerCase().split(/\s+/).filter(Boolean);
    // geo service says "FCT - Abuja", chain data says "FCT" — normalize both
    const normState = (s: string) => s.toLowerCase().replace('fct - abuja', 'fct');
    const stateLc = state === 'All States' ? '' : normState(state);

    return this.chainStores$.pipe(
      map(stores => stores.filter(s => {
        if (stateLc && normState(s.state) !== stateLc) return false;
        if (!tokens.length) return true;
        const haystack = `${s.chain} ${s.name} ${s.address} ${s.lga} ${s.lcda}`.toLowerCase();
        return tokens.every(t => haystack.includes(t));
      }))
    );
  }

  private chainStores$ = this.http
    .get<RetailerChainResult[]>('data/nibo-retailer-chains.json')
    .pipe(
      map(stores => stores.map(s => ({ ...s, id: s.ref }))),
      shareReplay(1)
    );
}

// a row to persist — provenance (source/chain_ref/place_id) and optional
// coordinates flow through to meta_data / location on the backend document
export interface SaveRetailerRow {
  name: string;
  location: string;
  phoneNumber: string;
  landmark?: string;
  state?: string;
  lga?: string;
  source?: 'chain' | 'places' | 'manual' | 'csv';
  chainRef?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
}

// chain data says "FCT", Google Places says "Federal Capital Territory",
// NigeriaGeoService canonical name is "FCT - Abuja" — keep analytics grouping aligned
const STATE_CANONICAL: Record<string, string> = {
  'fct': 'FCT - Abuja',
  'federal capital territory': 'FCT - Abuja',
  'abuja': 'FCT - Abuja',
};

function canonicalState(state?: string): string | undefined {
  if (!state) return state;
  return STATE_CANONICAL[state.toLowerCase()] ?? state;
}

// backend document → frontend view model
function toRetailer(record: RetailerRecord): Retailer {
  return {
    id: record._id,
    name: record.name ?? '',
    location: record.address ?? '',
    phoneNumber: record.phone_number ?? '',
    landmark: record.landmark,
    state: record.state,
    lga: record.lga,
    status: record.status ?? 'ACTIVE',
  };
}

// frontend view model → backend payload (json attrs)
function toRecord(retailer: Partial<Retailer>): Partial<RetailerRecord> {
  return {
    name: retailer.name,
    address: retailer.location,
    phone_number: retailer.phoneNumber,
  };
}
