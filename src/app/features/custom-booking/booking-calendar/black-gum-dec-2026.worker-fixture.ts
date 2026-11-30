import { CabinAvailability } from '../../../core/models/booking.models';

/** Worker-shaped Black Gum (cabin 1) days for Dec 2026 — Airbnb booked 24–25. */
export function blackGumDec2026WorkerQuote(): CabinAvailability {
  const days: Record<string, 'available' | 'booked' | 'blocked'> = {
    '2026-12-23': 'available',
    '2026-12-24': 'booked',
    '2026-12-25': 'booked',
    '2026-12-26': 'available',
  };
  for (let day = 10; day <= 22; day++) {
    days[`2026-12-${String(day).padStart(2, '0')}`] = 'available';
  }

  return {
    cabinId: 1,
    nightlyRate: 132,
    totalPrice: 0,
    currency: 'USD',
    available: true,
    days,
    dayRates: {},
    cleaningFee: 0,
  };
}