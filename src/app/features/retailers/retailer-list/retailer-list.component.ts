import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MenuModule } from 'primeng/menu';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { Subject, debounceTime } from 'rxjs';
import { Retailer, RetailerStats } from '../../../core/models/retailer.model';
import { RetailersService } from '../../../core/services/retailers.service';
import { AuthService } from '../../../core/services/auth.service';
import { PageHeaderComponent } from '../../../core/layout/page-header/page-header.component';
import { RetailerViewModalComponent } from '../components/retailer-view-modal/retailer-view-modal.component';
import { ImportRetailersModalComponent } from '../components/import-retailers-modal/import-retailers-modal.component';
import { BadgeModule } from 'primeng/badge';

@Component({
  selector: 'app-retailer-list',
  imports: [
    CommonModule, FormsModule, RouterLink,
    TableModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, MenuModule,
    PaginatorModule, SkeletonModule, BadgeModule,
    PageHeaderComponent, RetailerViewModalComponent, ImportRetailersModalComponent
  ],
  templateUrl: './retailer-list.component.html'
})
export class RetailerListComponent implements OnInit {
  retailers: Retailer[] = [];
  retailerTotal = 0;
  loading = true;
  loadingStats = true;
  stats: RetailerStats = { total: 0, active: 0, inactive: 0 };
  searchTerm = '';
  pageSize = 10;
  first = 0;
  skeletonRows: Retailer[] = new Array(10).fill({} as Retailer);
  viewingRetailer: Retailer | null = null;
  selectedRetailer: Retailer | null = null;
  showImportModal = false;

  private searchChanged = new Subject<void>();

  menuItems: MenuItem[];

  private authService = inject(AuthService);
  readonly canWrite = this.authService.canWrite;

  constructor(
    private retailersService: RetailersService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private router: Router
  ) {
    this.menuItems = [
      { label: 'View', icon: 'pi pi-eye', command: () => this.selectedRetailer && this.viewRetailer(this.selectedRetailer) },
      { label: 'Edit', icon: 'pi pi-pencil', visible: this.canWrite(), command: () => this.selectedRetailer && this.router.navigate(['/app/retailers', this.selectedRetailer.id, 'edit']) },
      { label: 'Deactivate', icon: 'pi pi-power-off', visible: this.canWrite(), command: () => this.selectedRetailer && this.toggleStatus(this.selectedRetailer) },
      { label: 'Delete', icon: 'pi pi-trash', visible: this.canWrite(), command: () => this.selectedRetailer && this.requestDelete(this.selectedRetailer.id) }
    ];
  }

  ngOnInit(): void {
    this.loadRetailers();
    this.loadStats();
    this.searchChanged.pipe(debounceTime(350)).subscribe(() => {
      this.first = 0;
      this.loadRetailers();
    });
  }

  loadStats(): void {
    this.loadingStats = true;
    this.retailersService.getRetailerStats().subscribe({
      next: (stats) => {
        this.stats = stats;
        this.loadingStats = false;
      },
      error: () => (this.loadingStats = false)
    });
  }

  loadRetailers(): void {
    this.loading = true;
    const term = this.searchTerm.trim();
    this.retailersService
      .getRetailers({ limit: this.pageSize, skip: this.first, ...(term ? { search: term } : {}) })
      .subscribe({
        next: (page) => {
          this.retailers = page.items;
          this.retailerTotal = page.total;
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to load retailers',
            detail: err?.error?.message || 'Something went wrong. Please try again.'
          });
        }
      });
  }

  onSearch(): void {
    this.searchChanged.next();
  }

  onPageChange(event: PaginatorState): void {
    this.first = event.first ?? 0;
    this.loadRetailers();
  }

  openMenu(event: Event, menu: { toggle: (e: Event) => void }, retailer: Retailer): void {
    this.selectedRetailer = retailer;
    // reflect the retailer's current status before the menu renders
    this.menuItems[2].label = retailer.status === 'ACTIVE' ? 'Deactivate' : 'Activate';
    menu.toggle(event);
  }

  toggleStatus(retailer: Retailer): void {
    const deactivating = retailer.status === 'ACTIVE';
    this.confirmationService.confirm({
      message: deactivating
        ? `Deactivate ${retailer.name}? They'll no longer appear as an active retailer. You can reactivate them anytime.`
        : `Reactivate ${retailer.name}? They'll show up as an active retailer again.`,
      acceptLabel: deactivating ? 'Deactivate' : 'Activate',
      rejectLabel: 'Cancel',
      accept: () => {
        this.retailersService
          .updateRetailerStatus(retailer.id, deactivating ? 'DEACTIVATED' : 'ACTIVE')
          .subscribe({
            next: () => {
              this.loadRetailers();
              this.loadStats();
            },
            error: (err) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Unable to update status',
                detail: err?.error?.message || 'Something went wrong. Please try again.'
              });
            }
          });
      }
    });
  }

  statusLabel(retailer: Retailer): string {
    return retailer.status === 'ACTIVE' ? 'Active' : 'Deactivated';
  }

  statusSeverity(retailer: Retailer): 'success' | 'danger' {
    return retailer.status === 'ACTIVE' ? 'success' : 'danger';
  }

  viewRetailer(retailer: Retailer): void {
    this.viewingRetailer = retailer;
  }

  onImported(count: number): void {
    this.showImportModal = false;
    this.messageService.add({
      severity: 'success',
      summary: 'Import complete',
      detail: `${count} retailer${count === 1 ? '' : 's'} imported.`
    });
    this.first = 0;
    this.loadRetailers();
    this.loadStats();
  }

  requestDelete(id: string): void {
    this.confirmationService.confirm({
      message: 'Are you sure you want to delete',
      acceptLabel: 'Yes',
      rejectLabel: 'No',
      accept: () => {
        this.retailersService.deleteRetailer(id).subscribe(() => {
          // step back a page if we just deleted the last item on this page
          if (this.retailers.length === 1 && this.first > 0) {
            this.first = Math.max(0, this.first - this.pageSize);
          }
          this.loadRetailers();
          this.loadStats();
        });
      }
    });
  }
}
