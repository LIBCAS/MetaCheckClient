import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { KeycloakAuthService } from './keycloak-auth.service';

export const bearerInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(KeycloakAuthService);
  if (!auth.isApiUrl(request.url)) return next(request);
  if (['GET', 'HEAD'].includes(request.method) && auth.isPublicApiUrl(request.url)) {
    return next(request.clone({ withCredentials: false, headers: request.headers.delete('Authorization') }));
  }
  return from(auth.accessToken()).pipe(
    switchMap(token => next(request.clone({ withCredentials: false,
      setHeaders: { Authorization: 'Bearer ' + token } }))),
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) auth.clear();
        if (error.status === 403) auth.denyAccess();
      }
      // No automatic request replay, including mutations and provider outages.
      return throwError(() => error);
    }),
  );
};
