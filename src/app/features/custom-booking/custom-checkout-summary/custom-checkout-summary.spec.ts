import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { environment } from '../../../../environments/environment';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomCheckoutSummary } from './custom-checkout-summary';

describe('CustomCheckoutSummary (cart prices + guest details on one page)', () => {
  let bookingEnabled: boolean;

  beforeEach(() => {
    bookingEnabled = false;
    vi.spyOn(BookingmoodChannelClient.prototype, 'getChannel').mockRejectedValue(new Error('offline'));
    vi.spyOn(BookingmoodChannelClient.prototype, 'validateCart').mockResolvedValue({
      items: [],
      cartValid: null,
    });
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    vi.restoreAllMocks();
  });

  async function render() {
    await TestBed.configureTestingModule({
      imports: [CustomCheckoutSummary],
      providers: [
        BookingChannelStateService,
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const group = TestBed.inject(BookingStateService);
    // Keep the seeded cart: the real revalidation would drop it against an empty availability response.
    vi.spyOn(group, 'revalidateSavedCart').mockImplementation((done) => done?.());
    group.bookingEnabled.set(bookingEnabled);
    const cabin = CABIN_CONFIG.cabins[0]!;
    group.cabinSelections.set({
      [cabin.id]: { cabinId: cabin.id, arrival: new Date(2026, 11, 14), departure: new Date(2026, 11, 15) },
    });
    const fixture = TestBed.createComponent(CustomCheckoutSummary);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('shows a disabled "Booking unavailable" button when booking is off', async () => {
    const fixture = await render();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Booking unavailable');
  });

  it('has one payment action, the new three-step bar, and no review step', async () => {
    environment.bookingmoodChannelBookingEnabled = true;
    bookingEnabled = true;
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const steps = Array.from(el.querySelectorAll('.rr-booking-progress li')).map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(steps).toEqual(['1 Dates & cabins', '2 Your details', '3 Payment']);
    expect(el.querySelectorAll('button[type="submit"]').length).toBe(1);
    expect(el.textContent).toContain('Continue to secure payment');
    expect(el.textContent).not.toContain('Review booking');
    expect(el.querySelector('app-price-summary')).toBeTruthy();
    expect(el.querySelector('app-channel-guest-form')).toBeTruthy();
  });
});
