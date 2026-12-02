import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AIRBNB_CALENDAR_QUERY_HASH,
  DEFAULT_AIRBNB_PREVIEW_UPSTREAM,
  airbnbStatusesForCabin,
  mapAirbnbDaysToStatuses,
  monthSpan,
  windowNightsFromCurrentMonth,
} from './airbnb-preview';
import { buildAvailabilityResponse } from './availability';
import { BookingWorkerEnv, isBookingWriteEnabled, parseAirbnbListingMap } from './booking-config';
import type { BookingmoodClient } from './bookingmood-client';
import { listProductsMinStayMock } from './test-min-stay-mocks';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { eachNight, parseDateKey, toDateKey } from '../../../src/app/core/utils/date-utils';

const BLACK_GUM_LISTING = '1522512039110168394';
const PRODUCT = '11111111-1111-4111-8111-111111111111';

/** Trimmed from a live PdpAvailabilityCalendar response for Black Gum (Nov 2026). */
const FIXTURE = {
  data: {
    merlin: {
      pdpAvailabilityCalendar: {
        __typename: 'MerlinPdpAvailabilityCalendar',
        calendarMonths: [
          {
            __typename: 'MerlinCalendarMonth',
            month: 11,
            year: 2026,
            days: [
              day('2026-11-07', false, false, false, 2),
              day('2026-11-08', true, true, false, 1),
              day('2026-11-09', true, true, true, 1),
              day('2026-11-10', true, true, true, 1),
              day('2026-11-11', true, true, true, 1),
              day('2026-11-12', true, true, true, 1),
              day('2026-11-13', false, false, true, 2),
              day('2026-11-14', false, false, false, 2),
              day('2026-11-15', false, false, false, 1),
              day('2026-11-16', true, true, false, 1),
            ],
          },
        ],
      },
    },
  },
};

function day(
  calendarDate: string,
  available: boolean,
  availableForCheckin: boolean,
  availableForCheckout: boolean,
  minNights: number,
) {
  return {
    __typename: 'MerlinCalendarDay',
    calendarDate,
    available,
    availableForCheckin,
    availableForCheckout,
    minNights,
    maxNights: 365,
    bookable: null,
    price: { __typename: 'MerlinCalendarDayPrice', localPriceFormatted: null },
  };
}

function previewEnv(overrides: Partial<BookingWorkerEnv> = {}): BookingWorkerEnv {
  return {
    ASSETS: {} as Fetcher,
    AIRBNB_PREVIEW_ENABLED: 'true',
    AIRBNB_LISTING_MAP: JSON.stringify({ 1: BLACK_GUM_LISTING }),
    AIRBNB_WEB_API_KEY: 'test-web-key',
    ...overrides,
  };
}

function bookingmoodClient(): BookingmoodClient {
  return {
    listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
    getAvailability: vi.fn().mockResolvedValue([]),
    search: vi.fn().mockResolvedValue([]),
    listCapacityGroups: vi.fn().mockResolvedValue([]),
    cartValidate: vi.fn(),
  } as unknown as BookingmoodClient;
}

function stubFetch(response: Response | (() => Response)) {
  const fetchMock = vi.fn(async () =>
    typeof response === 'function' ? response() : response.clone(),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const DEC_2026_FIXTURE = {
  data: {
    merlin: {
      pdpAvailabilityCalendar: {
        calendarMonths: [
          {
            month: 12,
            year: 2026,
            days: [
              day('2026-12-01', true, true, true, 1),
              day('2026-12-02', true, true, true, 1),
              day('2026-12-03', true, true, true, 1),
            ],
          },
        ],
      },
    },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('parseAirbnbListingMap', () => {
  it('keeps numeric listing ids only', () => {
    expect(
      parseAirbnbListingMap(
        JSON.stringify({ 1: BLACK_GUM_LISTING, 2: 'not-a-listing', 3: 42, x: '123', 4: '' }),
      ),
    ).toEqual({ 1: BLACK_GUM_LISTING, 3: '42' });
    expect(parseAirbnbListingMap('{bad json')).toEqual({});
    expect(parseAirbnbListingMap(undefined)).toEqual({});
  });
});

describe('mapAirbnbDaysToStatuses', () => {
  it('maps available/unavailable and leaves nights outside the response unknown', () => {
    const nights = eachNight(parseDateKey('2026-11-05'), parseDateKey('2026-11-10'));
    const days = FIXTURE.data.merlin.pdpAvailabilityCalendar.calendarMonths[0].days;

    expect(mapAirbnbDaysToStatuses(days, nights)).toEqual({
      '2026-11-05': 'unknown',
      '2026-11-06': 'unknown',
      '2026-11-07': 'blocked',
      '2026-11-08': 'available',
      '2026-11-09': 'available',
    });
  });
});

describe('windowNightsFromCurrentMonth', () => {
  it('drops nights before the 1st of the current month (Dec 2026)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00.000Z'));

    const windowNights = eachNight(parseDateKey('2026-11-30'), parseDateKey('2026-12-05'));
    expect(windowNightsFromCurrentMonth(windowNights).map((d) => toDateKey(d))).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]);
  });
});

describe('airbnbStatusesForCabin month clamp', () => {
  it('requests December only and leaves November nights unknown on Dec 2', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00.000Z'));

    const fetchMock = stubFetch(Response.json(DEC_2026_FIXTURE));
    const windowNights = eachNight(parseDateKey('2026-11-30'), parseDateKey('2026-12-05'));

    const statuses = await airbnbStatusesForCabin(previewEnv(), 1, windowNights);
    expect(statuses).not.toBeNull();
    expect(statuses!['2026-11-30']).toBe('unknown');
    expect(statuses!['2026-12-02']).toBe('available');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0]?.[0]);
    const variables = JSON.parse(new URL(url).searchParams.get('variables')!);
    expect(variables.request).toMatchObject({ year: 2026, month: 12, count: 1 });
  });
});

describe('monthSpan', () => {
  it('covers every month the window touches, capped at 12', () => {
    expect(monthSpan(eachNight(parseDateKey('2026-11-28'), parseDateKey('2027-01-03')))).toEqual({
      year: 2026,
      month: 11,
      count: 3,
    });
    expect(
      monthSpan(eachNight(parseDateKey('2026-01-01'), parseDateKey('2027-06-01'))).count,
    ).toBe(12);
  });
});

describe('buildAvailabilityResponse with the Airbnb preview', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-08T12:00:00.000Z'));
  });

  it('logs availability_airbnb_preview_path when the preview branch answers', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch(Response.json(FIXTURE));

    await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );

    expect(warn).toHaveBeenCalledWith('availability_airbnb_preview_path', {
      arrival: '2026-11-09',
      departure: '2026-11-12',
    });
    warn.mockRestore();
  });

  it('sends the web key header and persisted query to the default upstream', async () => {
    const fetchMock = stubFetch(Response.json(FIXTURE));

    await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { cf?: unknown }];
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(DEFAULT_AIRBNB_PREVIEW_UPSTREAM);
    expect(parsed.searchParams.get('operationName')).toBe('PdpAvailabilityCalendar');
    expect(parsed.searchParams.get('currency')).toBe('USD');
    expect(JSON.parse(parsed.searchParams.get('variables')!)).toEqual({
      request: { listingId: BLACK_GUM_LISTING, count: 1, year: 2026, month: 11 },
    });
    expect(JSON.parse(parsed.searchParams.get('extensions')!)).toEqual({
      persistedQuery: { version: 1, sha256Hash: AIRBNB_CALENDAR_QUERY_HASH },
    });
    expect((init.headers as Record<string, string>)['X-Airbnb-Api-Key']).toBe('test-web-key');
    expect(init.cf).toEqual({ cacheTtl: 300 });
  });

  it('uses AIRBNB_PREVIEW_UPSTREAM when set', async () => {
    const fetchMock = stubFetch(Response.json(FIXTURE));
    const direct = `https://www.airbnb.com/api/v3/PdpAvailabilityCalendar/${AIRBNB_CALENDAR_QUERY_HASH}`;

    await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv({ AIRBNB_PREVIEW_UPSTREAM: direct }),
      'https://example.com',
    );

    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(new RegExp(`^${direct}\\?`));
  });

  it('paints days, computes stay availability, and marks unmapped cabins unconfigured', async () => {
    stubFetch(Response.json(FIXTURE));

    const open = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );
    const blackGum = open.cabins.find((c) => c.cabinId === 1)!;

    expect(blackGum.availabilityState).toBe('ok');
    expect(blackGum.available).toBe(true);
    expect(blackGum.totalPrice).toBe(0);
    expect(blackGum.days).toEqual({
      '2026-11-07': 'blocked',
      '2026-11-08': 'available',
      '2026-11-09': 'available',
      '2026-11-10': 'available',
      '2026-11-11': 'available',
      '2026-11-12': 'available',
      '2026-11-13': 'blocked',
    });
    expect(open.cabins.find((c) => c.cabinId === 2)?.availabilityState).toBe('unconfigured');

    const overlapping = await buildAvailabilityResponse(
      { arrival: '2026-11-11', departure: '2026-11-14', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );
    expect(overlapping.cabins.find((c) => c.cabinId === 1)?.available).toBe(false);
  });

  it('marks a cabin error on non-200 or malformed upstream responses', async () => {
    stubFetch(new Response('{"error":"invalid_key"}', { status: 400 }));
    const rejected = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );
    expect(rejected.cabins.find((c) => c.cabinId === 1)).toMatchObject({
      availabilityState: 'error',
      available: false,
    });

    stubFetch(() => new Response('<html>not json</html>', { status: 200 }));
    const malformed = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv(),
      'https://example.com',
    );
    const cabin = malformed.cabins.find((c) => c.cabinId === 1)!;
    expect(cabin.availabilityState).toBe('error');
    expect(Object.values(cabin.days).every((status) => status === 'unknown')).toBe(true);
  });

  it('marks a cabin error when the web key is missing', async () => {
    const fetchMock = stubFetch(Response.json(FIXTURE));
    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      bookingmoodClient(),
      previewEnv({ AIRBNB_WEB_API_KEY: '' }),
      'https://example.com',
    );

    expect(result.cabins.find((c) => c.cabinId === 1)?.availabilityState).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('takes precedence over a configured Bookingmood account and disables booking', async () => {
    stubFetch(Response.json(FIXTURE));
    const client = bookingmoodClient();
    const env = previewEnv({
      BOOKINGMOOD_API_KEY: 'test',
      BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      BOOKINGMOOD_BOOKING_ENABLED: 'true',
    });

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      client,
      env,
      'https://example.com',
    );

    expect(result.bookingEnabled).toBe(false);
    expect(isBookingWriteEnabled(env)).toBe(false);
    expect(result.cabins.find((c) => c.cabinId === 1)?.days['2026-11-13']).toBe('blocked');
    expect(client.getAvailability).not.toHaveBeenCalled();
    expect(client.search).not.toHaveBeenCalled();
  });

  it('keeps Bookingmood checkout data and closes nights Airbnb marks unavailable', async () => {
    const fetchMock = stubFetch(Response.json(FIXTURE));
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-11-01T00:00', end: '2026-11-13T00:00', status: 'available' },
            { start: '2026-11-13T00:00', end: '2026-11-14T00:00', status: 'booked' },
            { start: '2026-11-14T00:00', end: '2026-12-01T00:00', status: 'available' },
          ],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      client,
      previewEnv({
        AIRBNB_PREVIEW_ENABLED: 'false',
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      }),
      'https://example.com',
    );

    const blackGum = result.cabins.find((cabin) => cabin.cabinId === 1)!;
    expect(client.getAvailability).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalled();
    expect(result.bookingEnabled).toBe(false);
    expect(blackGum.days['2026-11-07']).toBe('blocked');
    expect(blackGum.days['2026-11-09']).toBe('available');
    expect(blackGum.days['2026-11-13']).toBe('booked');
    expect(blackGum.available).toBe(true);
  });
});
