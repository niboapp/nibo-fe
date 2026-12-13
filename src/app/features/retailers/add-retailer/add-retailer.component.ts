/// <reference types="google.maps" />
import { AfterViewInit, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, PLATFORM_ID, ViewChild, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule, FormBuilder, FormArray, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { TagModule } from 'primeng/tag';
import { PageHeaderComponent } from '../../../core/layout/page-header/page-header.component';
import { MessageService } from 'primeng/api';
import { RetailersService, SaveRetailerRow } from '../../../core/services/retailers.service';
import { RetailerChainResult } from '../../../core/models/retailer-chain-result.model';
import { GooglePlacesAutocompleteDirective } from '../../../shared/directives/google-places-autocomplete.directive';
import { ImportRetailersModalComponent } from '../components/import-retailers-modal/import-retailers-modal.component';
import { NigeriaGeoService } from '../../../core/services/nigeria-geo.service';
declare var google: any;

// a Google Places pick queued for save
interface PendingPlace {
  name: string;
  address: string;
  state: string;
  lga: string;
  phone: string;
  placeId: string;
  lat?: number;
  lng?: number;
}

@Component({
  selector: 'app-add-retailer',
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule,
    ButtonModule, IconFieldModule, InputIconModule, InputTextModule, SelectModule, CheckboxModule, TagModule,
    PageHeaderComponent, GooglePlacesAutocompleteDirective, ImportRetailersModalComponent
  ],
  templateUrl: './add-retailer.component.html',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  styles: [`
    .chain-place-search { flex: 1; min-width: 0; }
    .chain-place-search input {
      width: 100%;
      padding: 0.5rem 0.75rem;
      font: inherit;
      font-size: 14px;
      color: var(--color-ink, #1A1A1A);
      background: transparent;
      border: 0;
      outline: none;
      transition: border-color .15s;
    }
    .chain-place-search input::placeholder { color: var(--color-ink-3, #98A2B3); }
    .chain-place-search input:focus { border-color: var(--color-brand, #F606BA); }
    /* Places UI Kit auto-adapts to the OS theme — pin the component to light */
    gmp-place-autocomplete {
      display: block;
      width: 100%;
      color-scheme: light;
      background: var(--color-surface, #fff);
      border: 1px solid var(--color-line, #E4E7EC);
      border-radius: 10px;
      transition: border-color .15s;
    }
    gmp-place-autocomplete:focus-within { border-color: var(--color-brand, #F606BA); }
  `]
})
export class AddRetailerComponent implements AfterViewInit {
  @ViewChild('chainPlaceSearch') chainPlaceSearch?: ElementRef<HTMLElement>;

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  searchTerm = '';
  stateFilter = 'All States';
  stateOptions = ['All States'];
  searchResults: RetailerChainResult[] = [];
  hasSearched = false;
  searching = false;
  selectedResultIds = new Set<string>();
  pendingPlaces: PendingPlace[] = [];
  showImportModal = false;

  manualForm: FormGroup;
  saving = false;

  constructor(
    private fb: FormBuilder,
    private retailersService: RetailersService,
    private nigeriaGeo: NigeriaGeoService,
    private messageService: MessageService,
    private router: Router
  ) {
    this.manualForm = this.fb.group({
      rows: this.fb.array([this.createRow()])
    });
    this.nigeriaGeo.getStateNames().subscribe(names => {
      this.stateOptions = ['All States', ...names];
    });
  }

  get rows(): FormArray {
    return this.manualForm.get('rows') as FormArray;
  }

  createRow(): FormGroup {
    return this.fb.group({
      name: ['', Validators.required],
      location: ['', Validators.required],
      landmark: [''],
      state: [''],
      lga: [''],
      phoneNumber: ['', [
        Validators.required,
        Validators.pattern(/^(070|071|080|081|090|091)\d{8}$/)
      ]]
    });
  }

  addRow(): void {
    this.rows.push(this.createRow());
  }

  removeRow(index: number): void {
    if (this.rows.length > 1) {
      this.rows.removeAt(index);
    }
  }

  searchChains(): void {
    this.searching = true;
    this.retailersService.searchRetailerChains(this.searchTerm, this.stateFilter).subscribe(results => {
      this.searching = false;
      this.searchResults = results;
      this.selectedResultIds.clear();
      this.hasSearched = true;
    });
  }

  isResultSelected(id: string): boolean {
    return this.selectedResultIds.has(id);
  }

  toggleResult(id: string): void {
    if (this.selectedResultIds.has(id)) {
      this.selectedResultIds.delete(id);
    } else {
      this.selectedResultIds.add(id);
    }
  }

  get allSelected(): boolean {
    return this.searchResults.length > 0 && this.selectedResultIds.size === this.searchResults.length;
  }

  toggleSelectAll(): void {
    if (this.allSelected) {
      this.selectedResultIds.clear();
    } else {
      this.selectedResultIds = new Set(this.searchResults.map(r => r.id));
    }
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser || !this.chainPlaceSearch) return;
    const el = this.chainPlaceSearch.nativeElement as HTMLElement & { includedCountryCodes?: string[] };
    el.includedCountryCodes = ['ng'];
  }

  // gmp-select hands back a PlacePrediction — toPlace() + fetchFields pulls
  // the details we care about, then the place joins the pending queue so the
  // user can search again and accumulate several before saving.
  async onPlaceSelected(event: Event): Promise<void> {
    const prediction = (event as unknown as { placePrediction?: google.maps.places.PlacePrediction }).placePrediction;
    if (!prediction) return;

    const place = prediction.toPlace();
    await place.fetchFields({
      fields: ['id', 'displayName', 'formattedAddress', 'location', 'addressComponents', 'nationalPhoneNumber']
    });

    const comp = (type: string): string =>
      (place.addressComponents as unknown as { types: string[]; longText?: string }[] | undefined)
        ?.find(c => c.types.includes(type))?.longText ?? '';
    const name = (place.displayName as unknown as { text?: string })?.text
      ?? (place.displayName as unknown as string)
      ?? '';
    const loc = place.location as unknown as { lat: unknown; lng: unknown } | undefined;
    const lat = typeof loc?.lat === 'function' ? (loc.lat as () => number)() : (loc?.lat as number | undefined);
    const lng = typeof loc?.lng === 'function' ? (loc.lng as () => number)() : (loc?.lng as number | undefined);

    const placeId = place.id ?? '';
    if (placeId && this.pendingPlaces.some(p => p.placeId === placeId)) {
      this.clearPlaceSearch();
      return; // already queued
    }

    this.pendingPlaces = [...this.pendingPlaces, {
      name,
      address: place.formattedAddress ?? '',
      state: comp('administrative_area_level_1'),
      lga: comp('administrative_area_level_2') || comp('locality'),
      phone: normalizeNgPhone((place as unknown as { nationalPhoneNumber?: string }).nationalPhoneNumber ?? ''),
      placeId,
      lat, lng,
    }];

    this.clearPlaceSearch();
  }

  removePendingPlace(index: number): void {
    this.pendingPlaces = this.pendingPlaces.filter((_, i) => i !== index);
  }

  // reset the gmp input so the user can immediately search for the next place
  private clearPlaceSearch(): void {
    const el = this.chainPlaceSearch?.nativeElement as (HTMLElement & { value?: string }) | undefined;
    if (el) el.value = '';
  }

  onLocationSelected(place: google.maps.places.PlaceResult, index: number): void {
    const row = this.rows.at(index);
    if (row && place.formatted_address) {
      const component = (type: string): string =>
        place.address_components?.find(c => c.types.includes(type))?.long_name ?? '';
      row.patchValue({
        location: place.formatted_address,
        state: component('administrative_area_level_1'),
        lga: component('administrative_area_level_2') || component('locality'),
      });
      row.get('location')?.markAsDirty();
      row.get('location')?.updateValueAndValidity();
    }
  }

  isRowFieldInvalid(index: number, field: string): boolean {
    const control = this.rows.at(index)?.get(field);
    return !!(control && control.invalid && (control.touched || control.dirty));
  }

  getRowFieldError(index: number, field: string): string | null {
    const control = this.rows.at(index)?.get(field);
    if (!control || !control.invalid || !(control.touched || control.dirty)) {
      return null;
    }
    if (control.errors?.['required']) {
      return 'Required';
    }
    if (field === 'phoneNumber' && control.errors?.['pattern']) {
      return '11 digits (081...)';
    }
    return 'Invalid';
  }

  get isFormValid(): boolean {
    const hasSelections = this.selectedResultIds.size > 0 || this.pendingPlaces.length > 0;
    const manualValid = this.manualForm.valid;

    if (hasSelections) {
      const hasAnyManualInput = this.rows.controls.some(row => {
        const val = row.value;
        return !!(val.name?.trim() || val.location?.trim() || val.phoneNumber?.trim() || val.landmark?.trim());
      });
      return hasAnyManualInput ? manualValid : true;
    }

    return manualValid;
  }

  goBack(): void {
    this.router.navigate(['/app/retailers']);
  }

  onImported(count: number): void {
    this.showImportModal = false;
    this.messageService.add({
      severity: 'success',
      summary: 'Import complete',
      detail: `${count} retailer${count === 1 ? '' : 's'} imported.`
    });
  }

  saveRetailers(): void {
    if (!this.isFormValid) {
      this.manualForm.markAllAsTouched();
      return;
    }

    const manualRowsValid = this.manualForm.valid;
    const manualRows = manualRowsValid
      ? (this.rows.value as { name: string; location: string; phoneNumber: string; landmark?: string; state?: string; lga?: string }[])
      : [];

    const selectedChainRows: SaveRetailerRow[] = this.searchResults
      .filter(r => this.selectedResultIds.has(r.id))
      .map(r => ({
        name: r.name,
        location: r.address,
        phoneNumber: r.phone,
        state: r.state,
        lga: r.lga,
        source: 'chain',
        chainRef: r.ref,
      }));

    const placeRows: SaveRetailerRow[] = this.pendingPlaces.map(p => ({
      name: p.name,
      location: p.address,
      phoneNumber: p.phone,
      state: p.state || undefined,
      lga: p.lga || undefined,
      source: 'places',
      placeId: p.placeId || undefined,
      latitude: p.lat,
      longitude: p.lng,
    }));

    const rowsToSave: SaveRetailerRow[] = [
      ...selectedChainRows,
      ...placeRows,
      ...manualRows
        .filter(r => r.name || r.location || r.phoneNumber)
        .map(r => ({
          name: r.name.trim(),
          location: r.location.trim(),
          phoneNumber: r.phoneNumber.trim(),
          landmark: r.landmark?.trim() || undefined,
          state: r.state?.trim() || undefined,
          lga: r.lga?.trim() || undefined,
          source: 'manual' as const
        }))
    ];

    if (!rowsToSave.length) {
      this.manualForm.markAllAsTouched();
      return;
    }

    this.saving = true;
    this.retailersService.saveRetailers(rowsToSave).subscribe({
      next: () => this.router.navigate(['/app/retailers']),
      error: (err) => {
        this.saving = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Unable to save retailers',
          detail: err?.error?.message || 'Something went wrong. Please try again.'
        });
      }
    });
  }
}

// Places gives "+234 802 123 4567" / "0802..." — normalize to local 11-digit
// or drop it; unfixable values become empty rather than saved malformed
function normalizeNgPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.startsWith('234')) return '0' + d.slice(3);
  if (d.length === 10 && '789'.includes(d[0])) return '0' + d;
  return d.length === 11 && d[0] === '0' ? d : '';
}
