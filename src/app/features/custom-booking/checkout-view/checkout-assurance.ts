import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER } from '../../../core/booking/channel/booking-channel-guest-messages';
import { SITE_PHONE, SITE_PHONE_TEL } from '../../../core/content/site-nav';

/** Reassurance list under the summary (desktop) or above the primary button (mobile). */
@Component({
  selector: 'app-checkout-assurance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="rr-co-assure">
      @if (showStripe()) {
        <li class="rr-co-assure__stripe">
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="square"
            aria-hidden="true"
          >
            <rect x="4.5" y="9" width="11" height="8"></rect>
            <path d="M7 9V6.5a3 3 0 0 1 6 0V9"></path>
          </svg>
          <span>Paid securely through Stripe — we never see your card</span>
        </li>
      }
      <li class="rr-co-assure__policy">
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="square"
          aria-hidden="true"
        >
          <path d="M5 3h7l3 3v11H5z"></path>
          <path d="M8 9.5h4.5M8 12.5h4.5"></path>
        </svg>
        <!-- PLACEHOLDER: cancellation policy wording is waiting on Drake. Do not ship as final copy. -->
        <span
          >Cancellation policy:
          <em class="rr-co-assure__placeholder" data-placeholder="cancellation-policy">{{
            policyPlaceholder
          }}</em></span
        >
      </li>
      <li>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="square"
          aria-hidden="true"
        >
          <path
            d="M6.5 3.5h2.5l1.3 3.6-1.8 1.1a8 8 0 0 0 3.3 3.3l1.1-1.8 3.6 1.3v2.5a1.5 1.5 0 0 1-1.5 1.5A11.5 11.5 0 0 1 5 5a1.5 1.5 0 0 1 1.5-1.5z"
          ></path>
        </svg>
        <span
          >Questions? <a [href]="phoneTel">{{ phone }}</a></span
        >
      </li>
    </ul>
  `,
  styles: `
    :host {
      display: block;
    }
    .rr-co-assure {
      list-style: none;
      margin: 28px 0 0;
      padding: 0 4px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    li {
      display: grid;
      grid-template-columns: 18px minmax(0, 1fr);
      gap: 12px;
      font-family: var(--rr-font-sans);
      font-size: 13px;
      line-height: 1.5;
      color: var(--rr-walnut-soft);
    }
    svg {
      width: 18px;
      height: 18px;
      color: var(--rr-brass);
    }
    a {
      color: var(--rr-oxblood);
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
    }
    .rr-co-assure__placeholder {
      font-family: var(--rr-font);
      font-style: italic;
      font-size: 14px;
      color: var(--rr-muted);
    }
    @media (max-width: 900px) {
      .rr-co-assure {
        margin: 0 0 24px;
        padding: 0;
      }
    }
  `,
})
export class CheckoutAssurance {
  /** Hidden while the price failed or online booking is unavailable (nothing will go to Stripe). */
  readonly showStripe = input(true);
  readonly phone = SITE_PHONE;
  readonly phoneTel = SITE_PHONE_TEL;
  readonly policyPlaceholder = CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER;
}
