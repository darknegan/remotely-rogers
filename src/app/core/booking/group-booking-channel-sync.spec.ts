import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { buildCartKey } from './channel/booking-channel-cart-key';
import { BookingStateService } from '../../features/group-booking/booking-state.service';
import { useFrozenClock } from '../../testing/frozen-clock';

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

/**
 * These specs run real channel state, and setting dates validates the cart. `fetch` is stubbed so
 * nothing leaves the test process; only cart/validate may be asked for, never checkout, pay or cancel.
 */
function stubFetch() {
  const fetchStub = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ error: 'stubbed in spec' }), { status: 403 }),
  );
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

function expectOnlyValidateCalls(fetchStub: ReturnType<typeof stubFetch>): void {
  for (const [input] of fetchStub.mock.calls) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    expect(url).toMatch(/\/cart\/validate$/);
  }
}

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('syncChannelFromGroupBooking', () => {
  let group: BookingStateService;
  let channel: BookingChannelStateService;
  let fetchStub: ReturnType<typeof stubFetch>;
  let fetchAvailability: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchStub = stubFetch();
    fetchAvailability = vi.fn(() => of({ cabins: [sampleQuote(1)], bookingEnabled: false }));
    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        BookingChannelStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    group = TestBed.inject(BookingStateService);
    channel = TestBed.inject(BookingChannelStateService);
  });

  afterEach(() => {
    expectOnlyValidateCalls(fetchStub);
    vi.unstubAllGlobals();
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

  describe('cabins with different stays', () => {
    function seedTwoStays(): void {
      channel.channelPayload.set(channelPayload());
      group.guestCount.set(4);
      group.cabinGuestCounts.set({ 1: 2, 2: 2 });
      group.availabilityMap.set({ 1: sampleQuote(1), 2: sampleQuote(2) });
      group.replaceCabinSelections({
        1: {
          cabinId: 1,
          arrival: parseDateKey('2026-12-10'),
          departure: parseDateKey('2026-12-14'),
        },
        2: {
          cabinId: 2,
          arrival: parseDateKey('2026-12-11'),
          departure: parseDateKey('2026-12-13'),
        },
      });
    }

    it('sends each cabin its own interval, not the first cabin\'s dates', () => {
      seedTwoStays();

      expect(syncChannelFromGroupBooking(channel, group)).toBe(true);

      expect(
        channel.buildCartItems().map((item) => [item.product_id, item.interval]),
      ).toEqual([
        [BOOKINGMOOD_PRODUCT_IDS[1], { start: '2026-12-10', end: '2026-12-14' }],
        [BOOKINGMOOD_PRODUCT_IDS[2], { start: '2026-12-11', end: '2026-12-13' }],
      ]);
    });

    it('asks the Worker for no shared-range quote on the first sync, which would narrow the other cabin\'s days', () => {
      seedTwoStays();
      const wide = (cabinId: number): CabinAvailability => ({
        ...sampleQuote(cabinId),
        days: { '2026-12-12': 'available', '2026-12-13': 'available', '2026-12-17': 'available' },
      });
      channel.workerQuotesByCabinId.set({ 1: wide(1), 2: wide(2) });
      fetchAvailability.mockClear();

      expect(syncChannelFromGroupBooking(channel, group)).toBe(true);

      expect(fetchAvailability).not.toHaveBeenCalled();
      expect(channel.workerQuotesByCabinId()[2]!.days['2026-12-17']).toBe('available');
    });

    it('gives the cart key a different value when only one cabin\'s stay changes', () => {
      seedTwoStays();
      syncChannelFromGroupBooking(channel, group);
      const before = buildCartKey(channel.buildCartItems());

      group.replaceCabinSelections({
        ...group.cabinSelections(),
        2: {
          cabinId: 2,
          arrival: parseDateKey('2026-12-11'),
          departure: parseDateKey('2026-12-14'),
        },
      });
      syncChannelFromGroupBooking(channel, group);

      expect(buildCartKey(channel.buildCartItems())).not.toBe(before);
    });

    it('holds each cabin to its own minimum stay, not the largest one in the cart', () => {
      seedTwoStays();
      // Cabin 1 (first, 4 nights) has no minimum; cabin 2 needs 3 nights.
      channel.workerQuotesByCabinId.set({
        1: { ...sampleQuote(1), minNights: 1 },
        2: { ...sampleQuote(2), minNights: 3 },
      });
      group.replaceCabinSelections({
        1: {
          cabinId: 1,
          arrival: parseDateKey('2026-12-10'),
          departure: parseDateKey('2026-12-11'), // 1 night: fine for cabin 1
        },
        2: {
          cabinId: 2,
          arrival: parseDateKey('2026-12-11'),
          departure: parseDateKey('2026-12-14'), // 3 nights: meets cabin 2's minimum
        },
      });

      syncChannelFromGroupBooking(channel, group);
      expect(channel.minStayError()).toBeNull();

      group.replaceCabinSelections({
        ...group.cabinSelections(),
        2: {
          cabinId: 2,
          arrival: parseDateKey('2026-12-11'),
          departure: parseDateKey('2026-12-13'), // 2 nights: short for cabin 2
        },
      });
      syncChannelFromGroupBooking(channel, group);
      expect(channel.minStayError()).toBe('Minimum stay is 3 nights.');
    });

    it('falls back to the shared range once the guest picks new shared dates', () => {
      seedTwoStays();
      syncChannelFromGroupBooking(channel, group);

      channel.setDates(parseDateKey('2026-12-20'), parseDateKey('2026-12-22'));

      expect(channel.buildCartItems().map((item) => item.interval)).toEqual([
        { start: '2026-12-20', end: '2026-12-22' },
        { start: '2026-12-20', end: '2026-12-22' },
      ]);
    });
  });
});

describe('syncGroupFromChannelBooking', () => {
  let group: BookingStateService;
  let channel: BookingChannelStateService;
  let fetchStub: ReturnType<typeof stubFetch>;

  beforeEach(() => {
    fetchStub = stubFetch();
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

  afterEach(() => {
    expectOnlyValidateCalls(fetchStub);
    vi.unstubAllGlobals();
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

  describe('cabins with different stays', () => {
    function seedTwoStays(): void {
      channel.channelPayload.set(channelPayload());
      group.guestCount.set(4);
      group.cabinGuestCounts.set({ 1: 2, 2: 2 });
      group.availabilityMap.set({ 1: sampleQuote(1), 2: sampleQuote(2) });
      group.replaceCabinSelections({
        1: {
          cabinId: 1,
          arrival: parseDateKey('2026-12-10'),
          departure: parseDateKey('2026-12-14'),
        },
        2: {
          cabinId: 2,
          arrival: parseDateKey('2026-12-11'),
          departure: parseDateKey('2026-12-13'),
        },
      });
    }

    const stays = () =>
      Object.values(group.cabinSelections()).map((s) => [
        s.cabinId,
        toDateKey(s.arrival),
        toDateKey(s.departure),
      ]);

    it('keeps every cabin\'s own stay through the round trip (Edit dates & cabins, then Continue)', () => {
      seedTwoStays();
      const before = stays();

      syncChannelFromGroupBooking(channel, group);
      // Back on the picker the group cart is rebuilt from the channel when Continue is pressed.
      expect(syncGroupFromChannelBooking(channel, group)).toBe(true);

      expect(stays()).toEqual(before);
      expect(stays()).toEqual([
        [1, '2026-12-10', '2026-12-14'],
        [2, '2026-12-11', '2026-12-13'],
      ]);
    });

    it('gives a cabin added in the picker the shared range and leaves the others alone', () => {
      seedTwoStays();
      syncChannelFromGroupBooking(channel, group);

      channel.selectedProductIds.update((ids) => [...ids, BOOKINGMOOD_PRODUCT_IDS[3]!]);
      syncGroupFromChannelBooking(channel, group);

      expect(stays()).toEqual([
        [1, '2026-12-10', '2026-12-14'],
        [2, '2026-12-11', '2026-12-13'],
        [3, '2026-12-10', '2026-12-14'],
      ]);
    });

    it('still gives every cabin the shared range when no cabin has its own stay', () => {
      channel.channelPayload.set(channelPayload());
      channel.setDates(parseDateKey('2026-12-20'), parseDateKey('2026-12-22'));
      channel.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!, BOOKINGMOOD_PRODUCT_IDS[2]!]);

      syncGroupFromChannelBooking(channel, group);

      expect(stays()).toEqual([
        [1, '2026-12-20', '2026-12-22'],
        [2, '2026-12-20', '2026-12-22'],
      ]);
    });
  });
});
