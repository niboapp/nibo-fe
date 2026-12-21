import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Single point of loading for Google Charts — loader.js can only be injected
 * once per page and google.charts.load can only be called once, so every
 * chart component must share this promise.
 */
@Injectable({ providedIn: 'root' })
export class GoogleChartsService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private loading?: Promise<any>; // resolves with google.visualization

  /** Resolves `google.visualization` with geochart + corechart packages ready. */
  load(): Promise<any> {
    if (!this.isBrowser) return Promise.reject(new Error('Google Charts requires a browser'));
    if (this.loading) return this.loading;

    this.loading = new Promise((resolve, reject) => {
      const start = () => {
        (window as any).google.charts.load('current', {
          packages: ['geochart', 'corechart'],
          callback: () => resolve((window as any).google.visualization),
        });
      };
      if ((window as any).google?.charts) { start(); return; }
      const script = document.createElement('script');
      script.src = 'https://www.gstatic.com/charts/loader.js';
      script.onload = start;
      script.onerror = () => reject(new Error('Google Charts failed to load'));
      document.head.appendChild(script);
    });

    return this.loading;
  }
}
