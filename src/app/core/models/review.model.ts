// backend document (reviews collection)
export interface ReviewRecord {
  _id: string;
  organization_id?: string;
  product_id?: string;
  product_name?: string;
  author?: string;
  // admin-only — the public storefront endpoint projects email out
  email?: string;
  rating?: number;
  comment?: string;
  created_at?: string;
}

// storefront list payload — reviews plus the aggregate header
export interface ProductReviews {
  reviews: ReviewRecord[];
  total: number;
  average_rating: number;
}

export interface ReviewsPage {
  items: ReviewRecord[];
  total: number;
  limit: number;
  skip: number;
}
