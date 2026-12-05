import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { GUEST_PRICING_UNAVAILABLE_MESSAGE } from '../../../core/booking/channel/booking-channel-guest-messages';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { PriceSummary } from './price-summary';

const PRODUCT_ID = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';

describe('PriceSummary cart rows', () => {
  let summary: PriceSummary;
  let state: BookingChannelStateService;
  let validateCartSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    validateCartSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'validateCart')
      .mockResolvedValue({ items: [], cartValid: null });
    TestBed.configureTestingModule({
      imports: [PriceSummary],
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() =>
              of({
                cabins: [
                  {
                    cabinId: 1,
                    totalPrice: 264,
                    nightlyRate: 88,
                    currency: 'USD',
                    available: true,
                    days: {},
                    dayRates: {},
                    cleaningFee: 75,
                  },
                ],
                bookingEnabled: false,
              }),
            ),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    state.channelPayload.set({
      channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: false },
      organization: { capacity_groups: [{ id: GROUP_ID, name: { default: 'Guests' } }] },
      products: [
        {
          id: PRODUCT_ID,
          name: { default: 'Black Gum Getaway' },
          capacity: { [GROUP_ID]: { min: 1, max: 2 } },
          services: [],
        },
      ],
    });
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 10));
    state.selectedProductIds.set([PRODUCT_ID]);
    state.seedOccupancy(PRODUCT_ID);
    state.changeOccupancy(PRODUCT_ID, GROUP_ID, 1);
    state.rangeConflictError.set(null);
    state.workerQuotesByCabinId.set({
      1: {
        cabinId: 1,
        totalPrice: 264,
        nightlyRate: 88,
        currency: 'USD',
        available: true,
        days: {
          '2026-12-07': 'available',
          '2026-12-08': 'available',
          '2026-12-09': 'available',
        },
        dayRates: {},
        cleaningFee: 75,
      },
    });
    state.workerQuotesByProduct.set({
      [PRODUCT_ID]: {
        cabinId: 1,
        totalPrice: 264,
        nightlyRate: 88,
        currency: 'USD',
        available: true,
        days: {},
        dayRates: {},
        cleaningFee: 75,
      },
    });

    const fixture = TestBed.createComponent(PriceSummary);
    summary = fixture.componentInstance;
  });

  afterEach(() => {
    validateCartSpy.mockRestore();
  });

  it('includes guest count when labeling each cart line', () => {
    expect(summary.lineLabelForProduct(PRODUCT_ID)).toBe('Black Gum Getaway');
    expect(summary.guestsForProduct(PRODUCT_ID)).toBe(2);
    expect(summary.formatGuestCount(summary.guestsForProduct(PRODUCT_ID))).toBe('2 guests');
  });

  it('reads worker quote dollars for each line', () => {
    expect(state.workerTotalDollars()).toBe(264);
  });

  it('shows friendly pricing error and try again without checkout', () => {
    const fixture = TestBed.createComponent(PriceSummary);
    fixture.detectChanges();

    state.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    state.quoteError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(el.textContent).not.toMatch(/BM400|schema/i);

    validateCartSpy.mockClear();
    const retry = el.querySelector('.rr-price-summary__retry') as HTMLButtonElement;
    expect(retry).toBeTruthy();
    retry.click();
    expect(validateCartSpy).toHaveBeenCalled();
  });

  it('prefers validated cart totals in cents over worker quotes', () => {
    state.validateError.set(null);
    state.cartValidateValid.set(true);
    state.validatedItems.set([
      {
        id: 'item-1',
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: { currency: 'USD', subtotal: 13200, tax: 0, total: 13200, deposit: 0 },
      },
    ]);
    expect(state.summaryTotalDollars()).toBe(132);
    expect(state.hasValidatedPricing()).toBe(true);
  });
});