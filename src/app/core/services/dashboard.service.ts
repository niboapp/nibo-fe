import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  StatMetric, VisitPoint, StateVisit, DemandGapRow,
  ProductPerformanceCard, TrafficSourceSlice, TrafficPerformanceRow, LgaVisit, RetailerDiscoveryRow
} from '../models/dashboard.model';
import { ProductsService } from './products.service';
import { NigeriaGeoService } from './nigeria-geo.service';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/telemetry`;

  constructor(private productsService: ProductsService, private nigeriaGeo: NigeriaGeoService) {}

  private withDays(days?: number): HttpParams {
    return days ? new HttpParams().set('days', days) : new HttpParams();
  }

  getStats(days?: number): Observable<StatMetric[]> {
    return this.http
      .get<ApiResponse<StatMetric[]>>(`${this.baseUrl}/stats`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getVisitTrend(days?: number): Observable<VisitPoint[]> {
    return this.http
      .get<ApiResponse<VisitPoint[]>>(`${this.baseUrl}/visit-trend`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getStateVisits(days?: number): Observable<StateVisit[]> {
    return this.http
      .get<ApiResponse<StateVisit[]>>(`${this.baseUrl}/state-visits`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getDemandGap(days?: number): Observable<DemandGapRow[]> {
    return this.http
      .get<ApiResponse<DemandGapRow[]>>(`${this.baseUrl}/demand-gap`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  // TODO(backend): product-performance endpoint not built yet — still a stub
  getProductPerformance(): Observable<ProductPerformanceCard[]> {
    return this.productsService.getProductPerformance();
  }

  getTrafficSources(days?: number): Observable<TrafficSourceSlice[]> {
    return this.http
      .get<ApiResponse<TrafficSourceSlice[]>>(`${this.baseUrl}/traffic-sources`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getTrafficPerformance(days?: number): Observable<TrafficPerformanceRow[]> {
    return this.http
      .get<ApiResponse<TrafficPerformanceRow[]>>(`${this.baseUrl}/traffic-performance`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  getRetailerDiscovery(days?: number): Observable<RetailerDiscoveryRow[]> {
    return this.http
      .get<ApiResponse<RetailerDiscoveryRow[]>>(`${this.baseUrl}/retailer-discovery`, { params: this.withDays(days) })
      .pipe(map(res => res.data ?? []), delay(300));
  }

  // Real visit counts merged onto the full LGA list so the drilldown still
  // renders every LGA (with 0s) rather than only ones that have events
  getLgaVisits(state: string, days?: number): Observable<LgaVisit[]> {
    return this.http
      .get<ApiResponse<LgaVisit[]>>(`${this.baseUrl}/lga-visits`, {
        params: this.withDays(days).set('state', state),
      })
      .pipe(
        map(res => new Map((res.data ?? []).map(v => [v.lga, v.visits]))),
        switchMap(counts =>
          this.nigeriaGeo.getLgaNames(state).pipe(
            map(names => names.map(lga => ({ lga, visits: counts.get(lga) ?? 0 })))
          )
        ),
        delay(300)
      );
  }
}
