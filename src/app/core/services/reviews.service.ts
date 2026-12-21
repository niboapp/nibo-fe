import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { ProductReviews, ReviewRecord, ReviewsPage } from '../models/review.model';

@Injectable({ providedIn: 'root' })
export class ReviewsService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/reviews`;

  // public storefront endpoints — org resolved from the username server-side
  getProductReviews(username: string, productId: string): Observable<ProductReviews> {
    return this.http
      .get<ApiResponse<ProductReviews>>(`${this.baseUrl}/storefront/${username}/products/${productId}`)
      .pipe(map(res => res.data ?? { reviews: [], total: 0, average_rating: 0 }));
  }

  submitReview(username: string, productId: string, payload: { author: string; email: string; rating: number; comment: string }): Observable<ReviewRecord> {
    return this.http
      .post<ApiResponse<ReviewRecord>>(`${this.baseUrl}/storefront/${username}/products/${productId}`, payload)
      .pipe(map(res => {
        if (!res.success || !res.data) {
          throw new Error(res.message || 'Unable to submit review');
        }
        return res.data;
      }));
  }

  // GET /v1/reviews — the business's full review inbox (admin)
  getOrgReviews(filter: Record<string, string | number> = {}): Observable<ReviewsPage> {
    let params = new HttpParams();
    Object.entries(filter).forEach(([key, value]) => {
      params = params.set(key, String(value));
    });

    return this.http
      .get<ApiResponse<ReviewRecord[]>>(this.baseUrl, { params })
      .pipe(
        // minimum 300ms so the table skeleton is always visible even on fast responses
        delay(300),
        map(res => {
          const pager = (res.metadata ?? {}) as { total?: number; limit?: number; skip?: number };
          return {
            items: res.data ?? [],
            total: pager.total ?? 0,
            limit: pager.limit ?? 0,
            skip: pager.skip ?? 0,
          };
        })
      );
  }
}
