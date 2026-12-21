import {
  Component, input, OnInit, OnChanges, OnDestroy,
  PLATFORM_ID, inject, ElementRef, ViewChild
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { VisitPoint } from '../../../../core/models/dashboard.model';
import { GoogleChartsService } from '../../../../core/services/google-charts.service';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Monday-start ISO week key for weekly bucketing
function weekStart(date: Date): Date {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function shortDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
}

@Component({
  selector: 'app-visits-chart',
  imports: [CommonModule],
  template: `
    <div class="h-[280px] relative">
      <div #chartContainer class="w-full h-full"></div>
      <div *ngIf="ready && !data().length" class="empty-state-rich absolute inset-0 flex flex-col items-center justify-center">
        <span class="empty-title">No activity yet</span>
        <span class="empty-hint">Storefront and retailer visits will chart here as they happen.</span>
      </div>
      <div *ngIf="!ready && data().length" class="absolute inset-0 flex items-center justify-center text-ink-2 text-[13px]">
        Loading chart…
      </div>
    </div>
  `
})
export class VisitsChartComponent implements OnInit, OnChanges, OnDestroy {
  data = input<VisitPoint[]>([]);
  showClicks = input<boolean>(true);
  granularity = input<string>('Daily');

  @ViewChild('chartContainer') chartContainer?: ElementRef<HTMLElement>;

  ready = false;

  private chart: any;
  private viz: any;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private charts = inject(GoogleChartsService);

  ngOnInit(): void {
    if (!this.isBrowser) return;
    this.charts.load().then(viz => {
      this.viz = viz;
      this.ready = true;
      this.render();
    });
  }

  ngOnChanges(): void {
    this.render();
  }

  ngOnDestroy(): void {
    if (this.chart && this.viz) this.viz.events.removeAllListeners(this.chart);
    this.chart = undefined;
  }

  private render(): void {
    if (!this.isBrowser || !this.viz || !this.chartContainer) return;
    const rows = this.bucketed();
    if (!rows.length) return;

    const g = this.viz;
    const table = g.arrayToDataTable([
      ['Period', 'Total Visits', 'Retailer Visits'],
      ...rows,
    ]);
    const view = new g.DataView(table);
    if (!this.showClicks()) view.setColumns([0, 1]); // total visits only

    const options = {
      backgroundColor: 'transparent',
      curveType: 'function',
      pointSize: 5,
      lineWidth: 2,
      colors: ['#f606ba', '#F79009'],
      chartArea: { left: 44, right: 16, top: 20, bottom: 56, width: '100%', height: '100%' },
      legend: { position: 'bottom', alignment: 'center', textStyle: { fontSize: 12, color: '#6b7280' } },
      hAxis: {
        textStyle: { fontSize: 11, color: '#6b7280' },
        slantedText: true,
        slantedTextAngle: 45,
      },
      vAxis: {
        minValue: 0,
        textStyle: { fontSize: 11, color: '#6b7280' },
        gridlines: { color: '#eceef1' },
        baselineColor: '#eceef1',
      },
      tooltip: { isHtml: false },
    };

    if (!this.chart) {
      this.chart = new g.LineChart(this.chartContainer.nativeElement);
    }
    this.chart.draw(view, options);
  }

  // Daily points rebucketed to the selected granularity, keeping order
  private bucketed(): Array<[string, number, number]> {
    const pts = this.data();
    if (this.granularity() === 'Daily') {
      return pts.map(p => [shortDay(p.date), p.visits, p.retailerClicks]);
    }

    const weekly = this.granularity() === 'Weekly';
    const buckets = new Map<string, { label: string; visits: number; retailerClicks: number }>();
    for (const p of pts) {
      const d = new Date(`${p.date}T00:00:00`);
      const key = weekly
        ? `w${weekStart(d).getTime()}`
        : `${d.getFullYear()}-${d.getMonth()}`;
      const label = weekly
        ? `Wk of ${weekStart(d).toLocaleDateString('en-NG', { month: 'short', day: 'numeric' })}`
        : d.toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
      const b = buckets.get(key) ?? { label, visits: 0, retailerClicks: 0 };
      b.visits += p.visits;
      b.retailerClicks += p.retailerClicks;
      buckets.set(key, b);
    }
    return [...buckets.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, b]) => [b.label, b.visits, b.retailerClicks]);
  }
}
