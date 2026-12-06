import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  syncChannelFromGroupBooking,
  syncGroupFromChannelBooking,
} from '../../../core/booking/group-booking-channel-sync';
import {
  CHECKOUT_FAILED_BODY,
  CHECKOUT_FAILED_TITLE,
  CHECKOUT_HANDOFF_BODY,
  CHECKOUT_HANDOFF_TITLE,
  CHECKOUT_NOT_BOOKABLE_BODY,
  CHECKOUT_NOT_BOOKABLE_TITLE,
  CHECKOUT_PRICE_FAILED_BODY,
  CHECKOUT_PRICE_FAILED_TITLE,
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
    checkoutFailedTitle: CHECKOUT_FAILED_TITLE,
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

  protected readonly stayBlockedMessage = computed(
    () => this.channel.rangeConflictError() ?? this.channel.minStayError(),
  );

  ngOnInit(): void {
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
    if (this.channel.error() || !this.channel.channelPayload()) {
      this.loadAndValidate();
      return;
    }
    this.channel.retryPricingLoad();
  }
}
