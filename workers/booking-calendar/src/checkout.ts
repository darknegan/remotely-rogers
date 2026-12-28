import { GroupCheckoutRequest } from '../../../src/app/core/models/booking.models';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import {
  claimCheckoutIdempotency,
  completeCheckoutIdempotency,
  indeterminateCheckoutIdempotency,
  releaseCheckoutIdempotency,
} from './booking-coordinator';
import {
  buildGuestFormValues,
  BookingWorkerEnv,
  hasDurableBookingStorage,
  isBookingWriteEnabled,
  occupancyForAdults,
  parseGuestFormServices,
  productIdForCabin,
} from './booking-config';
import { seedBookingIdReferenceMapping } from './booking-reference-map';
import { seedPublicBookingStatus } from './booking-status-coordinator';
import { assertCartItemsValid, assertCartValidateResponse } from './cart-validate';
import { checkoutRequestFingerprint, idempotencyScopeKey } from './checkout-fingerprint';
import {
  blockCheckoutFingerprint,
  checkoutFingerprintBlocked,
} from './checkout-fingerprint-block';
import { BookingmoodClient, HttpError } from './bookingmood-client';
import { isCabinRangeAvailable } from './availability';
import { sanitizePaymentUrl } from './payment-url';
import { shortCabinName } from './checkout-format';
import { assertAdultsAllowed } from './guest-adults';
import { assertMinimumStayForCabinLine } from './min-stay';
import {
  assertValidStayDateRange,
  DATE_KEY_PATTERN,
} from './booking-date-validation';

const INDETERMINATE_CHECKOUT_MESSAGE =
  'A previous checkout attempt for these dates is still processing. Please wait a couple of minutes or contact the host before trying again.';

const UPSTREAM_TIMEOUT_MS = 25_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assertGuestFieldLengths(guest: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  notes?: string;
}): void {
  if (guest.firstName.length > 100 || guest.lastName.length > 100) {
    throw new HttpError(400, 'Guest name fields are too long.');
  }
  if (guest.email.length > 254 || !EMAIL_PATTERN.test(guest.email)) {
    throw new HttpError(400, 'A valid email address is required.');
  }
  if ((guest.phone?.length ?? 0) > 30) {
    throw new HttpError(400, 'Phone number is too long.');
  }
  if ((guest.notes?.length ?? 0) > 1000) {
    throw new HttpError(400, 'Notes are too long.');
  }
}

export interface BookingCheckoutResponse {
  paymentUrl: string | null;
  reference: string;
  bookingId: string;
  /** True when upstream outcome is unknown — do not retry automatically. */
  indeterminate?: boolean;
}

export async function createBookingCheckout(
  request: GroupCheckoutRequest,
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  origin: string,
  idempotencyKey?: string,
): Promise<BookingCheckoutResponse> {
  if (!isBookingWriteEnabled(env)) {
    throw new HttpError(503, 'Live booking checkout is disabled on this worker.');
  }

  if (!hasDurableBookingStorage(env)) {
    throw new HttpError(503, 'Booking service is temporarily unavailable.');
  }

  const guest = request.guest;
  const firstName = guest?.firstName?.trim() ?? '';
  const lastName = guest?.lastName?.trim() ?? '';
  const email = guest?.email?.trim() ?? '';
  const phone = guest?.phone?.trim() ?? '';
  const notes = guest?.notes?.trim() ?? '';
  const cabins = Array.isArray(request.cabins) ? request.cabins : [];

  if (!firstName || !lastName || !email) {
    throw new HttpError(400, 'First name, last name, and email are required.');
  }

  if (cabins.length === 0) {
    throw new HttpError(400, 'Select at least one cabin.');
  }
  if (cabins.length > 6) {
    throw new HttpError(400, 'Too many cabins in one checkout request.');
  }

  const cabinIds = cabins.map((line) => line.cabinId);
  if (new Set(cabinIds).size !== cabinIds.length) {
    throw new HttpError(400, 'Duplicate cabin selections are not allowed.');
  }

  assertGuestFieldLengths({ firstName, lastName, email, phone, notes });

  const adults = await assertAdultsAllowed(request.adults, client, env);

  const services = parseGuestFormServices(env.BOOKINGMOOD_FORM_SERVICES);
  const formTemplate = buildGuestFormValues(services, {
    firstName,
    lastName,
    email,
    phone,
    notes,
  });
  const occupancy = occupancyForAdults(env, adults);

  const items: Array<{
    id: string;
    product_id: string;
    interval: { start: string; end: string };
    occupancy: Record<string, number>;
    form_values: ReturnType<typeof buildGuestFormValues>;
  }> = [];

  const unavailable: string[] = [];

  for (const line of cabins) {
    const cabin = CABIN_CONFIG.cabins.find((item) => item.id === line.cabinId);
    if (!cabin) {
      throw new HttpError(400, `Unknown cabin ${line.cabinId}.`);
    }

    if (!DATE_KEY_PATTERN.test(line.arrival) || !DATE_KEY_PATTERN.test(line.departure)) {
      throw new HttpError(400, 'Arrival and departure must be YYYY-MM-DD.');
    }
    assertValidStayDateRange(line.arrival, line.departure);

    await assertMinimumStayForCabinLine(
      client,
      env,
      line.cabinId,
      line.arrival,
      line.departure,
      shortCabinName(cabin.name),
    );

    const productId = productIdForCabin(env, line.cabinId);
    if (!productId) {
      throw new HttpError(400, `${shortCabinName(cabin.name)} is not mapped to a Bookingmood product.`);
    }

    const open = await isCabinRangeAvailable(client, env, line.cabinId, line.arrival, line.departure);
    if (!open) {
      unavailable.push(shortCabinName(cabin.name));
      continue;
    }

    items.push({
      id: `cabin-${line.cabinId}`,
      product_id: productId,
      interval: { start: line.arrival, end: line.departure },
      occupancy,
      form_values: { ...formTemplate },
    });
  }

  if (unavailable.length > 0) {
    throw new HttpError(
      409,
      `Some cabins are no longer available: ${unavailable.join(', ')}.`,
    );
  }

  const submittedIds = items.map((item) => item.id);

  const fingerprint = await checkoutRequestFingerprint(request);
  if (await checkoutFingerprintBlocked(env, fingerprint)) {
    throw new HttpError(503, INDETERMINATE_CHECKOUT_MESSAGE);
  }
  const scopeKey = idempotencyScopeKey(idempotencyKey, fingerprint);
  const claim = await claimCheckoutIdempotency(env, scopeKey, fingerprint);

  if (claim.status === 'completed' && claim.result) {
    return { ...claim.result, indeterminate: false };
  }

  if (claim.status === 'conflict') {
    throw new HttpError(409, 'Idempotency key does not match this checkout payload.');
  }

  if (claim.status === 'in_progress') {
    throw new HttpError(409, 'Checkout is already in progress for this idempotency scope.');
  }

  if (claim.status === 'indeterminate') {
    await blockCheckoutFingerprint(env, fingerprint);
    throw new HttpError(503, INDETERMINATE_CHECKOUT_MESSAGE);
  }

  let checkoutSubmitted = false;

  try {
    const validatedRaw = await client.cartValidate({ items });
    const validated = assertCartValidateResponse(submittedIds, validatedRaw);
    assertCartItemsValid(validated);

    checkoutSubmitted = true;
    const confirmation = await withTimeout(
      client.cartCheckout({ items }),
      UPSTREAM_TIMEOUT_MS,
      'Bookingmood cart-checkout timed out.',
    );

    const result: BookingCheckoutResponse = {
      paymentUrl: sanitizePaymentUrl(confirmation.payment_url),
      reference: confirmation.reference,
      bookingId: confirmation.booking_id,
      indeterminate: false,
    };

    await seedPublicBookingStatus(env, result.reference);
    await seedBookingIdReferenceMapping(env, result.bookingId, result.reference);
    await completeCheckoutIdempotency(env, scopeKey, fingerprint, result);

    if (!result.paymentUrl) {
      console.info('bookingmood_checkout_no_payment_url', {
        reference: result.reference,
        origin,
      });
    }

    return result;
  } catch (error) {
    if (checkoutOutcomeUncertain(error, checkoutSubmitted)) {
      await indeterminateCheckoutIdempotency(env, scopeKey, fingerprint);
      await blockCheckoutFingerprint(env, fingerprint);
      throw new HttpError(503, INDETERMINATE_CHECKOUT_MESSAGE);
    }

    await releaseCheckoutIdempotency(env, scopeKey, fingerprint);
    throw error;
  }
}

/** True when cart-checkout may have created a booking and we must not release the idempotency claim. */
function checkoutOutcomeUncertain(error: unknown, checkoutSubmitted: boolean): boolean {
  if (!checkoutSubmitted) {
    return false;
  }

  if (error instanceof Error && error.message.includes('timed out')) {
    return true;
  }

  if (error instanceof HttpError) {
    return error.status >= 500;
  }

  return true;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export { HttpError };
