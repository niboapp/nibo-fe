export interface StatMetric {
  key: string;
  label: string;
  value: string;
  changePercent: number;
  colorClass: 'blue' | 'purple' | 'green' | 'orange' | 'teal';
}

export interface VisitPoint {
  date: string;
  visits: number;
  searches: number;
  retailerClicks: number;
}

export interface StateVisit {
  state: string;
  visits: number;
}

export interface DemandGapRow {
  state: string;
  visits: number;
  retailers: number;
  demandPerRetailer: number;
}

export interface ProductPerformanceCard {
  id: string;
  name: string;
  imageUrl?: string;
  totalVisits: number;
  growthPercent: number;
  productViews: number;
}

export interface TrafficSourceSlice {
  label: string;
  percent: number;
  color: string;
}

export interface LgaVisit {
  lga: string;
  visits: number;
}

// Country is an ISO 3166-1 alpha-2 code — display names resolved client-side
export interface CountryVisit {
  country: string;
  visits: number;
}

export interface TrafficPerformanceRow {
  source: string;
  productViews: number;
  visits: number;
  searches: number;
  clicks: number;
  clickRate: number;
}

export interface RetailerDiscoveryRow {
  retailer: string;
  location: string;
  clicks: number;
  shareOfDemandPercent: number;
}