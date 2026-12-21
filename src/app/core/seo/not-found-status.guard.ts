import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { RESPONSE_INIT } from '@angular/core';

export const notFoundStatusGuard: CanActivateFn = () => {
  const responseInit = inject(RESPONSE_INIT, { optional: true });
  if (responseInit) {
    responseInit.status = 404;
  }
  return true;
};