import { Component, Input } from '@angular/core';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-storefront-header',
  standalone: true,
  imports: [RouterModule],
  template: `
    <header class="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-line">
      <div class="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
        <!-- Left: Logo & Direct Store Context -->
        <div class="flex items-center gap-6">
          <a class="flex items-center gap-1.5 text-ink group" routerLink="/">
            <span class="text-xl font-extrabold tracking-tighter">NIBO</span>
            <span class="w-1.5 h-1.5 rounded-full bg-brand"></span>
          </a>
          <div class="hidden sm:flex items-center gap-2 pl-4 border-l border-line text-xs text-ink-2">
            <span class="text-ink-3">/</span>
            <span class="font-medium text-ink">{{ username }}</span>
          </div>
        </div>

        <!-- Center Minimal Nav -->
        <nav class="hidden md:flex items-center gap-8 text-sm">
          <a class="text-ink-2 hover:text-ink transition-colors" routerLink="/login">Discover</a>
          <a class="text-brand font-semibold transition-colors" href="javascript:void(0)">Storefronts</a>
        </nav>
      </div>
    </header>
  `,
})
export class StorefrontHeaderComponent {
  @Input() username = '';
}
