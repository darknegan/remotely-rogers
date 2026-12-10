import { BookingmoodCartFormValue, BookingmoodFormService } from './bookingmood-channel.types';

/** Shape used in cart `form_values` for `type: address` (per HANDOFF / cart-validate example; channel payload does not enumerate subfields). */
export interface BookingmoodAddressFormValue {
  street: string;
  city: string;
  zip: string;
  country: string;
}

/**
 * A value for one booking-form service: text, an address, a checkbox (`boolean`) or a number.
 * `null` is accepted as "no value" but is never sent (see `buildFormValuesForCart`).
 */
export type BookingmoodServiceFormValue = BookingmoodCartFormValue | null;

/** Bookingmood booking-form service type of an opt-in extra such as the pet fee. */
export const BOOKINGMOOD_CHECKBOX_SERVICE_TYPE = 'checkbox';

export function isAddressValue(
  value: BookingmoodServiceFormValue | undefined,
): value is BookingmoodAddressFormValue {
  return typeof value === 'object' && value !== null && 'street' in value;
}

export function isCheckboxService(service: BookingmoodFormService): boolean {
  return service.type === BOOKINGMOOD_CHECKBOX_SERVICE_TYPE;
}

/** The checkbox service with this id, or null when the id is empty or the services do not offer it. */
export function findCheckboxService(
  services: readonly BookingmoodFormService[] | undefined,
  serviceId: string | null | undefined,
): BookingmoodFormService | null {
  if (!serviceId) {
    return null;
  }
  return services?.find((service) => service.id === serviceId && isCheckboxService(service)) ?? null;
}

/**
 * Maps the guest's values onto the given services for cart `form_values`, keyed by service id.
 * Strings are trimmed (blank ones dropped), addresses are trimmed per part, checkbox services only
 * take booleans, and booleans and finite numbers are kept as they are. `null` and `undefined` are
 * dropped, as on main: Bookingmood's `form_values` has no null. Values for services not in
 * `services` are never sent.
 */
export function buildFormValuesForCart(
  services: readonly BookingmoodFormService[],
  byServiceId: Record<string, BookingmoodServiceFormValue>,
): Record<string, BookingmoodCartFormValue> {
  const mapped: Record<string, BookingmoodCartFormValue> = {};
  for (const service of services) {
    if (!Object.prototype.hasOwnProperty.call(byServiceId, service.id)) {
      continue;
    }
    const value = byServiceId[service.id];
    if (value === undefined || value === null) {
      continue;
    }
    if (isCheckboxService(service)) {
      if (typeof value === 'boolean') {
        mapped[service.id] = value;
      }
    } else if (service.type === 'address' && isAddressValue(value)) {
      mapped[service.id] = {
        street: value.street.trim(),
        city: value.city.trim(),
        zip: value.zip.trim(),
        country: value.country.trim(),
      };
    } else if (typeof value === 'boolean') {
      mapped[service.id] = value;
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        mapped[service.id] = value;
      }
    } else if (typeof value === 'string' && value.trim()) {
      mapped[service.id] = value.trim();
    }
  }
  return mapped;
}

export function formatFormValueForDisplay(
  service: BookingmoodFormService,
  value: BookingmoodServiceFormValue | undefined,
): string {
  if (value === undefined || value === null) {
    return '—';
  }
  if (service.type === 'address' && isAddressValue(value)) {
    return [value.street, value.city, value.zip, value.country].filter(Boolean).join(', ') || '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—';
  }
  return typeof value === 'string' && value.trim() ? value : '—';
}
