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
  // origin distinguishes storefront-browsed product views from direct
  // product-link landings — set by the product page, not by callers elsewhere
  origin?: 'storefront' | 'direct';
}

interface Attribution {
  referrer: string;
  src: string;
  utm_source: string;
  utm_medium: string;
}

const SESSION_KEY = 'nibo_sid';
const ENTRY_KEY = 'nibo_entry';
const ATTR_KEY = 'nibo_attr';
const GEO_TIMEOUT_MS = 4000;

@Injectable({ providedIn: 'root' })
export class TelemetryService {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);

  // Snapshot at construction — a tagged share param (?src=social) must be
  // captured before geo prompts or route changes strip it from the URL, and
  // kept for the whole tab session so a reload doesn't lose the channel.
  private attribution: Attribution | null = isPlatformBrowser(this.platformId)
    ? this.captureAttribution()
    : null;
  private geoPromise: Promise<{ state?: string; lga?: string } | null> | null = null;
  private cachedGeo: { state?: string; lga?: string } | null = null;
  private sessionId = '';
  private entryClaimed = false;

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
        origin: meta.origin || undefined,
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

    this.markEntry();
    const geo = await this.resolveGeo().catch(() => null);
    this.track(username, EVENT.STOREFRONT_VISIT, { state: geo?.state, lga: geo?.lga });
  }

  /**
   * Claims the session's entry page — returns true exactly once per session
   * (the first page load). Product pages use it to tag product_view events:
   * entry page = landed on the product link directly ("direct"); any later
   * product page = browsed there from the storefront ("storefront").
   */
  markEntry(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    if (this.entryClaimed) return false;
    this.entryClaimed = true;
    try {
      if (sessionStorage.getItem(ENTRY_KEY)) return false;
      sessionStorage.setItem(ENTRY_KEY, '1');
    } catch {
      // Restricted WebViews can still track this document's entry in memory.
    }
    return true;
  }

  private getSessionId(): string {
    if (this.sessionId) return this.sessionId;
    try {
      this.sessionId = sessionStorage.getItem(SESSION_KEY) || '';
    } catch { /* Storage is optional for public telemetry. */ }
    if (!this.sessionId) {
      this.sessionId = globalThis.crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      try {
        sessionStorage.setItem(SESSION_KEY, this.sessionId);
      } catch { /* Keep the ID in memory for subsequent events. */ }
    }
    return this.sessionId;
  }

  private getAttribution(): Attribution {
    return this.attribution ?? this.captureAttribution();
  }

  // Session-scoped like session_id: stored attribution covers reloads and
  // internal navigation, but an explicit fresh signal — a tracking param or
  // an external referrer — means a new arrival and always wins.
  private captureAttribution(): Attribution {
    const params = new URLSearchParams(window.location.search);
    let src = params.get('src') || '';
    const utmSource = params.get('utm_source') || '';
    const utmMedium = params.get('utm_medium') || '';
    let referrer = document.referrer || '';
    // An internal reload sends our own URL as the referrer — that isn't a
    // referral, it's direct traffic re-entering.
    try {
      if (referrer) {
        const from = new URL(referrer);
        if (from.origin === window.location.origin) referrer = '';
        if (!src && !utmSource && !utmMedium && from.protocol === 'android-app:' &&
            ['com.instagram.android', 'com.facebook.katana', 'com.facebook.orca'].includes(from.hostname)) {
          src = 'social';
        }
      }
    } catch {
      referrer = '';
    }

    if (!src && !utmSource && !utmMedium && !referrer) {
      try {
        const stored = sessionStorage.getItem(ATTR_KEY);
        if (stored) return (this.attribution = JSON.parse(stored));
      } catch {
        // fall through to a fresh capture
      }
      // A branded WebView is a fallback signal, not proof that a generic
      // embedded browser came from social. Never send or persist the raw UA.
      if (/\b(?:Instagram|FBAN|FBAV)\b/i.test(navigator.userAgent)) src = 'social';
    }

    const attribution: Attribution = {
      referrer,
      src,
      utm_source: utmSource,
      utm_medium: utmMedium,
    };
    try {
      sessionStorage.setItem(ATTR_KEY, JSON.stringify(attribution));
    } catch {
      // storage unavailable — in-memory attribution still works
    }
    this.attribution = attribution;
    return attribution;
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
