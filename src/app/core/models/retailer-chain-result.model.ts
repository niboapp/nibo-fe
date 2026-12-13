// A store from the NIBO-curated retailer chain list (public/data/nibo-retailer-chains.json)
export interface RetailerChainResult {
  id: string;      // alias of ref — used as the checkbox key in add-retailer
  ref: string;     // MASTER REF ID e.g. "NB-JEN-001-1"
  chain: string;   // parent chain e.g. "Jendol Superstores"
  name: string;    // store display name
  address: string;
  lcda: string;
  lga: string;
  state: string;
  phone: string;
}
