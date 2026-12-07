/**
 * Unit-test setup for the Angular app: no spec may reach the network (see
 * `test-network-guard-core.ts` for what is covered and how a spec fails). A spec that needs a
 * response stubs the call itself: `stubChannelFetch()` from `app/testing/stub-network`, a spy on
 * `BookingmoodChannelClient`, a fake `BookingApiService` or `provideHttpClientTesting()`.
 */
import { TestBed } from '@angular/core/testing';

import { installNetworkGuard } from './test-network-guard-core';

installNetworkGuard({ beforeFailing: () => TestBed.resetTestingModule() });
