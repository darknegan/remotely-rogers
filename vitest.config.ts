import { defineConfig } from 'vitest/config';

/**
 * Config for `vitest run workers/booking-calendar/src` (the Worker suite). The Angular app's specs
 * run through `ng test` and do not read this file; they register their own guard in angular.json.
 */
export default defineConfig({
  test: {
    setupFiles: ['workers/booking-calendar/src/test-network-guard.ts'],
  },
});
