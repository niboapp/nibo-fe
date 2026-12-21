import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { Product, ProductCategory, ProductRecord, ProductsPage } from '../models/product.model';
import { ProductPerformanceCard } from '../models/dashboard.model';

export interface ProductStats {
  totalProducts: number;
  totalQuantity: number;
  grossValue: number;
}

// reporting window shared by the telemetry endpoints — either a trailing
// ?days= count or an explicit ?from=&to= YYYY-MM-DD range
export interface DashWindow {
  days?: number;
  from?: string;
  to?: string;
}

@Injectable({ providedIn: 'root' })
export class ProductsService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/products`;

  // GET /v1/products — filter keys must match the backend model's json attrs
  getProducts(filter: Record<string, string | number> = {}): Observable<ProductsPage> {
    let params = new HttpParams();
    Object.entries(filter).forEach(([key, value]) => {
      params = params.set(key, String(value));
    });

    return this.http
      .get<ApiResponse<ProductRecord[]>>(this.baseUrl, { params })
      .pipe(
        // minimum 300ms so the table skeleton is always visible even on fast responses
        delay(300),
        map(res => {
          const pager = (res.metadata ?? {}) as { total?: number; limit?: number; skip?: number };
          return {
            items: (res.data ?? []).map(toProduct),
            total: pager.total ?? 0,
            limit: pager.limit ?? 0,
            skip: pager.skip ?? 0,
          };
        })
      );
  }

  // GET /v1/products/stats — aggregate counts/value for the stat cards
  getProductStats(): Observable<ProductStats> {
    return this.http
      .get<ApiResponse<{ total_products?: number; total_quantity?: number; gross_value?: number }>>(
        `${this.baseUrl}/stats`
      )
      .pipe(
        map(res => ({
          totalProducts: res.data?.total_products ?? 0,
          totalQuantity: res.data?.total_quantity ?? 0,
          grossValue: res.data?.gross_value ?? 0,
        }))
      );
  }

  // GET /v1/product-categories/ — the route is registered at "/", the
  // trailing slash is required for mux to match
  getCategories(): Observable<ProductCategory[]> {
    return this.http
      .get<ApiResponse<ProductCategory[]>>(`${environment.apiUrl}/v1/product-categories/`)
      .pipe(map(res => res.data ?? []));
  }

  getProduct(id: string): Observable<Product> {
    return this.http
      .get<ApiResponse<ProductRecord>>(`${this.baseUrl}/${id}`)
      .pipe(map(res => toProduct(res.data ?? {} as ProductRecord)));
  }

  addProduct(product: Partial<Product>): Observable<Product> {
    return this.http
      .post<ApiResponse<ProductRecord>>(this.baseUrl, toRecord(product))
      .pipe(map(res => toProduct(res.data ?? {} as ProductRecord)));
  }

  updateProduct(id: string, product: Partial<Product>): Observable<Product> {
    return this.http
      .put<ApiResponse<ProductRecord>>(`${this.baseUrl}/${id}`, toRecord(product))
      .pipe(map(res => toProduct(res.data ?? {} as ProductRecord)));
  }

  deleteProduct(id: string): Observable<void> {
    return this.http
      .delete<ApiResponse<null>>(`${this.baseUrl}/${id}`)
      .pipe(map(() => void 0));
  }

  // GET /v1/telemetry/product-performance — visits/views/growth per SKU over
  // the window; days=7 gives the weekly WoW growth shown by default
  getProductPerformance(w?: DashWindow): Observable<ProductPerformanceCard[]> {
    let params = new HttpParams();
    if (w?.from && w?.to) {
      params = params.set('from', w.from).set('to', w.to);
    } else {
      params = params.set('days', String(w?.days ?? 7));
    }
    return this.http
      .get<ApiResponse<ProductPerformanceCard[]>>(`${environment.apiUrl}/v1/telemetry/product-performance`, { params })
      .pipe(map(res => res.data ?? []), delay(300));
  }
}

// backend document → frontend view model
function toProduct(record: ProductRecord): Product {
  return {
    id: record._id,
    name: record.name ?? '',
    imageUrl: record.image_url ?? '',
    description: record.description ?? '',
    retailPrice: record.retail_price ?? 0,
    quantity: record.quantity ?? 0,
    batchNumber: record.batch_number ?? '',
    barcode: record.barcode,
    category: record.category,
    // product_category is canonical; fall back to legacy category for old docs
    productCategory: record.product_category || record.category,
    productCategoryId: record.product_category_id,
    manufacturingDate: record.manufacturing_date,
    expiringDate: record.expiring_date,
    dateAdded: record.created_at,
  };
}

// frontend view model → backend payload (json attrs)
function toRecord(product: Partial<Product>): Partial<ProductRecord> {
  return {
    name: product.name,
    description: product.description,
    image_url: product.imageUrl,
    retail_price: product.retailPrice,
    quantity: product.quantity,
    barcode: product.barcode,
    batch_number: product.batchNumber,
    category: product.category,
    product_category: product.productCategory ?? product.category,
    product_category_id: product.productCategoryId,
    manufacturing_date: product.manufacturingDate,
    expiring_date: product.expiringDate,
  };
}
