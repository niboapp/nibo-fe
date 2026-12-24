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
import { FormsModule } from '@angular/forms';
import { Product } from '../../../core/models/product.model';
import { BuyingOptions, Organization } from '../../../core/models/auth.model';
import { StorefrontRetailer } from '../../../core/models/retailer.model';
import { ReviewRecord } from '../../../core/models/review.model';
import { StorefrontHeaderComponent } from '../../../shared/components/storefront-header/storefront-header.component';
import { StorefrontService } from '../../../core/services/storefront.service';
import { ReviewsService } from '../../../core/services/reviews.service';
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

interface BuyingOptionLink {
  label: string;
  hint: string;
  url: string;
  icon: string;
  iconType: 'pi' | 'material';
  iconClass: string;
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

const PIN_PATH = 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z';

@Component({
  selector: 'app-storefront-product-view',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, StorefrontHeaderComponent],
  templateUrl: './product-view.component.html',
  styleUrls: ['./product-view.component.css'],
})
export class StorefrontProductViewComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private ngZone = inject(NgZone);
  private platformId = inject(PLATFORM_ID);
  private telemetry = inject(TelemetryService);
  private storefrontService = inject(StorefrontService);
  private reviewsService = inject(ReviewsService);

  @ViewChild('mapEl') mapEl?: ElementRef<HTMLElement>;

  username = signal<string>('');
  productId = signal<string>('');
  product = signal<Product>(MOCK_PRODUCT);

  retailers = signal<StorefrontRetailer[]>([]);
  retailersExpanded = signal<boolean>(true);
  linkCopied = signal<boolean>(false);
  selectedIndex = signal<number>(0);
  selectedRetailer = computed<StorefrontRetailer | null>(
    () => this.retailers()[this.selectedIndex()] ?? null
  );

  reviews = signal<ReviewRecord[]>([]);
  reviewStats = signal<{ total: number; average: number }>({ total: 0, average: 0 });
  reviewsLoading = signal<boolean>(true);
  showReviewForm = signal<boolean>(false);
  reviewSubmitting = signal<boolean>(false);
  reviewError = signal<string>('');
  reviewForm = { author: '', email: '', rating: 0, comment: '' };

  buyingOptions = signal<BuyingOptions>({});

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
  routeFailed = signal<boolean>(false);
  geocodingStores = signal<boolean>(false);
  originResolved = signal<boolean | null>(null);

  travelModeOptions: TravelModeOption[] = [
    { mode: 'DRIVING' as google.maps.TravelMode, icon: 'directions_car', label: 'Drive' },
    { mode: 'WALKING' as google.maps.TravelMode, icon: 'directions_walk', label: 'Walk' },
    { mode: 'TRANSIT' as google.maps.TravelMode, icon: 'directions_transit', label: 'Transit' },
  ];

  activeModeIcon = computed<string>(
    () => this.travelModeOptions.find(o => o.mode === this.travelMode())?.icon ?? 'directions_car'
  );

  mapsUrl = computed<string>(() => {
    const retailer = this.selectedRetailer();
    const coords = retailer?.location?.coordinates;
    const destination = coords ? `${coords[1]},${coords[0]}` : (retailer?.address ?? '');
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination);
  });

  retailerArea = computed<string>(() => {
    const r = this.selectedRetailer();
    if (!r) return '';
    return [r.lga, r.state].filter(Boolean).join(', ');
  });

  private map?: google.maps.Map;
  private origin?: google.maps.LatLngLiteral;
  private routeLine?: google.maps.Polyline;
  private originMarker?: google.maps.Marker;
  private storeMarkers: google.maps.Marker[] = [];

  ngOnInit(): void {
    this.username.set(this.route.snapshot.paramMap.get('username') || '');
    this.productId.set(this.route.snapshot.paramMap.get('productId') || '');

    const state = (isPlatformBrowser(this.platformId) ? history.state ?? {} : {}) as { product?: Product; organization?: Organization };
    if (state.product?.id) {
      this.product.set(state.product);
    } else if (this.username() && this.productId()) {
      // cold open via shared link — resolve the product from the public list
      this.storefrontService.getStorefrontProducts(this.username()).subscribe(products => {
        const match = products.find(p => p.id === this.productId());
        if (match) this.product.set(match);
      });
    }

    if (state.organization?.buying_options) {
      this.buyingOptions.set(state.organization.buying_options);
    } else if (this.username()) {
      this.storefrontService.getStorefrontOrganization(this.username()).subscribe(org => {
        if (org?.buying_options) this.buyingOptions.set(org.buying_options);
      });
    }

    if (this.username()) {
      this.telemetry.track(this.username(), EVENT.PRODUCT_VIEW, {
        productId: this.productId(),
        origin: this.telemetry.markEntry() ? 'direct' : 'storefront',
      });
      this.loadReviews();
    }
  }

  trackBuyClick(): void {
    this.telemetry.track(this.username(), EVENT.BUY_CTA_CLICK, { productId: this.productId() });
  }

  async sharePage(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    // Tag the shared URL — social in-app browsers strip document.referrer, so
    // an untagged click would look like direct traffic.
    const url = `${window.location.origin}${window.location.pathname}?src=social`;
    try {
      if (navigator.share) {
        await navigator.share({ title: this.product().name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      this.linkCopied.set(true);
      setTimeout(() => this.linkCopied.set(false), 2000);
    } catch {
      // user dismissed the share sheet — nothing to do
    }
  }

  trackRetailerClick(): void {
    this.telemetry.track(this.username(), EVENT.RETAILER_CLICK, {
      productId: this.productId(),
      retailerId: this.selectedRetailer()?._id,
    });
  }

  // ------------------------------------------------------------------
  // Reviews
  // ------------------------------------------------------------------

  loadReviews(): void {
    if (!this.productId()) {
      this.reviewsLoading.set(false);
      return;
    }
    this.reviewsService.getProductReviews(this.username(), this.productId()).subscribe({
      next: res => {
        this.reviews.set(res.reviews);
        this.reviewStats.set({ total: res.total, average: res.average_rating });
        this.reviewsLoading.set(false);
      },
      error: () => this.reviewsLoading.set(false),
    });
  }

  setRating(n: number): void {
    this.reviewForm.rating = n;
  }

  submitReview(): void {
    this.reviewError.set('');
    if (!this.reviewForm.comment.trim() || this.reviewForm.rating < 1) {
      this.reviewError.set('Pick a star rating and write a short comment.');
      return;
    }
    if (!this.reviewForm.author.trim() || !this.reviewForm.email.trim()) {
      this.reviewError.set('Tell us your name and email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.reviewForm.email.trim())) {
      this.reviewError.set('Enter a valid email address.');
      return;
    }
    this.reviewSubmitting.set(true);
    this.reviewsService
      .submitReview(this.username(), this.productId(), {
        author: this.reviewForm.author.trim(),
        email: this.reviewForm.email.trim(),
        rating: this.reviewForm.rating,
        comment: this.reviewForm.comment.trim(),
      })
      .subscribe({
        next: review => {
          this.reviews.update(list => [review, ...list]);
          this.reviewStats.update(s => ({
            total: s.total + 1,
            average: (s.average * s.total + review.rating!) / (s.total + 1),
          }));
          this.reviewSubmitting.set(false);
          this.showReviewForm.set(false);
          this.reviewForm = { author: '', email: '', rating: 0, comment: '' };
        },
        error: err => {
          this.reviewSubmitting.set(false);
          this.reviewError.set(err?.error?.message || 'Something went wrong. Please try again.');
        },
      });
  }

  // ------------------------------------------------------------------
  // Map — store markers for coord'd retailers, pick one, route to it
  // ------------------------------------------------------------------

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (typeof google === 'undefined' || !google.maps) {
      console.error('Google Maps JavaScript API is not loaded.');
      return;
    }
    this.initMap();
  }

  private initMap(): void {
    this.map = new google.maps.Map(this.mapEl!.nativeElement, {
      center: { lat: 6.5244, lng: 3.3792 }, // Lagos — refit once markers land
      zoom: 11,
      styles: MAP_STYLES,
      disableDefaultUI: true,
      clickableIcons: false,
    });

    this.resolveOrigin();
  }

  private resolveOrigin(): void {
    if (!navigator.geolocation) {
      this.resolveIpOrigin();
      return;
    }

    let settled = false;
    const onFail = () => {
      if (settled) return;
      settled = true;
      this.resolveIpOrigin();
    };

    navigator.geolocation.getCurrentPosition(
      pos => {
        if (settled) return;
        settled = true;
        this.ngZone.run(() =>
          this.useOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        );
      },
      () => this.ngZone.run(onFail),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );

    // Safety net — some browsers leave both callbacks pending forever while
    // the permission prompt sits unanswered, which hung the page on
    // "Locating you…" with no route ever computed.
    setTimeout(() => this.ngZone.run(onFail), 15000);
  }

  // Approximate origin from the visitor's IP — same idea as the server-side
  // telemetry fallback. City-level accuracy is good enough for store routing.
  private resolveIpOrigin(): void {
    fetch('https://ipapi.co/json/')
      .then(r => r.json())
      .then(d => {
        const lat = Number(d?.latitude);
        const lng = Number(d?.longitude);
        this.ngZone.run(() => {
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            this.useOrigin({ lat, lng });
          } else {
            this.originResolved.set(false);
            this.loadRetailers();
          }
        });
      })
      .catch(() =>
        this.ngZone.run(() => {
          this.originResolved.set(false);
          this.loadRetailers();
        })
      );
  }

  private useOrigin(origin: google.maps.LatLngLiteral): void {
    this.origin = origin;
    this.originResolved.set(true);
    this.placeOriginMarker();
    this.loadRetailers(origin);
  }

  private loadRetailers(origin?: google.maps.LatLngLiteral): void {
    this.storefrontService.getStorefrontRetailers(this.username(), origin).subscribe(list => {
      this.ngZone.run(() => {
        this.retailers.set(list);
        this.selectedIndex.set(0);
        this.placeStoreMarkers();
      });
      // Retailers saved via CSV/chain import have no coordinates — geocode
      // their addresses so they still get pins and are routable.
      this.geocodeMissing().then(() => this.ngZone.run(() => this.routeToSelected()));
    });
  }

  // Resolve coordinates for retailers that only carry a text address, via
  // the Maps Geocoder already loaded with the map JS API.
  private async geocodeMissing(): Promise<void> {
    if (!this.map || typeof google === 'undefined') return;
    const geocoder = new google.maps.Geocoder();
    const missing = this.retailers()
      .map((retailer, i) => ({ retailer, i }))
      .filter(x => !x.retailer.location?.coordinates?.length);
    if (!missing.length) return;

    this.geocodingStores.set(true);
    for (const { retailer, i } of missing) {
      const address = [retailer.address, retailer.lga, retailer.state, 'Nigeria']
        .filter(Boolean)
        .join(', ');
      try {
        const res = await geocoder.geocode({ address });
        const loc = res.results[0]?.geometry?.location;
        if (!loc) continue;
        const coordinates: [number, number] = [loc.lng(), loc.lat()];
        this.ngZone.run(() => {
          this.retailers.update(list => {
            const copy = [...list];
            copy[i] = { ...copy[i], location: { type: 'Point', coordinates } };
            return copy;
          });
          this.placeStoreMarkers();
        });
      } catch {
        // ungeocodable address — stays unpinned, still navigable by address
      }
    }
    this.ngZone.run(() => this.geocodingStores.set(false));
  }

  private routeToSelected(): void {
    const coords = this.selectedRetailer()?.location?.coordinates;
    if (this.origin && coords?.length) {
      this.setTravelMode(this.travelMode() || google.maps.TravelMode.DRIVING);
    } else {
      this.fitToStores();
    }
  }

  private placeStoreMarkers(): void {
    this.storeMarkers.forEach(m => m.setMap(null));
    this.storeMarkers = [];

    this.retailers().forEach((retailer, i) => {
      const coords = retailer.location?.coordinates;
      if (!this.map || !coords) return;

      const marker = new google.maps.Marker({
        map: this.map,
        position: { lat: coords[1], lng: coords[0] },
        title: retailer.name,
        icon: this.pinIcon(i === this.selectedIndex()),
        label: { text: `${i + 1}`, color: '#ffffff', fontSize: '11px', fontWeight: '700' },
        zIndex: i === this.selectedIndex() ? 3 : 2,
      });
      marker.addListener('click', () => this.ngZone.run(() => this.selectRetailer(i)));
      this.storeMarkers.push(marker);
    });
  }

  private pinIcon(selected: boolean): google.maps.Symbol {
    return {
      path: PIN_PATH,
      fillColor: selected ? '#f606ba' : '#8a8a8a',
      fillOpacity: 1,
      strokeWeight: 0,
      scale: selected ? 1.9 : 1.4,
      anchor: new google.maps.Point(12, 22),
      labelOrigin: new google.maps.Point(12, 10),
    };
  }

  selectRetailer(index: number): void {
    this.selectedIndex.set(index);
    this.routeSummary.set(null);
    this.routeFailed.set(false);
    this.routeLine?.setMap(null);
    this.routeLine = undefined;
    this.placeStoreMarkers(); // restyle selection
    this.routeToSelected();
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

  private fitToStores(): void {
    if (!this.map) return;
    const bounds = new google.maps.LatLngBounds();
    let any = false;
    for (const m of this.storeMarkers) {
      const pos = m.getPosition();
      if (pos) {
        bounds.extend(pos);
        any = true;
      }
    }
    if (any) {
      this.map.fitBounds(bounds, { top: 70, bottom: 120, left: 40, right: 40 });
    }
  }

  setTravelMode(mode: google.maps.TravelMode): void {
    this.travelMode.set(mode);
    const retailer = this.selectedRetailer();
    const coords = retailer?.location?.coordinates;
    if (!this.origin || !this.map || !coords) return;

    const request: google.maps.DirectionsRequest = {
      origin: this.origin,
      destination: { lat: coords[1], lng: coords[0] },
      travelMode: mode,
      ...(mode === google.maps.TravelMode.DRIVING && {
        drivingOptions: { departureTime: new Date() },
      }),
    };

    new google.maps.DirectionsService().route(request, (result, status) => {
      if (status !== google.maps.DirectionsStatus.OK || !result?.routes.length) {
        console.warn('Directions request failed:', status);
        this.ngZone.run(() => {
          this.routeSummary.set(null);
          this.routeFailed.set(true);
        });
        return;
      }
      this.ngZone.run(() => {
        this.routeFailed.set(false);
        this.renderRoute(result);
      });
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
