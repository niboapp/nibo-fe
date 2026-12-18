import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SkeletonModule } from 'primeng/skeleton';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { StorefrontService } from '../../core/services/storefront.service';
import { TelemetryService, EVENT } from '../../core/services/telemetry.service';
import { StorefrontHeaderComponent } from '../../shared/components/storefront-header/storefront-header.component';
import { Organization } from '../../core/models/auth.model';
import { Product } from '../../core/models/product.model';

@Component({
  selector: 'app-storefront',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, SkeletonModule, StorefrontHeaderComponent],
  templateUrl: './storefront.component.html',
  styleUrls: ['./storefront.component.css'],
})
export class StorefrontComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private storefrontService = inject(StorefrontService);
  private telemetry = inject(TelemetryService);
  private searchTerms$ = new Subject<string>();

  // Signals
  username = signal<string>('');
  isLoadingOrg = signal<boolean>(true);
  isLoadingProducts = signal<boolean>(true);
  orgError = signal<string | null>(null);

  organization = signal<Organization | null>(null);
  allProducts = signal<Product[]>([]);

  // Filtering & Sorting
  selectedCategory = signal<string>('All');
  searchQuery = signal<string>('');
  selectedSort = signal<string>('highest_rated');

  // Distinct product categories for this business — aggregated server-side
  // from the products collection
  categories = signal<string[]>([]);

  // Filtered & Sorted products
  filteredProducts = computed<Product[]>(() => {
    let list = [...this.allProducts()];

    // 1. Category Filter
    const cat = this.selectedCategory();
    if (cat && cat !== 'All') {
      list = list.filter(p => (p.category || '').toLowerCase() === cat.toLowerCase());
    }

    // 2. Search Query
    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(
        p =>
          p.name.toLowerCase().includes(query) ||
          p.description.toLowerCase().includes(query) ||
          (p.batchNumber && p.batchNumber.toLowerCase().includes(query)) ||
          (p.barcode && p.barcode.toLowerCase().includes(query))
      );
    }

    // 3. Sort
    switch (this.selectedSort()) {
      case 'price_low':
        list.sort((a, b) => a.retailPrice - b.retailPrice);
        break;
      case 'price_high':
        list.sort((a, b) => b.retailPrice - a.retailPrice);
        break;
      case 'newest':
        list.sort((a, b) => (b.dateAdded || '').localeCompare(a.dateAdded || ''));
        break;
      case 'highest_rated':
      default:
        // Natural default sort
        break;
    }

    return list;
  });

  ngOnInit(): void {
    const rawUsername = this.route.snapshot.paramMap.get('username') || '';
    this.username.set(rawUsername);

    if (rawUsername) {
      this.loadStorefront(rawUsername);
      this.telemetry.trackVisit(rawUsername);
    } else {
      this.isLoadingOrg.set(false);
      this.isLoadingProducts.set(false);
      this.orgError.set('No store username provided');
    }

    this.searchTerms$
      .pipe(debounceTime(800), distinctUntilChanged())
      .subscribe(query => {
        if (query.trim().length > 1) {
          this.telemetry.track(rawUsername, EVENT.PRODUCT_SEARCH, { query: query.trim() });
        }
      });
  }

  onSearchInput(query: string): void {
    this.searchQuery.set(query);
    this.searchTerms$.next(query);
  }

  loadStorefront(username: string): void {
    this.isLoadingOrg.set(true);
    this.isLoadingProducts.set(true);
    this.orgError.set(null);

    // 1. Load Organization
    this.storefrontService.getStorefrontOrganization(username).subscribe({
      next: org => {
        this.organization.set(org);
        this.isLoadingOrg.set(false);
      },
      error: err => {
        this.orgError.set(err.message || 'Store not found');
        this.isLoadingOrg.set(false);
      },
    });

    // 2. Load Products
    this.storefrontService.getStorefrontProducts(username).subscribe({
      next: prods => {
        this.allProducts.set(prods);
        this.isLoadingProducts.set(false);
      },
      error: () => {
        this.allProducts.set([]);
        this.isLoadingProducts.set(false);
      },
    });

    // 3. Load distinct product categories for the filter select
    this.storefrontService.getStorefrontCategories(username).subscribe({
      next: cats => this.categories.set(cats),
      error: () => this.categories.set([]),
    });
  }

  setCategory(category: string): void {
    this.selectedCategory.set(category);
  }

  formatPrice(val?: number): string {
    if (val == null) return '₦0';
    return '₦' + val.toLocaleString();
  }
}
