import { RECORDED_VALIDATE_TWO_NIGHT_ITEM } from '../core/booking/channel/bookingmood-cart-validate-fixtures';
import {
  BookingmoodCartItemRequest,
  BookingmoodCartPriceLine,
  BookingmoodCartValidateItem,
} from '../core/booking/channel/bookingmood-channel.types';

/** Mock service ids: the live Bookingmood cleaning / pet services do not exist yet. */
export const MOCK_CLEANING_SERVICE_ID = 'svc-cleaning-mock';
export const MOCK_PET_SERVICE_ID = 'svc-pet-mock';

const RECORDED_RENT_LINE = RECORDED_VALIDATE_TWO_NIGHT_ITEM.price.lines[0];

/**
 * A mocked `POST …/cart/validate` answer for a TWO-night stay (Dec 7-9). The rent line is the
 * recorded one (`amount` per night 13200, `quantity` 2 nights); the cleaning and pet lines are
 * ASSUMED shapes, built from it, because no fee line has been recorded yet. Per item: rent +
 * $75 cleaning (+ $50 when the item's `form_values` carry `[MOCK_PET_SERVICE_ID]: true`), and tax
 * written as Bookingmood would return it (9.5% in cents); the app must only echo these figures.
 */
export function mockValidateWithFees(
  items: BookingmoodCartItemRequest[],
  perNightCents: number = RECORDED_RENT_LINE.amount,
): { cartValid: boolean; items: BookingmoodCartValidateItem[] } {
  return {
    cartValid: true,
    items: items.map((item): BookingmoodCartValidateItem => {
      const withPet = item.form_values[MOCK_PET_SERVICE_ID] === true;
      const rent: BookingmoodCartPriceLine = {
        ...RECORDED_RENT_LINE,
        name: { ...RECORDED_RENT_LINE.name },
        amount: perNightCents,
      };
      const fee = (amount: number, name: string, serviceId: string): BookingmoodCartPriceLine => ({
        ...rent,
        amount,
        item_type: 'service',
        name: { default: name },
        quantity: 1,
        service_id: serviceId,
      });
      const lines = [
        rent,
        fee(7500, 'Cleaning fee', MOCK_CLEANING_SERVICE_ID),
        ...(withPet ? [fee(5000, 'Pet fee', MOCK_PET_SERVICE_ID)] : []),
      ];
      const subtotal = perNightCents * (rent.quantity ?? 1) + 7500 + (withPet ? 5000 : 0);
      const tax = Math.round(subtotal * 0.095);
      return {
        id: item.id,
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: { currency: 'USD', deposit: 0, lines, subtotal, tax, total: subtotal + tax },
      };
    }),
  };
}
