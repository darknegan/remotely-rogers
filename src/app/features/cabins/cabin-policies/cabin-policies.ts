import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CABIN_POLICIES, CabinListing, fillFromPrice } from '../../../core/content/cabin-catalog';
import {
  SITE_EMAIL,
  SITE_EMAIL_MAILTO,
  SITE_PHONE,
  SITE_PHONE_TEL,
} from '../../../core/content/site-nav';
import { RrIcon } from '../../../shared/rr-icon/rr-icon';

/** Policy cards with the cancellation timeline, and the host. */
@Component({
  selector: 'app-cabin-policies',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RrIcon],
  templateUrl: './cabin-policies.html',
  styleUrl: './cabin-policies.scss',
  // No box of its own: the two sections are laid out by the page like direct children.
  host: { style: 'display: contents' },
})
export class CabinPolicies {
  readonly cabin = input.required<CabinListing>();
  readonly messageHostHref = input.required<string>();
  /** First section index in the page flow (policies = start, host = start + 1). Default 7 preserves legacy numbering. */
  readonly sectionStart = input(7);

  readonly policiesSectionNo = computed(() => String(this.sectionStart()).padStart(2, '0'));
  readonly hostSectionNo = computed(() => String(this.sectionStart() + 1).padStart(2, '0'));

  readonly policies = CABIN_POLICIES;
  readonly email = SITE_EMAIL;
  readonly emailHref = SITE_EMAIL_MAILTO;
  readonly phone = SITE_PHONE;
  readonly phoneHref = SITE_PHONE_TEL;

  readonly ratesFigure = computed(() =>
    fillFromPrice(this.policies.rates.figure, this.cabin().nightlyFrom),
  );
  readonly ratesText = computed(() =>
    fillFromPrice(this.policies.rates.text, this.cabin().nightlyFrom),
  );
}
