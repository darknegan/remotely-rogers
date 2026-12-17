import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { bookingmoodProductId } from '../../../core/booking/bookingmood-products';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import {
  formatDateRangeLabel,
  formatShortDate,
  formatStayDatesLabel,
} from '../../../core/utils/date-utils';
import { formatGuestCount } from '../../../core/utils/guest-label';
import { shortCabinName } from '../../../core/utils/reviews';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { formatCheckoutMoney } from '../checkout-view/checkout-money';
import { injectCheckoutViewState } from '../checkout-view/checkout-view-state';

/** How the price area renders: skeletons while validating, live validated prices, Worker estimates, or dashes. */
export type StaySummaryPriceMode = 'skeleton' | 'priced' | 'estimate' | 'unpriced';

interface StaySummaryLineRow {
  key: string;
  label: string;
  value: string;
}

interface StaySummaryCabinRow {
  key: number;
  name: string;
  guestsLabel: string;
  /** This cabin's own dates; only set when the cabins are not all staying the same nights. */
  stayLabel: string | null;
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

  /** True when the cabins in the cart are not all booked for the same check-in and check-out. */
  readonly staysDiffer = computed(() => {
    const [first, ...rest] = this.group.cartItems();
    return (
      !!first &&
      rest.some(
        (item) =>
          item.selection.arrival.getTime() !== first.selection.arrival.getTime() ||
          item.selection.departure.getTime() !== first.selection.departure.getTime(),
      )
    );
  });

  readonly datesLabel = computed(() => {
    if (this.staysDiffer()) {
      const stays = this.group.cartItems().map((item) => item.selection);
      const start = stays.reduce((a, b) => (b.arrival < a ? b.arrival : a), stays[0].arrival);
      const end = stays.reduce((a, b) => (b.departure > a ? b.departure : a), stays[0].departure);
      return `${formatShortDate(start)} – ${formatShortDate(end)} · dates vary by cabin`;
    }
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
    const differ = this.staysDiffer();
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
        stayLabel: differ
          ? formatDateRangeLabel(item.selection.arrival, item.selection.departure)
          : null,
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

  /** True when Bookingmood itemized every cabin's price (rent and fee lines), not the fallback. */
  readonly itemized = computed(
    () => this.priceMode() === 'priced' && this.channel.checkoutPriceBreakdown()?.itemized === true,
  );

  readonly subtotalLabel = computed(
    () => `${this.itemized() ? 'Nightly subtotal' : 'Subtotal'} · ${this.cabinCountLabel()}`,
  );

  /** Itemized only: one row per Bookingmood fee (cleaning, pet, ...), with how many cabins carry it. */
  readonly feeRows = computed((): StaySummaryLineRow[] => {
    const breakdown = this.channel.checkoutPriceBreakdown();
    if (!this.itemized() || !breakdown) {
      return [];
    }
    return breakdown.feeLines.map((fee) => ({
      key: fee.key,
      label: fee.count > 1 ? `${fee.label} × ${fee.count}` : fee.label,
      value: formatCheckoutMoney(fee.dollars),
    }));
  });

  /** Itemized only: Bookingmood's `price.tax`, summed over the cabins; hidden when zero. */
  readonly tax = computed(() => {
    const breakdown = this.channel.checkoutPriceBreakdown();
    if (!this.itemized() || !breakdown || breakdown.taxDollars <= 0) {
      return null;
    }
    return formatCheckoutMoney(breakdown.taxDollars);
  });

  /**
   * Fallback only (no price lines): one "Taxes & fees" row, shown when the validated price
   * actually carries taxes or fees.
   */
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
