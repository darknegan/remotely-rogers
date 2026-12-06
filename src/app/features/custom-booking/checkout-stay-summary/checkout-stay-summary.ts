import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { bookingmoodProductId } from '../../../core/booking/bookingmood-products';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { formatStayDatesLabel } from '../../../core/utils/date-utils';
import { formatGuestCount } from '../../../core/utils/guest-label';
import { shortCabinName } from '../../../core/utils/reviews';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { formatCheckoutMoney } from '../checkout-view/checkout-money';
import { injectCheckoutViewState } from '../checkout-view/checkout-view-state';

/** How the price area renders: skeletons while validating, live validated prices, Worker estimates, or dashes. */
export type StaySummaryPriceMode = 'skeleton' | 'priced' | 'estimate' | 'unpriced';

interface StaySummaryCabinRow {
  key: number;
  name: string;
  guestsLabel: string;
  imageUrl: string | null;
  price: string | null;
}

/**
 * Trip summary card for the checkout page. `desktop` = ruled card in the right column; `mobile` =
 * collapsed card above the form with a "View breakdown" toggle. Prices come only from the live
 * cart validate (`checkoutPriceBreakdown`); when booking is unavailable online the Worker quote
 * is shown as an estimate instead of dashes.
 */
@Component({
  selector: 'app-checkout-stay-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  templateUrl: './checkout-stay-summary.html',
  styleUrl: './checkout-stay-summary.scss',
})
export class CheckoutStaySummary {
  private readonly group = inject(BookingStateService);
  private readonly channel = inject(BookingChannelStateService);
  private readonly view = injectCheckoutViewState();

  readonly variant = input<'desktop' | 'mobile'>('desktop');
  readonly breakdownOpen = signal(false);

  readonly datesLabel = computed(() => {
    const checkIn = this.channel.checkIn();
    const checkOut = this.channel.checkOut();
    if (checkIn && checkOut) {
      return formatStayDatesLabel(checkIn, checkOut);
    }
    const first = this.group.cartItems()[0];
    return first ? formatStayDatesLabel(first.selection.arrival, first.selection.departure) : '';
  });

  readonly guestsLabel = computed(() =>
    formatGuestCount(this.group.cartItems().reduce((sum, item) => sum + item.guests, 0)),
  );

  readonly cabinCount = computed(() => this.group.cartItems().length);
  readonly cabinCountLabel = computed(() =>
    this.cabinCount() === 1 ? '1 cabin' : `${this.cabinCount()} cabins`,
  );
  readonly cabinNames = computed(() =>
    this.group
      .cartItems()
      .map((item) => shortCabinName(item.cabin.name))
      .join(' + '),
  );
  readonly firstImage = computed(() => this.group.cartItems()[0]?.cabin.imageUrl ?? null);

  readonly priceMode = computed((): StaySummaryPriceMode => {
    if (this.channel.checkoutPriceBreakdown()) {
      return 'priced';
    }
    const view = this.view();
    if (view === 'loading' || this.channel.validating() || this.channel.loading()) {
      return 'skeleton';
    }
    if (view === 'not-bookable' && this.channel.summaryTotalDollars() > 0) {
      return 'estimate';
    }
    return 'unpriced';
  });

  readonly rows = computed((): StaySummaryCabinRow[] => {
    const mode = this.priceMode();
    const breakdown = this.channel.checkoutPriceBreakdown();
    const estimates = this.channel.summaryPriceLines();
    return this.group.cartItems().map((item) => {
      const productId = bookingmoodProductId(item.cabin.id);
      let price: string | null = null;
      if (mode === 'priced') {
        const line = breakdown?.lines.find((row) => row.productId === productId);
        price = line && line.subtotalDollars > 0 ? formatCheckoutMoney(line.subtotalDollars) : null;
      } else if (mode === 'estimate') {
        const line = estimates.find((row) => row.productId === productId);
        price = line?.hasPrice ? formatCheckoutMoney(line.subtotalDollars) : null;
      }
      return {
        key: item.cabin.id,
        name: shortCabinName(item.cabin.name),
        guestsLabel: formatGuestCount(item.guests),
        imageUrl: item.cabin.imageUrl ?? null,
        price,
      };
    });
  });

  readonly subtotal = computed(() => {
    const mode = this.priceMode();
    if (mode === 'priced') {
      return formatCheckoutMoney(this.channel.checkoutPriceBreakdown()!.subtotalDollars);
    }
    if (mode === 'estimate') {
      return formatCheckoutMoney(this.channel.summaryTotalDollars());
    }
    return null;
  });

  /** Only shown when the validated price actually carries taxes or fees. */
  readonly taxesAndFees = computed(() => {
    const breakdown = this.channel.checkoutPriceBreakdown();
    if (this.priceMode() !== 'priced' || !breakdown || breakdown.taxesAndFeesDollars <= 0) {
      return null;
    }
    return formatCheckoutMoney(breakdown.taxesAndFeesDollars);
  });

  readonly showTaxesRow = computed(() => {
    const mode = this.priceMode();
    return mode === 'skeleton' || mode === 'unpriced' || this.taxesAndFees() !== null;
  });

  readonly total = computed(() => {
    const mode = this.priceMode();
    if (mode === 'priced') {
      return formatCheckoutMoney(this.channel.checkoutPriceBreakdown()!.totalDollars);
    }
    if (mode === 'estimate') {
      return formatCheckoutMoney(this.channel.summaryTotalDollars());
    }
    return null;
  });

  readonly totalLabel = computed(() =>
    this.priceMode() === 'estimate' ? 'Estimated total' : 'Total',
  );

  toggleBreakdown(): void {
    this.breakdownOpen.update((open) => !open);
  }
}
