import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { TableModule } from 'primeng/table';
import { ProgressBarModule } from 'primeng/progressbar';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';

import { PageHeaderComponent } from '../../core/layout/page-header/page-header.component';
import { StatCardComponent } from './components/stat-card/stat-card.component';
import { VisitsChartComponent } from './components/visits-chart/visits-chart.component';
import { DonutChartComponent } from './components/donut-chart/donut-chart.component';
import { GeoDemandComponent } from './components/geo-demand/geo-demand.component';
import { OnboardingTrackerComponent } from '../../shared/components/onboarding-tracker/onboarding-tracker.component';
import { DashboardService, DashWindow } from '../../core/services/dashboard.service';
import { AuthService } from '../../core/services/auth.service';
import { ProductsService } from '../../core/services/products.service';
import { RetailersService } from '../../core/services/retailers.service';
import { orgCompleteness } from '../../core/services/profile.service';
import {
  StatMetric, VisitPoint, StateVisit, DemandGapRow,
  ProductPerformanceCard, TrafficSourceSlice, TrafficPerformanceRow, LgaVisit, RetailerDiscoveryRow,
  CountryVisit
} from '../../core/models/dashboard.model';

@Component({
  selector: 'app-dashboard',
  imports: [
    CommonModule, FormsModule, RouterLink,
    SelectModule, DatePickerModule, TableModule, ProgressBarModule, SkeletonModule,
    PageHeaderComponent, StatCardComponent, VisitsChartComponent, DonutChartComponent, GeoDemandComponent,
    OnboardingTrackerComponent
  ],
  templateUrl: './dashboard.component.html'
})
export class DashboardComponent implements OnInit {
  loading = true;
  stats: StatMetric[] = [];
  visitTrend: VisitPoint[] = [];
  stateVisits: StateVisit[] = [];
  countryVisits: CountryVisit[] = [];
  demandGap: DemandGapRow[] = [];
  productPerformance: ProductPerformanceCard[] = [];
  trafficSources: TrafficSourceSlice[] = [];
  trafficPerformance: TrafficPerformanceRow[] = [];
  retailerDiscovery: RetailerDiscoveryRow[] = [];
  lgaVisits: LgaVisit[] = [];
  drilldownState: string | null = null;
  showClicks = true;
  granularity = 'Weekly';

  readonly granularityOptions = ['Daily', 'Weekly', 'Monthly'];

  // custom range from the calendar picker — undefined means the backend
  // default window (last 30 days)
  rangeDates: Date[] | null = null;
  rangeWindow?: DashWindow;
  readonly today = new Date();

  profileCompleteness = 0;
  productsCount = 0;
  retailersCount = 0;

  get currentUser() {
    return this.authService.currentUser();
  }

  constructor(
    private dashboardService: DashboardService,
    private authService: AuthService,
    private productsService: ProductsService,
    private retailersService: RetailersService,
    private messageService: MessageService
  ) {}

  ngOnInit(): void {
    this.refreshTrackerData();
    this.loadData();
  }

  loadData(): void {
    this.loading = true;
    const w = this.rangeWindow;
    forkJoin({
      stats: this.dashboardService.getStats(w),
      visitTrend: this.dashboardService.getVisitTrend(w),
      stateVisits: this.dashboardService.getStateVisits(w),
      countryVisits: this.dashboardService.getCountryVisits(w),
      demandGap: this.dashboardService.getDemandGap(w),
      productPerformance: this.dashboardService.getProductPerformance(w),
      trafficSources: this.dashboardService.getTrafficSources(w),
      trafficPerformance: this.dashboardService.getTrafficPerformance(w),
      retailerDiscovery: this.dashboardService.getRetailerDiscovery(w),
    }).subscribe({
      next: (result) => {
        this.stats = result.stats;
        this.visitTrend = result.visitTrend;
        this.stateVisits = result.stateVisits;
        this.countryVisits = result.countryVisits;
        this.demandGap = result.demandGap;
        this.productPerformance = result.productPerformance;
        this.trafficSources = result.trafficSources;
        this.trafficPerformance = result.trafficPerformance;
        this.retailerDiscovery = result.retailerDiscovery;
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Unable to load dashboard',
          detail: err?.error?.message || 'Something went wrong. Please try again.'
        });
      }
    });
  }

  onSelectState(state: string): void {
    this.drilldownState = state;
    this.dashboardService.getLgaVisits(state, this.rangeWindow).subscribe(data => (this.lgaVisits = data));
  }

  // both ends picked — apply the range to every telemetry call
  onRangeChange(): void {
    const [from, to] = this.rangeDates ?? [];
    if (!from || !to) return;
    this.rangeWindow = { from: this.ymd(from), to: this.ymd(to) };
    this.loadData();
  }

  onRangeClear(): void {
    this.rangeDates = null;
    this.rangeWindow = undefined;
    this.loadData();
  }

  // local YYYY-MM-DD — toISOString would shift the day in non-UTC timezones
  private ymd(d: Date): string {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  onClearDrilldown(): void {
    this.drilldownState = null;
    this.lgaVisits = [];
  }

  refreshTrackerData(): void {
    forkJoin({
      products: this.productsService.getProducts({ limit: 1 }),
      retailers: this.retailersService.getRetailers({ limit: 1 })
    }).subscribe({
      next: ({ products, retailers }) => {
        this.productsCount = products.total;
        this.retailersCount = retailers.total;
        this.profileCompleteness = orgCompleteness(
          this.authService.currentUser()?.organization,
          this.productsCount,
          this.retailersCount
        );
      },
      error: () => {}
    });
  }
}
