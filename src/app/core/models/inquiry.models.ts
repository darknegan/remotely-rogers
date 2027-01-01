export type InquiryVariant = 'contact' | 'work';

/** Longest value each inquiry field accepts, shared by the form and the booking Worker. */
export const INQUIRY_MAX_LENGTH = {
  email: 254,
  name: 100,
  phone: 40,
  time: 40,
  notes: 4000,
} as const;

/** Body of `POST /api/inquiry`. Dates are `YYYY-MM-DD`; optional fields are left out when empty. */
export interface InquiryRequest {
  variant: InquiryVariant;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  /** Work stays only. */
  guests?: number;
  checkIn?: string;
  checkOut?: string;
  /** Contact only. */
  date?: string;
  time?: string;
  /** Cabin slug. */
  rental?: string;
  notes?: string;
  /** Hidden from guests. A value here means a bot filled in the form. */
  website?: string;
}
