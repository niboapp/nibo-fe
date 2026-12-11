/// <reference types="google.maps" />
import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Product } from '../../../core/models/product.model';
import { BuyingOptions, Organization } from '../../../core/models/auth.model';
import { StorefrontHeaderComponent } from '../../../shared/components/storefront-header/storefront-header.component';
import { TelemetryService, EVENT } from '../../../core/services/telemetry.service';

interface TravelModeOption {
  mode: google.maps.TravelMode;
  icon: string;
  label: string;
}

interface RouteSummary {
  eta: string;
  distance: string;
  via: string;
  traffic?: string;
}

interface StockLocation {
  storeName: string;
  area: string;
  address: string;
  openUntil: string;
  pickupNote: string;
  position: { lat: number; lng: number };
}

interface BuyingOptionLink {
  label: string;
  hint: string;
  url: string;
  icon: string;
  iconType: 'pi' | 'material';
  iconClass: string;
}

interface VerifiedReview {
  author: string;
  rating: number;
  batch: string;
  quote: string;
  badge: string;
}

// Mock product shown when the page is opened directly (no navigation state)
const MOCK_PRODUCT: Product = {
  id: 'mock-deffy-biscuits',
  name: 'Deffy Vanilla & Chocolate Artisanal Biscuits',
  imageUrl: '',
  description: 'Vanilla & chocolate artisanal biscuits, manufacturer sealed.',
  retailPrice: 4000,
  quantity: 24,
  batchNumber: 'DF-2024',
  category: '450g Family Pack',
};

const MOCK_LOCATION: StockLocation = {
  storeName: 'deft-planet Concept Store',
  area: 'Lekki Phase 1',
  address: 'Floor G-04, Admiralty Way, Lekki Phase 1, Lagos',
  openUntil: '8:00 PM',
  pickupNote: 'Ready for same-day pickup within 30 minutes of reservation.',
  position: { lat: 6.4358, lng: 3.452 },
};

const MOCK_BUYING_OPTIONS: BuyingOptions = {
  whatsapp_number: '+234 801 234 5678',
  company_website: 'https://deftplanet.ng',
  ecommerce_stores: [
    { platform: 'Shopify', url: 'https://deftplanet.myshopify.com' },
    { platform: 'Bumpa', url: 'https://deftplanet.bumpa.shop' },
  ],
};

const MOCK_REVIEWS: VerifiedReview[] = [
  {
    author: 'Babajide O.',
    rating: 5,
    batch: 'DF-2024',
    quote:
      'Picked up two family packs from the Lekki Phase 1 concept store. Crisp texture, rich vanilla-chocolate balance, and the NAFDAC seal was intact.',
    badge: 'Verified FMCG Purchase',
  },
  {
    author: 'Amina K.',
    rating: 5,
    batch: 'DF-2024',
    quote:
      'Reserved online and walked into Floor G-04 twenty minutes later. Packaging is pristine and the biscuits taste freshly baked.',
    badge: 'Verified FMCG Purchase',
  },
  {
    author: 'Tolulope O.',
    rating: 4,
    batch: 'DF-2024',
    quote:
      'Love that NIBO lets me verify the exact batch serial before heading to the store. Zero guesswork and super smooth pickup.',
    badge: 'Verified FMCG Purchase',
  },
];

// Muted light styling to match the product-view design
const MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#f0efec' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a8a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5f5f5' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d7e3ea' }] },
];

@Component({
  selector: 'app-storefront-product-view',
  standalone: true,
  imports: [CommonModule, RouterModule, StorefrontHeaderComponent],
  templateUrl: './product-view.component.html',
  styleUrls: ['./product-view.component.css'],
})
export class StorefrontProductViewComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private ngZone = inject(NgZone);
  private platformId = inject(PLATFORM_ID);
  private telemetry = inject(TelemetryService);

  @ViewChild('mapEl') mapEl?: ElementRef<HTMLElement>;

  username = signal<string>('');
  productId = signal<string>('');
  product = signal<Product>(MOCK_PRODUCT);

  location = signal<StockLocation>(MOCK_LOCATION);
  reviews = signal<VerifiedReview[]>(MOCK_REVIEWS);
  buyingOptions = signal<BuyingOptions>(MOCK_BUYING_OPTIONS);

  buyingOptionLinks = computed<BuyingOptionLink[]>(() => {
    const options = this.buyingOptions();
    const links: BuyingOptionLink[] = [];

    if (options.whatsapp_number) {
      let digits = options.whatsapp_number.replace(/\D/g, '');
      if (digits.startsWith('0')) digits = '234' + digits.slice(1);
      links.push({
        label: 'Chat on WhatsApp',
        hint: options.whatsapp_number,
        url: `https://wa.me/${digits}`,
        icon: 'pi-whatsapp',
        iconType: 'pi',
        iconClass: 'text-success',
      });
    }

    if (options.company_website) {
      const url = withProtocol(options.company_website);
      links.push({
        label: 'Visit Our Website',
        hint: hostOf(url),
        url,
        icon: 'language',
        iconType: 'material',
        iconClass: 'text-ink-2',
      });
    }

    for (const store of options.ecommerce_stores ?? []) {
      if (!store.url) continue;
      const url = withProtocol(store.url);
      links.push({
        label: store.platform || 'Online Store',
        hint: hostOf(url),
        url,
        icon: 'storefront',
        iconType: 'material',
        iconClass: 'text-brand',
      });
    }

    return links;
  });

  travelMode = signal<google.maps.TravelMode | ''>('');
  routeSummary = signal<RouteSummary | null>(null);
  originResolved = signal<boolean | null>(null);

  travelModeOptions: TravelModeOption[] = [
    { mode: google.maps.TravelMode.DRIVING, icon: 'directions_car', label: 'Drive' },
    { mode: google.maps.TravelMode.WALKING, icon: 'directions_walk', label: 'Walk' },
    { mode: google.maps.TravelMode.TRANSIT, icon: 'directions_transit', label: 'Transit' },
  ];

  activeModeIcon = computed<string>(
    () => this.travelModeOptions.find(o => o.mode === this.travelMode())?.icon ?? 'directions_car'
  );

  mapsUrl = computed<string>(
    () =>
      'https://www.google.com/maps/dir/?api=1&destination=' +
      encodeURIComponent(this.location().address)
  );

  private map?: google.maps.Map;
  private origin?: google.maps.LatLngLiteral;
  private routeLine?: google.maps.Polyline;
  private originMarker?: google.maps.Marker;

  ngOnInit(): void {
    this.username.set(this.route.snapshot.paramMap.get('username') || '');
    this.productId.set(this.route.snapshot.paramMap.get('productId') || '');

    const state = history.state as { product?: Product; organization?: Organization };
    if (state.product?.id) {
      this.product.set(state.product);
    }
    if (state.organization?.buying_options) {
      this.buyingOptions.set(state.organization.buying_options);
    }

    if (this.username()) {
      this.telemetry.track(this.username(), EVENT.PRODUCT_VIEW, { productId: this.productId() });
    }
  }

  trackBuyClick(): void {
    this.telemetry.track(this.username(), EVENT.BUY_CTA_CLICK, { productId: this.productId() });
  }

  trackRetailerClick(): void {
    this.telemetry.track(this.username(), EVENT.RETAILER_CLICK, { productId: this.productId() });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (typeof google === 'undefined' || !google.maps) {
      console.error('Google Maps JavaScript API is not loaded.');
      return;
    }
    this.initMap();
  }

  private initMap(): void {
    const destination = this.location().position;

    this.map = new google.maps.Map(this.mapEl!.nativeElement, {
      center: destination,
      zoom: 14,
      styles: MAP_STYLES,
      disableDefaultUI: true,
      clickableIcons: false,
    });

    new google.maps.Marker({
      map: this.map,
      position: destination,
      title: this.location().storeName,
      icon: {
        path: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z',
        fillColor: '#f606ba',
        fillOpacity: 1,
        strokeWeight: 0,
        scale: 1.8,
        anchor: new google.maps.Point(12, 22),
        labelOrigin: new google.maps.Point(12, -10),
      },
      label: { text: this.location().storeName, className: 'map-store-label' },
      zIndex: 2,
    });

    this.resolveOrigin();
  }

  private resolveOrigin(): void {
    if (!navigator.geolocation) {
      this.originResolved.set(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      pos => {
        this.ngZone.run(() => {
          this.origin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          this.originResolved.set(true);
          this.placeOriginMarker();
          this.setTravelMode(google.maps.TravelMode.DRIVING);
        });
      },
      () => {
        this.ngZone.run(() => this.originResolved.set(false));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  private placeOriginMarker(): void {
    if (!this.map || !this.origin) return;

    this.originMarker?.setMap(null);
    this.originMarker = new google.maps.Marker({
      map: this.map,
      position: this.origin,
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 7,
        fillColor: '#1a1a1a',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 3,
        labelOrigin: new google.maps.Point(0, -1.5),
      },
      label: { text: 'Your Location', className: 'map-origin-label' },
      zIndex: 1,
    });
  }

  setTravelMode(mode: google.maps.TravelMode): void {
    this.travelMode.set(mode);
    if (!this.origin || !this.map) return;

    const request: google.maps.DirectionsRequest = {
      origin: this.origin,
      destination: this.location().position,
      travelMode: mode,
      ...(mode === google.maps.TravelMode.DRIVING && {
        drivingOptions: { departureTime: new Date() },
      }),
    };

    new google.maps.DirectionsService().route(request, (result, status) => {
      if (status !== google.maps.DirectionsStatus.OK || !result?.routes.length) {
        this.ngZone.run(() => this.routeSummary.set(null));
        return;
      }
      this.ngZone.run(() => this.renderRoute(result));
    });
  }

  private renderRoute(result: google.maps.DirectionsResult): void {
    const leg = result.routes[0].legs[0];
    const duration = leg.duration_in_traffic ?? leg.duration;

    this.routeSummary.set({
      eta: duration?.text ?? '',
      distance: leg.distance?.text ?? '',
      via: result.routes[0].summary ? `Via ${result.routes[0].summary}` : '',
      traffic: leg.duration_in_traffic ? 'In current traffic' : undefined,
    });

    this.routeLine?.setMap(null);
    this.routeLine = new google.maps.Polyline({
      map: this.map,
      path: result.routes[0].overview_path,
      strokeOpacity: 0,
      icons: [
        {
          icon: {
            path: 'M 0,-1.4 0,1.4',
            strokeColor: '#f606ba',
            strokeOpacity: 1,
            strokeWeight: 5,
            scale: 3,
          },
          offset: '0',
          repeat: '18px',
        },
      ],
      zIndex: 0,
    });

    const bounds = new google.maps.LatLngBounds();
    bounds.extend(leg.start_location);
    bounds.extend(leg.end_location);
    this.map!.fitBounds(bounds, { top: 70, bottom: 120, left: 40, right: 40 });
  }

  formatPrice(val?: number): string {
    if (val == null) return '₦0';
    return '₦' + val.toLocaleString();
  }

  stars(rating: number): number[] {
    return Array.from({ length: rating }, (_, i) => i);
  }
}

function withProtocol(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
