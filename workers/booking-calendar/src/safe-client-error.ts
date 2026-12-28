import { HttpError } from './bookingmood-client';

export const GENERIC_BOOKING_ERROR =
  'Unable to process the booking request. Please try again later.';

export const GENERIC_SERVICE_UNAVAILABLE =
  'Booking service is temporarily unavailable. Please try again later.';

export function responseErrorForClient(error: unknown): { status: number; message: string } {
  if (error instanceof HttpError) {
    if ((error.status >= 400 && error.status < 500) || error.status === 503) {
      return { status: error.status, message: error.message };
    }

    console.error('booking_worker_http_error', {
      status: error.status,
      message: error.message,
    });
    return { status: error.status, message: GENERIC_SERVICE_UNAVAILABLE };
  }

  const message = error instanceof Error ? error.message : String(error);
  console.error('booking_worker_unexpected_error', { message });

  if (error instanceof SyntaxError) {
    return { status: 400, message: 'Invalid JSON request body.' };
  }

  return { status: 500, message: GENERIC_BOOKING_ERROR };
}