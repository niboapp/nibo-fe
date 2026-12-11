/// <reference types="google.maps" />
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export const EVENT = {
  STOREFRONT_VISIT: 'storefront_visit',
  PRODUCT_SEARCH: 'product_search',
  PRODUCT_VIEW: 'product_view',
  RETAILER_CLICK: 'retailer_click',
  BUY_CTA_CLICK: 'buy_cta_click',
} as const;

export type EventType = (typeof EVENT)[keyof typeof EVENT];

export interface EventMeta {
  productId?: string;
  retailerId?: string;
  query?: string;
  state?: string;
  lga?: string;
}

interface Attribution {
  referrer: string;
  src: string;
  utm_source: string;
  utm_medium: string;
}

const SESSION_KEY = 'nibo_sid';
const GEO_TIMEOUT_MS = 4000;

@Injectable({ providedIn: 'root' })
export class TelemetryService {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);

  private attribution: Attribution | null = null;
  private geoPromise: Promise<{ state?: string; lga?: string } | null> | null = null;
  private cachedGeo: { state?: string; lga?: string } | null = null;

  /**
   * Fire-and-forget event POST. Channel/source classification happens
   * server-side — we forward the raw referrer and any tracking params.
   */
  track(username: string, type: EventType, meta: EventMeta = {}): void {
    if (!isPlatformBrowser(this.platformId) || !username) return;

    const attribution = this.getAttribution();
    const geo = this.cachedGeo ?? {};

    this.http
      .post(`${environment.apiUrl}/v1/telemetry/storefront/${username}/events`, {
        type,
        session_id: this.getSessionId(),
        referrer: attribution.referrer || undefined,
        src: attribution.src || undefined,
        utm_source: attribution.utm_source || undefined,
        utm_medium: attribution.utm_medium || undefined,
        product_id: meta.productId || undefined,
        retailer_id: meta.retailerId || undefined,
        query: meta.query || undefined,
        state: meta.state ?? geo.state,
        lga: meta.lga ?? geo.lga,
      })
      .subscribe({ error: () => {} });
  }

  /**
   * Track the storefront landing visit — races browser geolocation so the
   * event still fires promptly (and geo-less) when permission is denied.
   */
  async trackVisit(username: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const geo = await this.resolveGeo();
    this.track(username, EVENT.STOREFRONT_VISIT, { state: geo?.state, lga: geo?.lga });
  }

  private getSessionId(): string {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  }

  // Capture once — query params may not survive Angular's internal navigation
  private getAttribution(): Attribution {
    if (this.attribution) return this.attribution;

    const params = new URLSearchParams(window.location.search);
    this.attribution = {
      referrer: document.referrer || '',
      src: params.get('src') || '',
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
    };
    return this.attribution;
  }

  /**
   * Browser geolocation → reverse-geocoded state/LGA via the already-loaded
   * Google Maps lib. Resolves null when permission is denied or Maps is absent.
   */
  private resolveGeo(): Promise<{ state?: string; lga?: string } | null> {
    if (this.geoPromise) return this.geoPromise;

    this.geoPromise = new Promise(resolve => {
      const done = (geo: { state?: string; lga?: string } | null) => {
        this.cachedGeo = geo;
        resolve(geo);
      };
      const timer = setTimeout(() => done(null), GEO_TIMEOUT_MS + 4000);

      const finish = (geo: { state?: string; lga?: string } | null) => {
        clearTimeout(timer);
        done(geo);
      };

      if (!navigator.geolocation || typeof google === 'undefined' || !google.maps) {
        finish(null);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        pos => {
          const geocoder = new google.maps.Geocoder();
          geocoder.geocode(
            { location: { lat: pos.coords.latitude, lng: pos.coords.longitude } },
            (results, status) => {
              if (status !== 'OK' || !results?.length) {
                finish(null);
                return;
              }
              const component = (type: string): string | undefined =>
                results[0].address_components.find(c => c.types.includes(type))?.long_name;
              finish({
                state: component('administrative_area_level_1'),
                lga: component('administrative_area_level_2') ?? component('locality'),
              });
            }
          );
        },
        () => finish(null),
        { timeout: GEO_TIMEOUT_MS, maximumAge: 300000 }
      );
    });

    return this.geoPromise;
  }
}
