import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { delay } from 'rxjs/operators';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { blackGumDec2026WorkerQuote } from '../booking-calendar/black-gum-dec-2026.worker-fixture';
import { stubChannelFetch } from '../../../testing/stub-network';
import { CustomGroupBooking } from './custom-group-booking';

const CHANNEL_PAYLOAD = {
  channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: false },
  organization: { capacity_groups: [] },
  products: [{ id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65', name: { default: 'Black Gum Getaway' } }],
  availability: [],
};

describe('CustomGroupBooking initial load', () => {
  // Anything that slips past the spies below is refused, not left hanging.
  stubChannelFetch();

  let state: BookingChannelStateService;
  let fixture: ComponentFixture<CustomGroupBooking>;
  const originalUseCustom = environment.useCustomBookingComponents;

  beforeEach(async () => {
    environment.useCustomBookingComponents = true;

    await TestBed.configureTestingModule({
      imports: [CustomGroupBooking],
      providers: [
        BookingChannelStateService,
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() =>
              of({ cabins: [blackGumDec2026WorkerQuote()], bookingEnabled: false }).pipe(delay(120)),
            ),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    environment.useCustomBookingComponents = originalUseCustom;
    vi.restoreAllMocks();
  });

  it('keeps mock-13 skeleton visible until channel and Worker data both resolve', async () => {
    let resolveChannel: ((value: typeof CHANNEL_PAYLOAD) => void) | undefined;
    const channelPromise = new Promise<typeof CHANNEL_PAYLOAD>((resolve) => {
      resolveChannel = resolve;
    });

    vi.spyOn(BookingmoodChannelClient.prototype, 'getChannel').mockReturnValue(channelPromise);
    // The channel's own availability answers at once with no events. The page then waits only on the
    // channel payload (held above) and the Worker quote (delayed), as the spec intends.
    const getAvailability = vi
      .spyOn(BookingmoodChannelClient.prototype, 'getAvailability')
      .mockResolvedValue([]);

    state = TestBed.inject(BookingChannelStateService);
    fixture = TestBed.createComponent(CustomGroupBooking);
    fixture.detectChanges();

    expect(state.showInitialPageSkeleton()).toBe(true);
    expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-booking-calendar')).toBeFalsy();

    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeTruthy();
    }

    resolveChannel?.(CHANNEL_PAYLOAD);
    await fixture.whenStable();
    fixture.detectChanges();

    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeTruthy();
    }

    await vi.waitFor(
      () => {
        fixture.detectChanges();
        expect(state.showInitialPageSkeleton()).toBe(false);
      },
      { timeout: 3000 },
    );

    expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('app-booking-calendar')).toBeTruthy();
    expect(getAvailability).toHaveBeenCalled();
  });
});