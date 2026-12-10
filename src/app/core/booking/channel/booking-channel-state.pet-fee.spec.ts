import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import { BOOKINGMOOD_PRODUCT_IDS } from '../bookingmood-products';
import { buildCartKey } from './booking-channel-cart-key';
import { GUEST_PRICE_CHANGED_MESSAGE } from './booking-channel-guest-messages';
import { BookingChannelStateService } from './booking-channel-state.service';
import { BookingmoodChannelClient } from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import {
  BookingmoodCartItemRequest,
  BookingmoodCartValidateItem,
  BookingmoodFormService,
} from './bookingmood-channel.types';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
/** Mock service ids: the live Bookingmood services do not exist yet. */
const PET_ID = 'svc-pet-mock';
const CLEANING_ID = 'svc-cleaning-mock';
const [P1, P2, P3] = [1, 2, 3].map((cabinId) => BOOKINGMOOD_PRODUCT_IDS[cabinId]!);

const CONTACT: BookingmoodFormService[] = [
  { id: 'svc-name', type: 'name' },
  { id: 'svc-email', type: 'email' },
  { id: 'svc-phone', type: 'phone' },
];
const FEES: BookingmoodFormService[] = [
  { id: CLEANING_ID, type: 'fee', label: { default: 'Cleaning fee' }, tax_ids: ['tax-mock'] },
  { id: PET_ID, type: 'checkbox', label: { default: 'Bringing a pet?' }, tax_ids: ['tax-mock'] },
];

function product(id: string, name: string, services: BookingmoodFormService[]) {
  return { id, name: { default: name }, capacity: { [GROUP_ID]: { min: 1, max: 4 } }, services };
}

/**
 * Mocked `POST …/cart/validate`: $140 rent + $75 cleaning per item, + $50 when the item's
 * form_values carry `[PET_ID]: true`, tax as Bookingmood would return it (9.5%, in cents).
 */
function mockValidate(items: BookingmoodCartItemRequest[], rentCents = 14000) {
  return {
    cartValid: true,
    items: items.map((item): BookingmoodCartValidateItem => {
      const withPet = item.form_values[PET_ID] === true;
      const subtotal = rentCents + 7500 + (withPet ? 5000 : 0);
      const tax = Math.round(subtotal * 0.095);
      return {
        id: item.id,
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: {
          currency: 'USD',
          deposit: 0,
          subtotal,
          tax,
          total: subtotal + tax,
          lines: [
            { amount: rentCents, fee_type: 'fee', item_type: 'rent', name: { default: 'Rent' } },
            {
              amount: 7500,
              item_type: 'service',
              name: { default: 'Cleaning fee' },
              service_id: CLEANING_ID,
            },
            ...(withPet
              ? [
                  {
                    amount: 5000,
                    item_type: 'service',
                    name: { default: 'Pet fee' },
                    service_id: PET_ID,
                  },
                ]
              : []),
          ],
        },
      };
    }),
  };
}

describe('BookingChannelStateService optional per-cabin pet fee', () => {
  let state: BookingChannelStateService;
  let validateSpy: ReturnType<typeof vi.spyOn>;
  let checkoutSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = true;
    validateSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'validateCart')
      .mockImplementation(async (_channelId, items) => mockValidate(items) as never);
    // Never reaches Bookingmood: checkout stays in flight so the payload can be inspected.
    checkoutSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'cartCheckout')
      .mockImplementation(() => new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    state.channelPayload.set({
      channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: true },
      organization: { capacity_groups: [{ id: GROUP_ID }] },
      products: [
        product(P1, 'Black Gum Getaway', [...CONTACT, ...FEES]),
        product(P2, 'Dogwood Den', [...CONTACT, ...FEES]),
        // Not linked to the pet service: no pet box, never a pet value.
        product(P3, 'Hickory Hollow', [...CONTACT, FEES[0]!]),
      ],
    });
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 8));
    state.selectedProductIds.set([P1, P2, P3]);
    for (const id of [P1, P2, P3]) {
      state.seedOccupancy(id);
    }
    state.rangeConflictError.set(null);
    validateSpy.mockClear();
  });

  afterEach(() => {
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = false;
    vi.restoreAllMocks();
  });

  async function validated(): Promise<void> {
    state.validateCart();
    await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));
  }

  const lastValidateItems = () => validateSpy.mock.calls.at(-1)![1] as BookingmoodCartItemRequest[];

  describe('with no pet service configured (production today)', () => {
    it('offers no pet option and never sends a pet value', () => {
      expect(environment.bookingmoodPetServiceId).toBe('');
      expect(state.petServiceId()).toBe('');
      expect(state.petOptionProductIds()).toEqual([]);
      state.petByProduct.set({ [P1]: true });
      state.setPetForProduct(P1, true);
      expect(validateSpy).not.toHaveBeenCalled();
      expect(state.buildCartItems().map((item) => item.form_values)).toEqual([{}, {}, {}]);
    });
  });

  describe('with the pet service configured', () => {
    beforeEach(() => {
      state.petServiceId.set(PET_ID);
    });

    it('offers the pet box only on cabins linked to the pet checkbox service', () => {
      expect(state.petOptionProductIds()).toEqual([P1, P2]);
      expect(state.petServiceForProduct(P3)).toBeNull();
      // A configured id that is not a checkbox service is not a pet option.
      state.petServiceId.set(CLEANING_ID);
      expect(state.petOptionProductIds()).toEqual([]);
    });

    it('ticking a pet changes the cart key, drops the old price and re-validates with the pet value', async () => {
      await validated();
      const before = buildCartKey(state.buildCartItems());
      validateSpy.mockClear();

      state.setPetForProduct(P2, true);

      expect(buildCartKey(state.buildCartItems())).not.toBe(before);
      expect(state.validatedItems()).toBeNull();
      expect(state.canContinueToPayment()).toBe(false);
      expect(validateSpy).toHaveBeenCalledTimes(1);
      expect(lastValidateItems().map((item) => item.form_values)).toEqual([
        {},
        { [PET_ID]: true },
        {},
      ]);
      await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));

      // Clearing it again re-prices without the pet fee.
      validateSpy.mockClear();
      state.setPetForProduct(P2, false);
      expect(validateSpy).toHaveBeenCalledTimes(1);
      expect(lastValidateItems().map((item) => item.form_values)).toEqual([{}, {}, {}]);
      expect(buildCartKey(state.buildCartItems())).toBe(before);
    });

    it('ignores a repeated tick, a cabin without the service, and toggles during checkout', () => {
      state.setPetForProduct(P1, true);
      validateSpy.mockClear();
      state.setPetForProduct(P1, true);
      state.setPetForProduct(P3, true);
      expect(validateSpy).not.toHaveBeenCalled();
      expect(state.petSelected(P3)).toBe(false);

      state.checkingOut.set(true);
      state.setPetForProduct(P1, false);
      expect(state.petSelected(P1)).toBe(true);
      expect(validateSpy).not.toHaveBeenCalled();
    });

    it('multi-cabin cart with a pet in only some cabins: per-item pet values and a per-cabin breakdown', async () => {
      state.setPetForProduct(P1, true);
      await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));

      expect(state.buildCartItems().map((item) => [item.product_id, item.form_values])).toEqual([
        [P1, { [PET_ID]: true }],
        [P2, {}],
        [P3, {}],
      ]);
      const breakdown = state.checkoutPriceBreakdown()!;
      expect(breakdown.itemized).toBe(true);
      expect(breakdown.subtotalDollars).toBe(420);
      expect(breakdown.feeLines).toEqual([
        { key: CLEANING_ID, label: 'Cleaning fee', count: 3, dollars: 225 },
        { key: PET_ID, label: 'Pet fee', count: 1, dollars: 50 },
      ]);
      // Bookingmood's tax per item, summed: 2518 + 2043 + 2043 cents.
      expect(breakdown.taxDollars).toBe(66.04);
      expect(breakdown.totalDollars).toBe(761.04);
    });

    it('sends checkout exactly the form_values of the last validate (re-validating once the guest details are in)', async () => {
      state.setPetForProduct(P2, true);
      await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));
      validateSpy.mockClear();

      void state.continueToPayment({
        'svc-name': 'Pat Guest',
        'svc-email': 'pat@example.com',
        'svc-phone': '555-0100',
      });
      await vi.waitFor(() => expect(checkoutSpy).toHaveBeenCalledTimes(1));

      expect(validateSpy).toHaveBeenCalledTimes(1);
      const validatedItems = lastValidateItems();
      const checkoutItems = checkoutSpy.mock.calls[0]![1] as BookingmoodCartItemRequest[];
      expect(checkoutItems).toEqual(validatedItems);
      expect(checkoutItems.map((item) => item.form_values)).toEqual(
        validatedItems.map((item) => item.form_values),
      );
      expect(checkoutItems[1]!.form_values).toEqual({
        'svc-name': 'Pat Guest',
        'svc-email': 'pat@example.com',
        'svc-phone': '555-0100',
        [PET_ID]: true,
      });
      expect(checkoutItems[0]!.form_values[PET_ID]).toBeUndefined();
    });

    it('does not validate again when the validated payload already matches checkout', async () => {
      state.formValues.set({ 'svc-name': 'Pat Guest' });
      state.setPetForProduct(P1, true);
      await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));
      validateSpy.mockClear();

      void state.continueToPayment({ 'svc-name': 'Pat Guest' });
      await vi.waitFor(() => expect(checkoutSpy).toHaveBeenCalledTimes(1));
      expect(validateSpy).not.toHaveBeenCalled();
      expect(checkoutSpy.mock.calls[0]![1]).toEqual(state.buildCartItems());
    });

    it('stops before checkout when the final validate returns a different total', async () => {
      state.setPetForProduct(P1, true);
      await vi.waitFor(() => expect(state.hasValidatedPricing()).toBe(true));
      validateSpy.mockImplementation(
        async (_channelId: string, items: BookingmoodCartItemRequest[]) =>
          mockValidate(items, 15000) as never,
      );

      await state.continueToPayment({ 'svc-name': 'Pat Guest' });

      expect(checkoutSpy).not.toHaveBeenCalled();
      expect(state.checkoutError()).toBe(GUEST_PRICE_CHANGED_MESSAGE);
      expect(state.checkoutPriceBreakdown()!.subtotalDollars).toBe(450);
      expect(state.checkingOut()).toBe(false);
    });

    it('stops before checkout when the final validate fails', async () => {
      await validated();
      validateSpy.mockRejectedValue(new Error('network'));

      await state.continueToPayment({ 'svc-name': 'Pat Guest' });

      expect(checkoutSpy).not.toHaveBeenCalled();
      expect(state.canContinueToPayment()).toBe(false);
    });
  });
});
