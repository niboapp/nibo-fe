import {
  Component, input, output, OnInit, OnChanges, OnDestroy,
  PLATFORM_ID, NgZone, inject, ElementRef, ViewChild, computed, signal
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { StateVisit, LgaVisit, CountryVisit } from '../../../../core/models/dashboard.model';
import { GoogleChartsService } from '../../../../core/services/google-charts.service';

// GeoChart keys Nigerian provinces by ISO 3166-2 codes, not names — our
// canonical state names (and common geocoder variants) map to these
const NG_STATE_ISOS: Array<[string, string]> = [
  ['Abia', 'NG-AB'], ['Adamawa', 'NG-AD'], ['Akwa Ibom', 'NG-AK'], ['Anambra', 'NG-AN'],
  ['Bauchi', 'NG-BA'], ['Bayelsa', 'NG-BY'], ['Benue', 'NG-BE'], ['Borno', 'NG-BO'],
  ['Cross River', 'NG-CR'], ['Delta', 'NG-DE'], ['Ebonyi', 'NG-EB'], ['Edo', 'NG-ED'],
  ['Ekiti', 'NG-EK'], ['Enugu', 'NG-EN'], ['FCT - Abuja', 'NG-FC'], ['Gombe', 'NG-GO'],
  ['Imo', 'NG-IM'], ['Jigawa', 'NG-JI'], ['Kaduna', 'NG-KD'], ['Kano', 'NG-KN'],
  ['Katsina', 'NG-KT'], ['Kebbi', 'NG-KE'], ['Kogi', 'NG-KO'], ['Kwara', 'NG-KW'],
  ['Lagos', 'NG-LA'], ['Nasarawa', 'NG-NA'], ['Niger', 'NG-NI'], ['Ogun', 'NG-OG'],
  ['Ondo', 'NG-ON'], ['Osun', 'NG-OS'], ['Oyo', 'NG-OY'], ['Plateau', 'NG-PL'],
  ['Rivers', 'NG-RI'], ['Sokoto', 'NG-SO'], ['Taraba', 'NG-TA'], ['Yobe', 'NG-YO'],
  ['Zamfara', 'NG-ZA'],
];
const STATE_TO_ISO = new Map(NG_STATE_ISOS.map(([name, iso]) => [name.toLowerCase(), iso]));
STATE_TO_ISO.set('abuja federal capital territory', 'NG-FC');
STATE_TO_ISO.set('federal capital territory', 'NG-FC');
STATE_TO_ISO.set('abuja', 'NG-FC');
STATE_TO_ISO.set('nassarawa', 'NG-NA');
const ISO_TO_STATE = new Map(NG_STATE_ISOS.map(([name, iso]) => [iso, name]));

// Brand ramp: brand-light → brand → deep brand
const CHART_BASE = {
  backgroundColor: { fill: '#f7faff', stroke: '#000000' },
  datalessRegionColor: '#eeeeee',
  defaultColor: '#F2F4F7',
  colorAxis: { colors: ['#fff3fc', '#f606cd', '#f606ba'] },
  legend: { textStyle: { color: 'black', fontSize: 12 } },
  keepAspectRatio: true,
};

type GeoLevel = 'world' | 'country' | 'state';

/* eslint-disable @typescript-eslint/no-explicit-any */
@Component({
  selector: 'app-geo-demand',
  imports: [CommonModule],
  template: `
    <div class="bg-canvas border border-dashed border-line rounded-xl min-h-[580px] relative overflow-hidden">
      <div class="absolute top-3 left-3 flex items-center gap-1 text-[11px] font-semibold z-10">
        <button type="button" (click)="goToWorld()"
          class="inline-flex items-center gap-1 px-2 py-1 rounded-full transition-colors"
          [ngClass]="level() === 'world' ? 'text-ink-3 cursor-default' : 'text-brand bg-surface/90 border border-line hover:border-brand cursor-pointer'">
          <span class="material-symbols-outlined text-[13px]">public</span>World
        </button>
        <ng-container *ngIf="level() !== 'world'">
          <span class="text-ink-3">›</span>
          <button type="button" (click)="goToCountry()"
            class="px-2 py-1 rounded-full transition-colors"
            [ngClass]="level() === 'country' ? 'text-ink-3 cursor-default' : 'text-brand bg-surface/90 border border-line hover:border-brand cursor-pointer'">
            {{ countryName(selectedCountry()) }}
          </button>
        </ng-container>
        <ng-container *ngIf="level() === 'state'">
          <span class="text-ink-3">›</span>
          <span class="px-2 py-1 text-ink bg-surface/90 border border-line rounded-full">{{ drilldownState() }}</span>
        </ng-container>
      </div>

      <div #mapContainer class="w-full h-full min-h-[580px]"></div>

      <div *ngIf="!chartReady" class="absolute inset-0 flex items-center justify-center text-ink-2 text-[13px]">
        Loading map…
      </div>
      <div *ngIf="chartReady && !mapHasData" class="absolute inset-0 flex flex-col items-center justify-center text-ink-2 text-[13px] text-center pointer-events-none">
        <span class="empty-title">No location data yet</span>
        <span class="empty-hint max-w-80">Where visitors are located will map here as you get activity.</span>
      </div>

      <!-- Floating detail card for the current level -->
      <div *ngIf="chartReady && detailRows.length"
        class="absolute top-3 right-3 w-52 max-h-[400px] overflow-y-auto bg-surface/95 backdrop-blur border border-line rounded-lg p-3 z-10">
        <div class="text-[12px] font-semibold text-ink">{{ panelTitle }}</div>
        <div class="text-[10px] text-ink-2 mb-1.5">{{ panelSubtitle }}</div>
        <div class="flex justify-between text-[11px] font-semibold text-ink-2 py-1 border-b border-line">
          <span>{{ level() === 'world' ? 'Country' : level() === 'country' ? 'State' : 'LGA' }}</span>
          <span>Visits</span>
        </div>

        <ng-container *ngIf="level() === 'world'">
          <button type="button" *ngFor="let row of worldRows()" (click)="openCountry(row.country)"
            class="flex justify-between text-[12px] py-1 w-full bg-transparent border-0 cursor-pointer text-ink text-left hover:text-brand">
            <span class="truncate">{{ countryName(row.country) }}</span><span>{{ row.visits }}</span>
          </button>
        </ng-container>

        <ng-container *ngIf="level() === 'country'">
          <button type="button" *ngFor="let row of stateVisits()" (click)="selectState.emit(row.state)"
            class="flex justify-between text-[12px] py-1 w-full bg-transparent border-0 cursor-pointer text-ink text-left hover:text-brand">
            <span class="truncate">{{ row.state }}</span><span>{{ row.visits }}</span>
          </button>
        </ng-container>

        <ng-container *ngIf="level() === 'state'">
          <div *ngFor="let row of lgaVisits()" class="flex justify-between text-[12px] py-1 text-ink">
            <span class="truncate">{{ row.lga }}</span><span>{{ row.visits }}</span>
          </div>
        </ng-container>
      </div>
    </div>
  `
})
export class GeoDemandComponent implements OnInit, OnChanges, OnDestroy {
  countryVisits = input<CountryVisit[]>([]);
  stateVisits = input<StateVisit[]>([]);
  lgaVisits = input<LgaVisit[]>([]);
  drilldownState = input<string | null>(null);
  selectState = output<string>();
  clearState = output<void>();

  @ViewChild('mapContainer') mapContainer?: ElementRef<HTMLElement>;

  // null = world view; ISO code = drilled into that country
  private pickedCountry = signal<string | null>(null);
  selectedCountry = computed(() => this.pickedCountry() ?? 'NG');

  chartReady = false;

  level = computed<GeoLevel>(() => {
    if (this.drilldownState()) return 'state';
    if (this.pickedCountry()) return 'country';
    return 'world';
  });

  // Until historical events carry country_code, synthesize Nigeria from the
  // state rollup so the world map isn't blank
  worldRows = computed<CountryVisit[]>(() => {
    const countries = this.countryVisits();
    if (countries.length) return countries;
    const ngTotal = this.stateVisits().reduce((sum, s) => sum + s.visits, 0);
    return ngTotal ? [{ country: 'NG', visits: ngTotal }] : [];
  });

  get mapHasData(): boolean {
    switch (this.level()) {
      case 'world': return this.worldRows().length > 0;
      case 'country': return this.selectedCountry() !== 'NG' || this.stateVisits().length > 0;
      case 'state': return true;
    }
  }

  get detailRows(): unknown[] {
    switch (this.level()) {
      case 'world': return this.worldRows();
      case 'country': return this.stateVisits();
      case 'state': return this.lgaVisits();
    }
  }

  get panelTitle(): string {
    switch (this.level()) {
      case 'world': return 'Visits by country';
      case 'country': return `${this.countryName(this.selectedCountry())}`;
      case 'state': return `${this.drilldownState()}`;
    }
  }

  get panelSubtitle(): string {
    switch (this.level()) {
      case 'world': return 'Click a country to drill in';
      case 'country': return this.selectedCountry() === 'NG' ? 'Click a state to see LGAs' : 'Country view';
      case 'state': return 'LGAs by visits';
    }
  }

  private chart: any;
  private viz: any;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private charts = inject(GoogleChartsService);
  private ngZone = inject(NgZone);
  private displayNames: { of(code: string): string | undefined } | null =
    typeof Intl !== 'undefined' && 'DisplayNames' in Intl
      ? new (Intl as any).DisplayNames(['en'], { type: 'region' })
      : null;

  ngOnInit(): void {
    if (!this.isBrowser) return;
    this.charts.load().then(viz => {
      this.viz = viz;
      this.chartReady = true;
      this.renderChart();
    });
  }

  ngOnChanges(): void {
    this.renderChart();
  }

  ngOnDestroy(): void {
    if (this.chart && this.viz) this.viz.events.removeAllListeners(this.chart);
    this.chart = undefined;
  }

  countryName(code: string): string {
    try {
      return this.displayNames?.of(code) ?? code;
    } catch {
      return code;
    }
  }

  openCountry(code: string): void {
    this.pickedCountry.set(code);
    this.clearState.emit();
    this.renderChart();
  }

  goToWorld(): void {
    if (this.level() === 'world') return;
    this.pickedCountry.set(null);
    this.clearState.emit();
    this.renderChart();
  }

  goToCountry(): void {
    if (this.level() === 'country') return;
    this.clearState.emit();
    this.renderChart();
  }

  private renderChart(): void {
    if (!this.isBrowser || !this.viz || !this.mapContainer) return;
    const g = this.viz;
    const level = this.level();

    let data: any;
    let options: Record<string, unknown>;

    if (level === 'world') {
      const rows = this.worldRows();
      if (!rows.length) { this.clearChart(); return; }
      data = g.arrayToDataTable([['Country', 'Visits'], ...rows.map(c => [c.country, c.visits])]);
      options = { ...CHART_BASE, region: 'world' };
    } else if (level === 'country') {
      const country = this.selectedCountry();
      const rows = country === 'NG'
        ? this.stateVisits().map(s => [this.isoFor(s.state), s.visits])
        : [];
      // A foreign country still renders its province outline with no data
      data = g.arrayToDataTable([['State', 'Visits'], ...rows]);
      options = { ...CHART_BASE, region: country, resolution: 'provinces' };
    } else {
      // State view: keep the NG provinces map but only the selected state is
      // colored — the rest go dataless so the view reads as a drilldown
      const selectedIso = this.isoFor(this.drilldownState() ?? '');
      data = g.arrayToDataTable([
        ['State', 'Visits'],
        ...this.stateVisits().map(s => {
          const iso = this.isoFor(s.state);
          return [iso, iso === selectedIso ? s.visits : null];
        }),
      ]);
      options = { ...CHART_BASE, region: 'NG', resolution: 'provinces' };
    }

    if (!this.chart) {
      this.chart = new g.GeoChart(this.mapContainer.nativeElement);
    }
    g.events.removeAllListeners(this.chart);
    g.events.addListener(this.chart, 'regionClick', (e: { region: string }) => {
      this.ngZone.run(() => this.onRegionClick(e.region));
    });
    this.chart.draw(data, options);
  }

  private clearChart(): void {
    if (this.chart && this.viz) this.viz.events.removeAllListeners(this.chart);
    if (this.mapContainer) this.mapContainer.nativeElement.innerHTML = '';
    this.chart = undefined;
  }

  private isoFor(state: string): string {
    return STATE_TO_ISO.get(state.toLowerCase()) ?? state;
  }

  private onRegionClick(region: string): void {
    if (this.level() === 'world') {
      this.openCountry(region);
      return;
    }
    // Provinces report ISO codes like 'NG-LA'; clicking a province in the
    // country view drills into its state view
    if (this.level() === 'country' && this.selectedCountry() === 'NG') {
      const state = ISO_TO_STATE.get(region);
      if (state) this.selectState.emit(state);
    }
  }
}
