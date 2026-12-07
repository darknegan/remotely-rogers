import { CabinAvailability } from '../models/booking.models';
import { toDateKey } from '../utils/date-utils';

/**
 * Minimum nights for a stay that checks in on `arrival`. The Worker puts the rule for each night's
 * own check-in in `dayRates[night].minStay`; the quote-level `minNights` is only the rule for the
 * request's first arrival, so it is the fallback, not the first choice.
 */
export function minStayAtArrival(quote: CabinAvailability | undefined, arrival: Date): number {
  const own = quote?.dayRates?.[toDateKey(arrival)]?.minStay;
  if (typeof own === 'number' && own > 0) {
    return own;
  }
  const quoted = quote?.minNights;
  if (typeof quoted === 'number' && quoted > 0) {
    return quoted;
  }
  return 1;
}
