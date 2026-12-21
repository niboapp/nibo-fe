import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SkeletonModule } from 'primeng/skeleton';
import { SelectModule } from 'primeng/select';
import { MessageService } from 'primeng/api';
import { Subject, debounceTime } from 'rxjs';
import { ReviewRecord } from '../../../core/models/review.model';
import { ReviewsService } from '../../../core/services/reviews.service';
import { PageHeaderComponent } from '../../../core/layout/page-header/page-header.component';

@Component({
  selector: 'app-review-list',
  imports: [
    CommonModule, FormsModule,
    TableModule, IconFieldModule, InputIconModule, InputTextModule,
    PaginatorModule, SkeletonModule, SelectModule,
    PageHeaderComponent
  ],
  templateUrl: './review-list.component.html'
})
export class ReviewListComponent implements OnInit {
  reviews: ReviewRecord[] = [];
  reviewTotal = 0;
  loading = true;
  searchTerm = '';
  ratingFilter: number | null = null;
  pageSize = 10;
  first = 0;
  skeletonRows: ReviewRecord[] = new Array(10).fill({} as ReviewRecord);

  readonly ratingOptions = [
    { label: 'All ratings', value: null },
    { label: '5 stars', value: 5 },
    { label: '4 stars', value: 4 },
    { label: '3 stars', value: 3 },
    { label: '2 stars', value: 2 },
    { label: '1 star', value: 1 },
  ];

  private reviewsService = inject(ReviewsService);
  private messageService = inject(MessageService);
  private searchChanged = new Subject<void>();

  ngOnInit(): void {
    this.loadReviews();
    this.searchChanged.pipe(debounceTime(350)).subscribe(() => {
      this.first = 0;
      this.loadReviews();
    });
  }

  loadReviews(): void {
    this.loading = true;
    this.reviewsService
      .getOrgReviews({
        limit: this.pageSize,
        skip: this.first,
        ...(this.ratingFilter != null ? { rating: this.ratingFilter } : {}),
      })
      .subscribe({
        next: (page) => {
          this.reviews = this.filterLocal(page.items);
          this.reviewTotal = page.total;
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to load reviews',
            detail: err?.error?.message || 'Something went wrong. Please try again.'
          });
        }
      });
  }

  // the org endpoint paginates server-side; free-text search is applied to
  // the current page since there's no review-text index yet
  private filterLocal(items: ReviewRecord[]): ReviewRecord[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return items;
    return items.filter(r =>
      (r.author ?? '').toLowerCase().includes(term) ||
      (r.email ?? '').toLowerCase().includes(term) ||
      (r.comment ?? '').toLowerCase().includes(term) ||
      (r.product_name ?? '').toLowerCase().includes(term)
    );
  }

  onSearch(): void {
    this.searchChanged.next();
  }

  onFilterChange(): void {
    this.first = 0;
    this.loadReviews();
  }

  onPageChange(event: PaginatorState): void {
    this.first = event.first ?? 0;
    this.loadReviews();
  }

  stars(rating?: number): number[] {
    return Array.from({ length: rating ?? 0 }, (_, i) => i);
  }
}
