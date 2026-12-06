import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  syncChannelFromGroupBooking,
  syncGroupFromChannelBooking,
} from '../../../core/booking/group-booking-channel-sync';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { formatDateRangeLabel } from '../../../core/utils/date-utils';
import { formatGuestCount } from '../../../core/utils/guest-label';
import { shortCabinName } from '../../../core/utils/reviews';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { BookingProgress } from '../booking-progress/booking-progress';
import { ChannelGuestForm } from '../channel-guest-form/channel-guest-form';
import { PriceSummary } from '../price-summary/price-summary';

@Component({
  selector: 'app-custom-checkout-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, BookingProgress, ChannelGuestForm, PriceSummary],
  templateUrl: './custom-checkout-summary.html',
  styleUrl: './custom-checkout-summary.scss',
})
export class CustomCheckoutSummary implements OnInit {
  protected readonly group = inject(BookingStateService);
  protected readonly channel = inject(BookingChannelStateService);
  readonly formatGuestCount = formatGuestCount;
  readonly formatDateRangeLabel = formatDateRangeLabel;
  readonly shortName = shortCabinName;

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
}