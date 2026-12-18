import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

// writer routes (add/edit products & retailers) — OPERATIONS and VIEWER are read-only
export const writerGuard: CanActivateFn = () =>
  inject(AuthService).canWrite() || inject(Router).createUrlTree(['/app/overview']);

// org-profile routes — the owner alone edits business details & buying options
export const ownerGuard: CanActivateFn = () =>
  inject(AuthService).isOwner() || inject(Router).createUrlTree(['/app/overview']);
