import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, PLATFORM_ID } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

// decodes the JWT exp claim — an expired token shouldn't even leave the
// browser, it gets cleared and the user goes back to login
function tokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || !req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  let token: string | null;
  try {
    token = localStorage.getItem('nibo_token');
  } catch {
    // Public storefront requests must work when a WebView blocks storage.
    // Protected endpoints still require a token on the server.
    return next(req);
  }
  if (!token) {
    return next(req);
  }

  const auth = inject(AuthService);
  const router = inject(Router);

  if (tokenExpired(token)) {
    auth.logout();
    router.navigate(['/login'], { queryParams: { expired: '1' } });
    return throwError(() => new HttpErrorResponse({ status: 401, url: req.url }));
  }

  // a 401 on a request that carried a token means the session is no longer
  // valid server-side (revoked, rotated secret) — drop it and re-authenticate
  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401) {
        auth.logout();
        router.navigate(['/login'], { queryParams: { expired: '1' } });
      }
      return throwError(() => err);
    })
  );
};
