import { BOOKINGMOOD_PRODUCT_IDS, bookingmoodProductId } from './bookingmood-products';
import { BookingChannelStateService, ProductStay } from './channel/booking-channel-state.service';
import { BookingStateService } from '../../features/group-booking/booking-state.service';

/**
 * Copy legacy group-booking cart selections into channel checkout state. The first cabin's stay is
 * the shared range; any cabin whose stay differs keeps its own, so every cabin is validated and
 * booked for the dates the guest picked.
 */
export function syncChannelFromGroupBooking(
  channel: BookingChannelStateService,
  group: BookingStateService,
): boolean {
  const items = group.cartItems();
  if (items.length === 0) {
    return false;
  }

  const { arrival, departure } = items[0].selection;

  const productIds: string[] = [];
  const ownStays: Record<string, ProductStay> = {};
  const occupancy: Record<string, Record<string, number>> = {};

  for (const item of items) {
    const productId = bookingmoodProductId(item.cabin.id);
    if (!productId) {
      continue;
    }
    productIds.push(productId);
    ownStays[productId] = { checkIn: item.selection.arrival, checkOut: item.selection.departure };
    channel.seedOccupancy(productId);
    const groupId = channel.capacityGroupIdForProduct(productId);
    if (groupId) {
      occupancy[productId] = { [groupId]: item.guests };
    }
  }

  if (productIds.length === 0) {
    channel.setDates(arrival, departure);
    return false;
  }

  const staysDiffer = productIds.some(
    (productId) =>
      ownStays[productId].checkIn.getTime() !== arrival.getTime() ||
      ownStays[productId].checkOut.getTime() !== departure.getTime(),
  );
  channel.setDates(arrival, departure, staysDiffer ? ownStays : {});
  channel.selectedProductIds.set(productIds);
  channel.occupancyByProduct.update((current) => ({ ...current, ...occupancy }));
  return true;
}

function cabinIdForProduct(productId: string): number | null {
  for (const [id, pid] of Object.entries(BOOKINGMOOD_PRODUCT_IDS)) {
    if (pid === productId) {
      return Number(id);
    }
  }
  return null;
}

/**
 * Mirror custom channel selections into legacy cart state for checkout routes. Cabins that carry
 * their own stay (`productStays`) keep it; the rest take the shared range.
 */
export function syncGroupFromChannelBooking(
  channel: BookingChannelStateService,
  group: BookingStateService,
): boolean {
  const checkIn = channel.checkIn();
  const checkOut = channel.checkOut();
  if (!checkIn || !checkOut) {
    return false;
  }

  const selections: Record<number, { cabinId: number; arrival: Date; departure: Date }> = {};
  for (const productId of channel.selectedProductIds()) {
    const cabinId = cabinIdForProduct(productId);
    if (cabinId == null) {
      continue;
    }
    // Each cabin keeps its own stay; cabins without one use the shared range.
    const stay = channel.stayFor(productId) ?? { checkIn, checkOut };
    selections[cabinId] = { cabinId, arrival: stay.checkIn, departure: stay.checkOut };
  }

  if (Object.keys(selections).length === 0) {
    return false;
  }

  const guestByCabin: Record<number, number> = {};
  let guestTotal = 0;
  for (const productId of channel.selectedProductIds()) {
    const cabinId = cabinIdForProduct(productId);
    if (cabinId == null) {
      continue;
    }
    const count = channel.totalGuestsForProduct(productId);
    guestByCabin[cabinId] = count;
    guestTotal += count;
  }

  if (guestTotal > 0) {
    group.setGuestCount(guestTotal);
  }
  group.cabinGuestCounts.set(guestByCabin);

  group.replaceCabinSelections(selections);
  return true;
}