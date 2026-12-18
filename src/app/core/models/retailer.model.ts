export interface Retailer {
  id: string;
  name: string;
  location: string;
  phoneNumber: string;
  landmark?: string;
  state?: string;
  lga?: string;
  status?: string;
}

export interface RetailerStats {
  total: number;
  active: number;
  inactive: number;
}

// RetailerRecord mirrors the backend retailer document (snake_case JSON attrs).
export interface RetailerRecord {
  _id: string;
  organization_id?: string;
  name: string;
  address?: string;
  landmark?: string;
  phone_number?: string;
  image_url?: string;
  state?: string;
  lga?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
}

export interface RetailersPage {
  items: Retailer[];
  total: number;
  limit: number;
  skip: number;
}
// StorefrontRetailer is the public product-view shape — only fields a map
// needs; `location.coordinates` is GeoJSON order [lng, lat]
export interface StorefrontRetailer {
  _id: string;
  name?: string;
  address?: string;
  phone_number?: string;
  state?: string;
  lga?: string;
  location?: { type: 'Point'; coordinates: [number, number] };
}
