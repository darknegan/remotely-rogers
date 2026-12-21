import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { RESPONSE_INIT } from '@angular/core';
import { cabinBySlug } from '../content/cabin-catalog';

/** Unknown cabin slugs still render the not-found UI but return HTTP 404 when prerendered/SSR. */
export const cabinExistsGuard: CanActivateFn = (route) => {
  const slug = route.paramMap.get('slug');
  if (cabinBySlug(slug)) {
    return true;
  }
  const responseInit = inject(RESPONSE_INIT, { optional: true });
  if (responseInit) {
    responseInit.status = 404;
  }
  return true;
};