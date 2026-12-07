import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { BookingApiService } from '../../core/services/booking-api.service';
import { CabinAvailability } from '../../core/models/booking.models';
import {
  formatDateRangeLabel,
  parseDateKey,
  toDateKey,
} from '../../core/utils/date-utils';
import { BookingChannelStateService } from './channel/booking-channel-state.service';
import { BookingmoodChannelPayload } from './channel/bookingmood-channel.types';
import { syncChannelFromGroupBooking, syncGroupFromChannelBooking } from './group-booking-channel-sync';
import { BOOKINGMOOD_PRODUCT_IDS } from './bookingmood-products';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';

function channelPayload(): BookingmoodChannelPayload {
  return {
    channel: { id: 'test', bookable: false },
    organization: { capacity_groups: [{ id: GROUP_ID, name: { default: 'Guests' } }] },
    products: [
      {
        id: BOOKINGMOOD_PRODUCT_IDS[1],
        name: { default: 'Black Gum' },
        capacity: { [GROUP_ID]: { min: 1, max: 4 } },
        services: [],
      },
    ],
  };
}
import { BookingStateService } from '../../features/group-booking/booking-state.service';

function sampleQuote(cabinId: number): CabinAvailability {
  return {
    cabinId,
    nightlyRate: 120,
    totalPrice: 240,
    currency: 'USD',
    available: true,
    days: {},
    dayRates: {},
    cleaningFee: 0,
    availabilityState: 'ok',
    bookingUrl: 'https://example.com/cabins/test',
  };
}

describe('syncChannelFromGroupBooking', () => {
  let group: BookingStateService;
  let channel: BookingChannelStateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        BookingChannelStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [sampleQuote(1)], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    group = TestBed.inject(BookingStateService);
    channel = TestBed.inject(BookingChannelStateService);
  });

  it('copies legacy cart cabins, dates, and guest count into channel state', () => {
    channel.channelPayload.set(channelPayload());
    group.guestCount.set(3);
    group.availabilityMap.set({ 1: sampleQuote(1) });
    group.replaceCabinSelections({
      1: {
        cabinId: 1,
        arrival: parseDateKey('2026-12-07'),
        departure: parseDateKey('2026-12-09'),
      },
    });

    expect(syncChannelFromGroupBooking(channel, group)).toBe(true);
    expect(channel.nights()).toBe(2);
    expect(channel.selectedProductIds().length).toBe(1);
    expect(channel.totalGuestsForProduct(channel.selectedProductIds()[0])).toBe(3);
  });

  it('uses the per-cabin guest count instead of the cart-wide total', () => {
    channel.channelPayload.set(channelPayload());
    group.guestCount.set(4);
    group.cabinGuestCounts.set({ 1: 2 });
    group.availabilityMap.set({ 1: sampleQuote(1) });
    group.replaceCabinSelections({
      1: {
        cabinId: 1,
        arrival: parseDateKey('2026-12-07'),
        departure: parseDateKey('2026-12-09'),
      },
    });

    expect(syncChannelFromGroupBooking(channel, group)).toBe(true);
    expect(channel.totalGuestsForProduct(channel.selectedProductIds()[0])).toBe(2);
  });
});

describe('syncGroupFromChannelBooking', () => {
  let group: BookingStateService;
  let channel: BookingChannelStateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        BookingChannelStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [sampleQuote(1)], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    group = TestBed.inject(BookingStateService);
    channel = TestBed.inject(BookingChannelStateService);
  });

  it('stores per-cabin guest counts from channel occupancy', () => {
    channel.channelPayload.set(channelPayload());
    channel.setDates(parseDateKey('2026-12-07'), parseDateKey('2026-12-09'));
    channel.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]]);
    channel.seedOccupancy(BOOKINGMOOD_PRODUCT_IDS[1]);
    channel.changeOccupancy(BOOKINGMOOD_PRODUCT_IDS[1], GROUP_ID, 1);
    group.availabilityMap.set({ 1: sampleQuote(1) });

    expect(syncGroupFromChannelBooking(channel, group)).toBe(true);
    expect(group.cabinGuestCounts()[1]).toBe(2);
    expect(group.cartItems()[0].guests).toBe(2);
    expect(group.guestCount()).toBe(2);
  });

  it('clears a first-click placeholder so a later backward click keeps checkout', () => {
    const days: CabinAvailability['days'] = {
      '2026-12-08': 'available',
      '2026-12-09': 'available',
      '2026-12-10': 'available',
      '2026-12-11': 'available',
    };
    const quote1 = sampleQuote(1);
    quote1.minNights = 1;
    quote1.nightlyRate = 120;
    quote1.cleaningFee = 0;
    quote1.days = { ...days };
    const quote2 = sampleQuote(2);
    quote2.minNights = 1;
    quote2.nightlyRate = 120;
    quote2.cleaningFee = 0;
    quote2.days = { ...days };
    group.availabilityMap.set({ 1: quote1, 2: quote2 });

    group.selectCell(1, parseDateKey('2026-12-10'));
    expect(toDateKey(group.getCabinSelection(1)!.departure)).toBe('2026-12-11');

    channel.channelPayload.set(channelPayload());
    channel.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-11'));
    channel.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]]);

    expect(syncGroupFromChannelBooking(channel, group)).toBe(true);
    expect(toDateKey(group.getCabinSelection(1)!.arrival)).toBe('2026-12-10');
    expect(toDateKey(group.getCabinSelection(1)!.departure)).toBe('2026-12-11');

    group.selectCell(2, parseDateKey('2026-12-10'));
    group.selectCell(1, parseDateKey('2026-12-08'));

    const cabin1 = group.getCabinSelection(1);
    expect(toDateKey(cabin1!.arrival)).toBe('2026-12-08');
    expect(toDateKey(cabin1!.departure)).toBe('2026-12-11');
    expect(group.cartItems().find((item) => item.cabin.id === 1)?.nights).toBe(3);
    expect(group.cartItems().find((item) => item.cabin.id === 1)?.totalPrice).toBe(360);
    expect(formatDateRangeLabel(cabin1!.arrival, cabin1!.departure)).toBe(
      'Dec 8 – Dec 11 (3 nights)',
    );
  });
});
