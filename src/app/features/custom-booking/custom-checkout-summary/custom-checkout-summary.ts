import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  syncChannelFromGroupBooking,
  syncGroupFromChannelBooking,
} from '../../../core/booking/group-booking-channel-sync';
import {
  CHECKOUT_FAILED_BODY,
  CHECKOUT_HANDOFF_BODY,
  CHECKOUT_HANDOFF_TITLE,
  CHECKOUT_NOT_BOOKABLE_BODY,
  CHECKOUT_NOT_BOOKABLE_TITLE,
  CHECKOUT_PRICE_FAILED_BODY,
  CHECKOUT_PRICE_FAILED_TITLE,
  GUEST_PRICE_CHANGED_MESSAGE,
  checkoutFailedTitleFor,
} from '../../../core/booking/channel/booking-channel-guest-messages';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import {
  SITE_EMAIL,
  SITE_EMAIL_MAILTO,
  SITE_PHONE,
  SITE_PHONE_TEL,
} from '../../../core/content/site-nav';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { BookingProgress } from '../booking-progress/booking-progress';
import { ChannelGuestForm } from '../channel-guest-form/channel-guest-form';
import { CheckoutStaySummary } from '../checkout-stay-summary/checkout-stay-summary';
import { CheckoutAssurance } from '../checkout-view/checkout-assurance';
import {
  checkoutStepForState,
  injectCheckoutViewState,
} from '../checkout-view/checkout-view-state';

/** Combined guest details + review page at `/group-booking/checkout`, up to the Stripe handoff. */
@Component({
  selector: 'app-custom-checkout-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, BookingProgress, ChannelGuestForm, CheckoutStaySummary, CheckoutAssurance],
  templateUrl: './custom-checkout-summary.html',
  styleUrl: './custom-checkout-summary.scss',
})
export class CustomCheckoutSummary implements OnInit {
  protected readonly group = inject(BookingStateService);
  protected readonly channel = inject(BookingChannelStateService);
  protected readonly view = injectCheckoutViewState();

  protected readonly copy = {
    priceFailedTitle: CHECKOUT_PRICE_FAILED_TITLE,
    priceFailedBody: CHECKOUT_PRICE_FAILED_BODY,
    notBookableTitle: CHECKOUT_NOT_BOOKABLE_TITLE,
    notBookableBody: CHECKOUT_NOT_BOOKABLE_BODY,
    checkoutFailedBody: CHECKOUT_FAILED_BODY,
    handoffTitle: CHECKOUT_HANDOFF_TITLE,
    handoffBody: CHECKOUT_HANDOFF_BODY,
  };
  protected readonly phone = SITE_PHONE;
  protected readonly phoneTel = SITE_PHONE_TEL;
  protected readonly email = SITE_EMAIL;
  protected readonly emailMailto = SITE_EMAIL_MAILTO;

  protected readonly step = computed(() => checkoutStepForState(this.view()));

  protected readonly eyebrow = computed(() => {
    switch (this.step()) {
      case 2:
        return 'Step 2 of 4 · Your details';
      case 4:
        return 'Step 4 of 4 · Payment';
      default:
        return 'Step 3 of 4 · Review';
    }
  });

  protected readonly title = computed(() =>
    this.view() === 'handoff' ? 'Heading to payment' : 'Almost there',
  );

  /** The Stripe line is hidden when nothing will go to Stripe (price failed / not bookable). */
  protected readonly showStripeAssurance = computed(() => {
    const view = this.view();
    return view !== 'price-failed' && view !== 'not-bookable' && view !== 'stay-blocked';
  });

  protected readonly checkoutFailedTitle = computed(() =>
    checkoutFailedTitleFor(this.channel.checkoutError()),
  );

  /**
   * The checkout error split around the phone number, so the number is always a tel: link. If the
   * message does not mention the number, "Call us at <link>." is appended.
   */
  protected readonly checkoutErrorParts = computed(
    (): { before: string; after: string; phone: boolean } | null => {
      const text = this.channel.checkoutError();
      if (!text) {
        return null;
      }
      // "Please review the new total, then press Continue" is not a reason to call.
      if (text === GUEST_PRICE_CHANGED_MESSAGE) {
        return { before: text, after: '', phone: false };
      }
      const at = text.indexOf(SITE_PHONE);
      if (at === -1) {
        return { before: `${text} Call us at `, after: '.', phone: true };
      }
      return { before: text.slice(0, at), after: text.slice(at + SITE_PHONE.length), phone: true };
    },
  );

  protected readonly stayBlockedMessage = computed(
    () => this.channel.rangeConflictError() ?? this.channel.minStayError(),
  );

  private pendingRetryFocus = false;

  constructor() {
    effect(() => {
      const inFlight = this.channel.validating() || this.channel.loading();
      if (this.pendingRetryFocus && !inFlight) {
        this.pendingRetryFocus = false;
        this.scheduleRetryFocus();
      }
    });
  }

  ngOnInit(): void {
    // A leftover checkoutError (for example after Back, or a remount) would pin the page
    // in checkout-failed and hide loading / price-failed.
    this.channel.clearCheckoutError();
    this.group.revalidateSavedCart(() => {
      if (!syncChannelFromGroupBooking(this.channel, this.group)) {
        syncGroupFromChannelBooking(this.channel, this.group);
      }
      this.channel.refreshWorkerQuotes();
      this.loadAndValidate();
    });
  }

  /** Loads the channel, restores the cart's guest counts, then validates prices for the combined page. */
  loadAndValidate(): void {
    this.channel.loadChannel(() => {
      syncChannelFromGroupBooking(this.channel, this.group);
      this.channel.validateCart();
    });
  }

  /** "Try again" on a price failure: re-runs validate only (or reloads the channel if that failed). Never checkout. */
  retryPricing(): void {
    this.pendingRetryFocus = true;
    if (this.channel.error() || !this.channel.channelPayload()) {
      this.loadAndValidate();
    } else {
      this.channel.retryPricingLoad();
    }
    this.scheduleRetryFocus();
  }

  /** Returns focus to Try again if it is still on the page, otherwise to the primary action. */
  private scheduleRetryFocus(): void {
    const restore = () => this.restoreFocusAfterRetry();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(restore);
    } else {
      queueMicrotask(restore);
    }
  }

  private restoreFocusAfterRetry(): void {
    if (typeof document === 'undefined') {
      return;
    }
    const tryAgain = document.querySelector('.rr-co-callout__btn') as HTMLElement | null;
    if (tryAgain) {
      tryAgain.focus();
      return;
    }
    const submit = document.querySelector(
      'app-channel-guest-form button[type="submit"]',
    ) as HTMLButtonElement | null;
    if (submit && !submit.disabled) {
      submit.focus();
      return;
    }
    // The primary button is disabled while the price is being checked, so return to the form.
    document.getElementById('rr-guest-name')?.focus();
  }
}
