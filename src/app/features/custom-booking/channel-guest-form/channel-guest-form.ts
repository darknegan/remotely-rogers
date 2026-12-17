import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map, startWith } from 'rxjs';

import { BookingmoodServiceFormValue } from '../../../core/booking/channel/booking-channel-form-values';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodFormService } from '../../../core/booking/channel/bookingmood-channel.types';
import { shortCabinName } from '../../../core/utils/reviews';
import {
  injectCheckoutBookingOff,
  injectCheckoutViewState,
} from '../checkout-view/checkout-view-state';

type GuestField = 'name' | 'email' | 'phone';

const DEFAULT_LABELS: Record<GuestField, string> = { name: 'Name', email: 'Email', phone: 'Phone' };

/**
 * Lead-guest details (Name, Email, Phone) plus the single "Continue to secure payment" action.
 * The fields render at first paint, before the channel payload arrives; on submit each value is
 * mapped onto the Bookingmood form service of the same type. Page-level notices are projected
 * between the fields and the action row (`[rrCheckoutNotice]`), and the mobile reassurance list
 * above the primary button (`[rrCheckoutAssurance]`).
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
  protected readonly state = inject(BookingChannelStateService);
  protected readonly view = injectCheckoutViewState();
  protected readonly bookingOff = injectCheckoutBookingOff();

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', Validators.required],
  });

  private readonly formValid = toSignal(
    this.form.statusChanges.pipe(
      startWith(this.form.status),
      map((status) => status === 'VALID'),
    ),
    { initialValue: this.form.valid },
  );

  /** Continue stays disabled until the cart price is validated (and pricing is ready) and the form is valid. */
  protected readonly canContinue = computed(
    () => !this.bookingOff() && this.formValid() && this.state.canContinueToPayment(),
  );

  protected readonly busy = computed(() => this.state.checkingOut());

  /**
   * One "Bringing a pet?" checkbox per cabin that offers the configured pet service. Empty (and
   * the section hidden) when no pet service id is configured or no cabin in the cart offers it.
   */
  protected readonly petRows = computed(() =>
    this.state.petOptionProductIds().map((productId) => {
      const product = this.state.products().find((p) => p.id === productId);
      return {
        productId,
        cabinName: product ? shortCabinName(this.state.productName(product)) : '',
        checked: this.state.petSelected(productId),
      };
    }),
  );
  protected readonly showSpinner = computed(
    () => this.view() === 'loading' || this.state.checkingOut(),
  );

  protected readonly buttonLabel = computed(() => {
    switch (this.view()) {
      case 'handoff':
        return 'Taking you to secure payment…';
      case 'loading':
        return 'Checking price…';
      case 'checkout-failed':
        return 'Try again';
      default:
        return 'Continue to secure payment';
    }
  });

  protected readonly note = computed((): { text: string; lock: boolean } | null => {
    switch (this.view()) {
      case 'loading':
        return { text: 'Confirming live price and availability', lock: false };
      case 'ready':
        return { text: "You'll enter your card on Stripe's secure page.", lock: true };
      case 'handoff':
        return {
          text: "You'll finish payment on Stripe. Please don't close this tab or press Back.",
          lock: false,
        };
      default:
        return null;
    }
  });

  label(field: GuestField): string {
    const service = this.serviceFor(field);
    return (service && this.state.serviceLabel(service)) || DEFAULT_LABELS[field];
  }

  showError(field: GuestField): boolean {
    const control = this.form.controls[field];
    return control.invalid && control.touched && !this.state.checkingOut();
  }

  submit(): void {
    if (this.bookingOff() || this.state.checkingOut()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    const values = this.form.getRawValue();
    const byServiceId: Record<string, BookingmoodServiceFormValue> = {};
    for (const service of this.state.formServices()) {
      if (service.type === 'name' || service.type === 'email' || service.type === 'phone') {
        byServiceId[service.id] = values[service.type];
      }
    }

    if (!this.state.canContinueToPayment()) {
      return;
    }

    void this.state.continueToPayment(byServiceId);
  }

  /** Ticking or clearing a cabin's pet box re-prices the cart through Bookingmood. */
  togglePet(productId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked === true;
    this.state.setPetForProduct(productId, checked);
  }

  /** Clears a leftover checkout error so it cannot follow the guest back onto this page. */
  onBackToDates(): void {
    this.state.clearCheckoutError();
  }

  private serviceFor(field: GuestField): BookingmoodFormService | undefined {
    return this.state.formServices().find((service) => service.type === field);
  }

  private focusFirstInvalid(): void {
    const order: GuestField[] = ['name', 'email', 'phone'];
    const field = order.find((name) => this.form.controls[name].invalid);
    if (!field || typeof document === 'undefined') {
      return;
    }
    document.getElementById(`rr-guest-${field}`)?.focus();
  }
}
