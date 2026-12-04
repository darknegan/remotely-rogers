import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { GUEST_PRICING_UNAVAILABLE_MESSAGE } from '../../../core/booking/channel/booking-channel-guest-messages';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { ChannelReview } from './channel-review';

describe('ChannelReview payment gate', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<ChannelReview>>;
  let component: ChannelReview;
  let state: BookingChannelStateService;
  let validateCartSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    validateCartSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'validateCart')
      .mockResolvedValue({ items: [], cartValid: null });
    TestBed.configureTestingModule({
      imports: [ChannelReview],
      providers: [
        provideRouter([]),
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    fixture = TestBed.createComponent(ChannelReview);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    validateCartSpy.mockRestore();
  });

  function paymentButton(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector(
      'button.rr-btn:not(.rr-btn--ghost)',
    ) as HTMLButtonElement | null;
  }

  it('disables Continue to secure payment while validating', () => {
    state.validating.set(true);
    fixture.detectChanges();
    expect(paymentButton()?.disabled).toBe(true);
  });

  it('disables Continue to secure payment while checkout is in progress', () => {
    state.checkingOut.set(true);
    fixture.detectChanges();
    expect(paymentButton()?.disabled).toBe(true);
  });

  it('disables payment after validate failure', () => {
    state.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    fixture.detectChanges();
    expect(paymentButton()?.disabled).toBe(true);
  });

  it('disables payment when validated rows are invalid', () => {
    state.validatedItems.set([
      {
        id: 'item-1',
        valid: false,
        availabilityMatch: true,
        occupancyMatch: false,
      },
    ]);
    state.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    fixture.detectChanges();
    expect(paymentButton()?.disabled).toBe(true);
  });

  it('keeps payment disabled when checkout is off even if validate succeeded', () => {
    state.validating.set(false);
    state.validateError.set(null);
    state.validatedItems.set([
      {
        id: 'item-1',
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: { currency: 'USD', subtotal: 13200, tax: 0, total: 13200, deposit: 0 },
      },
    ]);
    fixture.detectChanges();
    expect(state.canContinueToPayment()).toBe(false);
    expect(paymentButton()?.disabled).toBe(true);
  });

  it('pay() does not call checkout when payment is blocked', () => {
    const proceed = vi.spyOn(state, 'proceedToPayment').mockResolvedValue(undefined);
    component.pay();
    expect(proceed).not.toHaveBeenCalled();
    proceed.mockRestore();
  });
});