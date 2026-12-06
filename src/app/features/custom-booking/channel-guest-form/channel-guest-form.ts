import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map, startWith } from 'rxjs';

import { BookingmoodServiceFormValue } from '../../../core/booking/channel/booking-channel-form-values';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { BookingmoodFormService } from '../../../core/booking/channel/bookingmood-channel.types';

/**
 * Lead-guest details plus the single "Continue to secure payment" action. Rendered inside the
 * checkout page, under the validated cart prices (there is no separate review step).
 */
@Component({
  selector: 'app-channel-guest-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './channel-guest-form.html',
  styleUrl: './channel-guest-form.scss',
})
export class ChannelGuestForm {
  private readonly fb = inject(FormBuilder);
  private readonly group = inject(BookingStateService);
  protected readonly state = inject(BookingChannelStateService);

  readonly form = this.fb.group({});

  private readonly formValid = toSignal(
    this.form.statusChanges.pipe(
      startWith(this.form.status),
      map((status) => status === 'VALID'),
    ),
    { initialValue: this.form.valid },
  );

  protected readonly bookingOff = computed(
    () => this.group.reservationsOff() || this.state.reservationsOff(),
  );

  /** Continue stays disabled until the cart price is validated and the form is valid. */
  protected readonly canContinue = computed(
    () => !this.bookingOff() && this.formValid() && this.state.canContinueToPayment(),
  );

  protected readonly buttonLabel = computed(() => {
    if (this.bookingOff()) {
      return 'Booking unavailable';
    }
    if (this.state.checkingOut()) {
      return 'Starting secure payment…';
    }
    if (this.state.validating()) {
      return 'Checking price…';
    }
    return 'Continue to secure payment';
  });

  constructor() {
    effect(() => {
      const services = this.state.formServices();
      if (services.length === 0) {
        return;
      }
      for (const service of services) {
        if (this.form.contains(service.id)) {
          continue;
        }
        this.form.addControl(service.id, this.controlForService(service));
      }
    });
  }

  submit(): void {
    if (this.bookingOff() || this.state.checkingOut()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const byServiceId: Record<string, BookingmoodServiceFormValue> = {};
    for (const service of this.state.formServices()) {
      const control = this.form.get(service.id);
      if (!control) {
        continue;
      }
      if (service.type === 'address' && control instanceof FormGroup) {
        const raw = control.getRawValue() as {
          street: string;
          city: string;
          zip: string;
          country: string;
        };
        byServiceId[service.id] = raw;
      } else {
        byServiceId[service.id] = String(control.value ?? '');
      }
    }

    if (!this.state.canContinueToPayment()) {
      return;
    }

    void this.state.continueToPayment(byServiceId);
  }

  phoneService(): BookingmoodFormService | undefined {
    return this.state.formServices().find((service) => service.type === 'phone');
  }

  private controlForService(service: BookingmoodFormService) {
    if (service.type === 'address') {
      return this.fb.nonNullable.group({
        street: ['', Validators.required],
        city: ['', Validators.required],
        zip: ['', Validators.required],
        country: ['', Validators.required],
      });
    }

    const validators =
      service.type === 'email'
        ? [Validators.required, Validators.email]
        : service.type === 'name' || service.type === 'phone'
          ? [Validators.required]
          : [];
    return this.fb.nonNullable.control('', validators);
  }
}