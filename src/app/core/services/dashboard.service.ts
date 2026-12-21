import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  StatMetric, VisitPoint, StateVisit, DemandGapRow,
  ProductPerformanceCard, TrafficSourceSlice, TrafficPerformanceRow, LgaVisit, RetailerDiscoveryRow,
  CountryVisit
} from '../models/dashboard.model';
import { ProductsService, DashWindow } from './products.service';
import { NigeriaGeoService } from './nigeria-geo.service';

export type { DashWindow };

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/telemetry`;

  constructor(private productsService: ProductsService, private nigeriaGeo: NigeriaGeoService) {}

  // ?from=&to= (YYYY-MM-DD) when a custom range is picked, otherwise ?days=
  private withWindow(w?: DashWindow): HttpParams {
    let params = new HttpParams();
    if (w?.from && w?.to) {
      params = params.set('from', w.from).set('to', w.to);
    } else if (w?.days) {
      params = params.set('days', w.days);
    }
    return params;
  }

  getStats(w?: DashWindow): Observable<StatMetric[]> {
    return this.http
      .get<ApiResponse<StatMetric[]>>(`${this.baseUrl}/stats`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getVisitTrend(w?: DashWindow): Observable<VisitPoint[]> {
    return this.http
      .get<ApiResponse<VisitPoint[]>>(`${this.baseUrl}/visit-trend`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getStateVisits(w?: DashWindow): Observable<StateVisit[]> {
    return this.http
      .get<ApiResponse<StateVisit[]>>(`${this.baseUrl}/state-visits`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  // ISO alpha-2 country codes + visit counts — powers the world-level view
  // of the demand map
  getCountryVisits(w?: DashWindow): Observable<CountryVisit[]> {
    return this.http
      .get<ApiResponse<CountryVisit[]>>(`${this.baseUrl}/country-visits`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getDemandGap(w?: DashWindow): Observable<DemandGapRow[]> {
    return this.http
      .get<ApiResponse<DemandGapRow[]>>(`${this.baseUrl}/demand-gap`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getProductPerformance(w?: DashWindow): Observable<ProductPerformanceCard[]> {
    return this.productsService.getProductPerformance(w);
  }

  getTrafficSources(w?: DashWindow): Observable<TrafficSourceSlice[]> {
    return this.http
      .get<ApiResponse<TrafficSourceSlice[]>>(`${this.baseUrl}/traffic-sources`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getTrafficPerformance(w?: DashWindow): Observable<TrafficPerformanceRow[]> {
    return this.http
      .get<ApiResponse<TrafficPerformanceRow[]>>(`${this.baseUrl}/traffic-performance`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getRetailerDiscovery(w?: DashWindow): Observable<RetailerDiscoveryRow[]> {
    return this.http
      .get<ApiResponse<RetailerDiscoveryRow[]>>(`${this.baseUrl}/retailer-discovery`, { params: this.withWindow(w) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  // Real visit counts merged onto the full LGA list so the drilldown still
  // renders every LGA (with 0s) rather than only ones that have events
  getLgaVisits(state: string, w?: DashWindow): Observable<LgaVisit[]> {
    return this.http
      .get<ApiResponse<LgaVisit[]>>(`${this.baseUrl}/lga-visits`, {
        params: this.withWindow(w).set('state', state),
      })
      .pipe(
        map(res => new Map((res.data ?? []).map(v => [v.lga, v.visits]))),
        switchMap(counts =>
          this.nigeriaGeo.getLgaNames(state).pipe(
            map(names =>
              names
                .map(lga => ({ lga, visits: counts.get(lga) ?? 0 }))
                .sort((a, b) => b.visits - a.visits)
            )
          )
        ),
        delay(300)
      );
  }
}
