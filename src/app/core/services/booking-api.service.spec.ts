import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { BookingApiService } from './booking-api.service';

describe('BookingApiService checkout idempotency', () => {
  let service: BookingApiService;
  let http: HttpTestingController;

  const checkoutBody = {
    guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
    adults: 2,
    cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [BookingApiService],
    });
    service = TestBed.inject(BookingApiService);
    http = TestBed.inject(HttpTestingController);
    service.resetCheckoutIdempotencyKey();
  });

  afterEach(() => {
    http.verify();
  });

  it('sends Idempotency-Key and reuses it on retries of the same checkout attempt', () => {
    service.createCheckout(checkoutBody).subscribe();
    const first = http.expectOne(`${environment.apiBaseUrl}/api/checkout`);
    const key = first.request.headers.get('Idempotency-Key');
    expect(key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    first.flush({ reference: 'REF-1', bookingId: 'b1', paymentUrl: null });

    service.createCheckout(checkoutBody).subscribe();
    const retry = http.expectOne(`${environment.apiBaseUrl}/api/checkout`);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush({ reference: 'REF-2', bookingId: 'b2', paymentUrl: null });
  });

  it('issues a new Idempotency-Key after resetCheckoutIdempotencyKey', () => {
    service.createCheckout(checkoutBody).subscribe();
    const first = http.expectOne(`${environment.apiBaseUrl}/api/checkout`);
    const key = first.request.headers.get('Idempotency-Key')!;
    first.flush({ reference: 'REF-1', bookingId: 'b1', paymentUrl: null });
    service.resetCheckoutIdempotencyKey();

    service.createCheckout(checkoutBody).subscribe();
    const second = http.expectOne(`${environment.apiBaseUrl}/api/checkout`);
    expect(second.request.headers.get('Idempotency-Key')).not.toBe(key);
    second.flush({ reference: 'REF-3', bookingId: 'b3', paymentUrl: null });
  });
});