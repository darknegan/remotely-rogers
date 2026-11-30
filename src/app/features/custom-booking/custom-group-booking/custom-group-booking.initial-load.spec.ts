import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter } from '@angular/router';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomGroupBooking } from './custom-group-booking';

describe('CustomGroupBooking initial load', () => {
  let state: BookingChannelStateService;
  let fixture: ComponentFixture<CustomGroupBooking>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CustomGroupBooking],
      providers: [
        BookingChannelStateService,
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    state = TestBed.inject(BookingChannelStateService);
    fixture = TestBed.createComponent(CustomGroupBooking);
  });

  it('shows mock-13 skeleton until channel and Worker calendar data are ready', () => {
    state.loading.set(true);
    state.calendarDataReady.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-booking-calendar')).toBeFalsy();

    state.loading.set(false);
    state.calendarDataReady.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.rr-custom-group__skeleton-page')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('app-booking-calendar')).toBeTruthy();
  });
});