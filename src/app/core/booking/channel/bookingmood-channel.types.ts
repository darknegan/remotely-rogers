export interface LocalizedString {
  default: string;
}

export interface BookingmoodChannelModifiers {
  show_booked_as?: string;
  show_closed_as?: string;
  show_past?: boolean;
  show_pending_as?: string;
}

export interface BookingmoodChannelMeta {
  id: string;
  bookable?: boolean;
  modifiers?: BookingmoodChannelModifiers;
}

export interface BookingmoodCapacityGroup {
  id: string;
  name?: LocalizedString;
  name_singular?: LocalizedString;
  type?: string;
}

/**
 * One booking-form service on a product. Contact fields use `name` / `email` / `phone` / `address`;
 * fees are `fee` (charged automatically, no guest input) and opt-in extras are `checkbox`.
 */
export interface BookingmoodFormService {
  id: string;
  type: string;
  label?: LocalizedString;
  order?: number;
  /** Taxes Bookingmood applies to this service's fee line (for example the 9.5% lodging tax). */
  tax_ids?: string[];
}

export interface BookingmoodChannelProduct {
  id: string;
  name: LocalizedString | string;
  currency?: string;
  capacity?: Record<string, { min?: number; max?: number }>;
  services?: BookingmoodFormService[];
}

export interface BookingmoodChannelEvent {
  start_date: string;
  end_date: string;
  status: string;
  type: string;
  padding?: number;
}

export interface BookingmoodPriceCalendarRate {
  rate: number;
  duration?: number;
  occupancy?: number;
}

export interface BookingmoodPriceCalendarEntry {
  product_id: string;
  /** Postgres range string when the rule is seasonal, e.g. `{[2026-11-06,2032-01-01)}`. */
  intervals?: string;
  min_duration?: number;
  max_duration?: number;
  rates?: BookingmoodPriceCalendarRate[];
  check_in_days?: boolean[];
  checkout_days?: boolean[];
}

export interface BookingmoodProductAvailability {
  product_id: string;
  events?: BookingmoodChannelEvent[];
  price_calendar_entries?: BookingmoodPriceCalendarEntry[];
  fee?: {
    price?: {
      value?: Array<{ value: number }>;
    };
  };
}

export interface BookingmoodChannelPayload {
  channel: BookingmoodChannelMeta;
  organization: {
    id?: string;
    capacity_groups?: BookingmoodCapacityGroup[];
  };
  products: BookingmoodChannelProduct[];
  availability?: BookingmoodProductAvailability[];
}

/**
 * A cart `form_values` entry as Bookingmood documents it: text, a number, a checkbox (`boolean`) or
 * an address. There is no `null`: an empty value is left out of `form_values`.
 */
export type BookingmoodCartFormValue =
  | string
  | boolean
  | number
  | {
      street: string;
      city: string;
      zip: string;
      country: string;
    };

export interface BookingmoodCartItemRequest {
  id: string;
  product_id: string;
  interval: { start: string; end: string };
  occupancy: Record<string, number>;
  form_values: Record<string, BookingmoodCartFormValue>;
}

export interface BookingmoodCartPriceLine {
  amount: number;
  fee_type?: string;
  item_type?: string;
  name?: LocalizedString;
  /** Legacy shape before public API line `name` objects. */
  label?: string;
  quantity?: number;
  type?: string;
  /**
   * Booking-form service behind a fee line. UNVERIFIED: only the rent line has been recorded, so
   * whether (and under which field) a fee line names its service is still to be confirmed live.
   */
  service_id?: string;
}

export interface BookingmoodCartValidateItem {
  id: string;
  valid: boolean;
  availabilityMatch: boolean;
  occupancyMatch: boolean;
  message?: string;
  price?: {
    currency: string;
    subtotal: number;
    tax: number;
    total: number;
    deposit: number;
    lines?: BookingmoodCartPriceLine[];
  };
}

export interface BookingmoodCheckoutResult {
  booking_id: string;
  secret?: string;
  reference?: string;
  payment_expiry_timestamp?: number | null;
  payment_url?: string | null;
  /** Worker-issued secret for GET /api/booking/status (header `X-Booking-Status-Token`). */
  statusToken?: string;
}

export interface BookingmoodBookingRecord {
  id: string;
  status?: string;
  payment_url?: string | null;
  reference?: string;
  /** Payments of the booking; any `paid` entry means money was taken. Shape unverified. */
  payments?: { status?: string }[];
}

export type CalendarDayKind =
  | 'available'
  | 'reserved'
  | 'closed'
  | 'past'
  | 'selected-endpoint'
  | 'in-stay';

export interface BookingmoodChannelErrorBody {
  code?: string;
  message?: string;
  details?: unknown;
  hint?: unknown;
}