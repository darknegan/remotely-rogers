import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import {
  AvailabilityState,
  CabinAvailability,
} from '../../../src/app/core/models/booking.models';
import { addDays, eachNight, parseDateKey, toDateKey } from '../../../src/app/core/utils/date-utils';
import {
  allowlistedProductIds,
  BookingWorkerEnv,
  hasBookingmoodApiKey,
  isBookingWriteEnabled,
  resolveCabinProducts,
} from './booking-config';
import {
  applySearchPricing,
  applySubtotalCentsPricing,
  quoteStaySubtotalsViaCartValidate,
} from './availability-pricing';
import { occupancyForSearch, resolveOccupancyForAdults } from './bookingmood-occupancy';
import { BookingmoodClient } from './bookingmood-client';
import {
  isStayAvailable,
  mapAvailabilityRowsToDays,
} from './bookingmood-interval-map';
import { mapPublicProducts } from './public-product-dto';
import { assertAdultsAllowed } from './guest-adults';
import { BOOKINGMOOD_MIN_STAY_FLOOR } from './product-min-stay';
import {
  enforceMinimumStayForQuoteWhenVerified,
  minStayRulesForCabin,
} from './min-stay';
import { assertValidStayDateRange } from './booking-date-validation';
import { HttpError } from './bookingmood-client';

export interface AvailabilityRequest {
  arrival: string;
  departure: string;
  adults: number;
}

const PRODUCT_SELECT =
  'id,name,description,timezone,currency,images,rent_pricing_definition,deposit,fee';

export async function buildAvailabilityResponse(
  request: AvailabilityRequest,
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  origin: string,
): Promise<{ cabins: CabinAvailability[]; bookingEnabled: boolean; minStayVerified: boolean }> {
  if (!request.arrival?.trim() || !request.departure?.trim()) {
    throw new HttpError(400, 'Arrival and departure are required.');
  }

  assertValidStayDateRange(request.arrival.trim(), request.departure.trim());
  const arrival = parseDateKey(request.arrival.trim());
  const departure = parseDateKey(request.departure.trim());

  await assertAdultsAllowed(request.adults, client, env);

  const nights = eachNight(arrival, departure);
  const windowStart = addDays(arrival, -2);
  const windowEnd = addDays(departure, 2);
  const windowNights = eachNight(windowStart, windowEnd);

  const products = resolveCabinProducts(env);
  const allowlisted = allowlistedProductIds(env);

  if (!hasBookingmoodApiKey(env) || allowlisted.length === 0) {
    return {
      minStayVerified: false,
      bookingEnabled: false,
      cabins: products.map((cabin) =>
        unavailableCabin(cabin.cabinId, windowNights, origin, cabin.slug, 'unconfigured'),
      ),
    };
  }

  const { minStayVerified } = await enforceMinimumStayForQuoteWhenVerified(
    client,
    env,
    request.arrival,
    request.departure,
    allowlisted,
  );

  // Minimum stay at the quote's arrival and, so a stay that starts later in the window is not held
  // to the first arrival's rule, at a check-in on each night. One read of the product's
  // price-calendar entries serves both.
  const minNightsByCabin = new Map<number, number>();
  const minNightsByArrival = new Map<number, Map<string, number>>();
  const nightKeys = nights.map((night) => toDateKey(night));
  let cabinMinStayVerified = true;
  await Promise.all(
    products.map(async (cabin) => {
      if (!cabin.productId) {
        return;
      }
      const rules = await minStayRulesForCabin(
        client,
        env,
        cabin.cabinId,
        request.arrival,
        nightKeys,
      );
      minNightsByCabin.set(cabin.cabinId, rules.minNights);
      minNightsByArrival.set(cabin.cabinId, rules.byArrival);
      if (!rules.verified) {
        cabinMinStayVerified = false;
      }
    }),
  );

  let rows: Awaited<ReturnType<BookingmoodClient['getAvailability']>> = [];
  let availabilityError = false;

  try {
    rows = await client.getAvailability({ productIds: allowlisted, performSync: true });
  } catch (error) {
    availabilityError = true;
    console.error('bookingmood_availability_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }

  let searchResults: Awaited<ReturnType<BookingmoodClient['search']>> = [];
  const cartOccupancy = await resolveOccupancyForAdults(client, env, request.adults);
  const searchOccupancy = occupancyForSearch();
  if (nights.length > 0 && !availabilityError) {
    try {
      searchResults = await client.search({
        interval: { start: toDateKey(arrival), end: toDateKey(departure) },
        productIds: allowlisted,
        occupancy: searchOccupancy,
      });
    } catch (error) {
      console.error('bookingmood_search_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const cabinsWithoutPrice: Array<{ cabinId: number; productId: string }> = [];
  let searchUnmatchedStayAvailableCount = 0;

  const cabins = products.map((cabin) => {
    if (!cabin.productId) {
      return unavailableCabin(cabin.cabinId, windowNights, origin, cabin.slug, 'unconfigured');
    }

    if (availabilityError) {
      return unavailableCabin(cabin.cabinId, windowNights, origin, cabin.slug, 'error');
    }

    const days = mapAvailabilityRowsToDays(rows, cabin.productId, windowNights);
    const stayAvailable = isStayAvailable(days, request.arrival, request.departure);
    const search = searchResults.find((item) => item.productId === cabin.productId);
    if (stayAvailable && cabin.productId && (!search || !search.productId)) {
      searchUnmatchedStayAvailableCount += 1;
    }
    if (
      search &&
      !search.price &&
      Object.keys(cartOccupancy).length > 0 &&
      stayAvailable
    ) {
      console.info('bookingmood_search_no_price', {
        productId: cabin.productId,
        match: search.match,
        occupancyMatches: search.occupancyMatches,
      });
    }

    const searchPricing = applySearchPricing(search, arrival, departure);
    let nightlyRate = searchPricing.nightlyRate;
    let totalPrice = searchPricing.totalPrice;
    let dayRates = searchPricing.dayRates;

    if (stayAvailable && nightlyRate <= 0 && cabin.productId) {
      cabinsWithoutPrice.push({ cabinId: cabin.cabinId, productId: cabin.productId });
    }

    const currency = 'USD';
    const cabinMinNights =
      minNightsByCabin.get(cabin.cabinId) ?? BOOKINGMOOD_MIN_STAY_FLOOR;
    const enrichedDayRates: CabinAvailability['dayRates'] = { ...dayRates };
    for (const night of nights) {
      const key = toDateKey(night);
      enrichedDayRates[key] = {
        price: enrichedDayRates[key]?.price ?? nightlyRate,
        minStay: minNightsByArrival.get(cabin.cabinId)?.get(key) ?? cabinMinNights,
      };
    }

    return {
      cabinId: cabin.cabinId,
      nightlyRate,
      totalPrice,
      currency,
      available: stayAvailable,
      days,
      dayRates: enrichedDayRates,
      minNights: cabinMinNights,
      cleaningFee: 0,
      availabilityState: 'ok' satisfies AvailabilityState,
      bookingUrl: `${origin}/cabins/${cabin.slug}`,
    } satisfies CabinAvailability;
  });

  if (
    cabinsWithoutPrice.length > 0 &&
    (searchResults.length === 0 || searchUnmatchedStayAvailableCount > 0)
  ) {
    console.info('bookingmood_search_unmatched', {
      searchRowCount: searchResults.length,
      searchRowsWithoutProductId: searchResults.filter((row) => !row.productId).length,
      unmatchedStayAvailableCabinCount: searchUnmatchedStayAvailableCount,
      cabinsWithoutPriceCount: cabinsWithoutPrice.length,
      noSearchRows: searchResults.length === 0,
    });
  }

  if (cabinsWithoutPrice.length > 0) {
    const quotes = await quoteStaySubtotalsViaCartValidate(
      client,
      env,
      request.arrival,
      request.departure,
      cartOccupancy,
      cabinsWithoutPrice,
    );

    for (const cabin of cabins) {
      const subtotal = quotes.get(cabin.cabinId);
      if (subtotal == null || cabin.nightlyRate > 0) {
        continue;
      }
      const priced = applySubtotalCentsPricing(subtotal, request.arrival, request.departure);
      cabin.nightlyRate = priced.nightlyRate;
      cabin.totalPrice = priced.totalPrice;
      // Add the validated price to each night; the nights keep their minimum stay.
      cabin.dayRates = Object.fromEntries(
        Object.entries(priced.dayRates).map(([key, rate]) => [
          key,
          { ...cabin.dayRates[key], ...rate },
        ]),
      );
    }
  }

  return {
    cabins,
    bookingEnabled: isBookingWriteEnabled(env),
    minStayVerified: minStayVerified && cabinMinStayVerified,
  };
}

function unavailableCabin(
  cabinId: number,
  windowNights: Date[],
  origin: string,
  slug: string,
  state: AvailabilityState,
): CabinAvailability {
  const days: CabinAvailability['days'] = {};
  for (const night of windowNights) {
    days[toDateKey(night)] = 'unknown';
  }

  return {
    cabinId,
    nightlyRate: 0,
    totalPrice: 0,
    currency: 'USD',
    available: false,
    days,
    dayRates: {},
    cleaningFee: 0,
    availabilityState: state,
    bookingUrl: `${origin}/cabins/${slug}`,
  };
}

export async function isCabinRangeAvailable(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrival: string,
  departure: string,
): Promise<boolean> {
  const productId = resolveCabinProducts(env).find((c) => c.cabinId === cabinId)?.productId;
  if (!productId) {
    return false;
  }

  let rows: Awaited<ReturnType<BookingmoodClient['getAvailability']>>;
  try {
    rows = await client.getAvailability({ productIds: [productId], performSync: true });
  } catch (error) {
    console.error('bookingmood_range_availability_sync_failed', {
      cabinId,
      productId,
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }

  const nights = eachNight(parseDateKey(arrival), parseDateKey(departure));
  const days = mapAvailabilityRowsToDays(rows, productId, nights);
  return isStayAvailable(days, arrival, departure);
}


export async function listPublicProducts(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
) {
  const ids = allowlistedProductIds(env);
  if (ids.length === 0) {
    return [];
  }

  const rows = await client.listProducts(PRODUCT_SELECT, ids);
  return mapPublicProducts(rows);
}

export function cabinCatalogMeta(): typeof CABIN_CONFIG {
  return CABIN_CONFIG;
}