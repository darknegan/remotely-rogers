import { describe, expect, it } from 'vitest';

import {
  buildFormValuesForCart,
  findCheckboxService,
  formatFormValueForDisplay,
} from './booking-channel-form-values';
import { BookingmoodFormService } from './bookingmood-channel.types';

const services: BookingmoodFormService[] = [
  { id: 'name-id', type: 'name', label: { default: 'Name' } },
  { id: 'email-id', type: 'email', label: { default: 'Email' } },
  { id: 'addr-id', type: 'address', label: { default: 'Address' } },
];

describe('buildFormValuesForCart', () => {
  it('maps address to { street, city, zip, country } by service id', () => {
    const mapped = buildFormValuesForCart(services, {
      'name-id': 'Jordan Ellis',
      'email-id': 'jordan.ellis@example.com',
      'addr-id': {
        street: '214 Maple Street',
        city: 'Fayetteville',
        zip: '72701',
        country: 'United States',
      },
    });
    expect(mapped['addr-id']).toEqual({
      street: '214 Maple Street',
      city: 'Fayetteville',
      zip: '72701',
      country: 'United States',
    });
    expect(mapped['name-id']).toBe('Jordan Ellis');
  });
});

describe('buildFormValuesForCart non-string values', () => {
  const extras: BookingmoodFormService[] = [
    { id: 'name-id', type: 'name' },
    { id: 'pet-id', type: 'checkbox', label: { default: 'Bringing a pet?' } },
    { id: 'count-id', type: 'number' },
    { id: 'flag-id', type: 'text' },
    { id: 'note-id', type: 'text' },
  ];

  it('keeps booleans and numbers instead of dropping them, and drops null like main does', () => {
    const mapped = buildFormValuesForCart(extras, {
      'name-id': '  Jordan Ellis ',
      'pet-id': true,
      'count-id': 2,
      'flag-id': false,
      'note-id': null,
    });
    // Bookingmood's form_values has no null: it never goes out.
    expect(mapped).toEqual({
      'name-id': 'Jordan Ellis',
      'pet-id': true,
      'count-id': 2,
      'flag-id': false,
    });
    expect('note-id' in mapped).toBe(false);
    expect(JSON.stringify(mapped)).not.toContain('null');
  });

  it('keeps zero and false, which are falsy but real values', () => {
    const mapped = buildFormValuesForCart(extras, { 'count-id': 0, 'pet-id': false });
    expect(mapped).toEqual({ 'count-id': 0, 'pet-id': false });
  });

  it('still drops blank strings, undefined, NaN and values for unknown services', () => {
    const mapped = buildFormValuesForCart(extras, {
      'name-id': '   ',
      'count-id': Number.NaN,
      'unknown-id': true,
      ...({ 'note-id': undefined } as unknown as Record<string, string>),
    });
    expect(mapped).toEqual({});
  });

  it('only sends booleans for a checkbox service', () => {
    expect(buildFormValuesForCart(extras, { 'pet-id': 'yes' })).toEqual({});
    expect(buildFormValuesForCart(extras, { 'pet-id': 1 })).toEqual({});
    expect(buildFormValuesForCart(extras, { 'pet-id': true })).toEqual({ 'pet-id': true });
  });
});

describe('findCheckboxService', () => {
  const offered: BookingmoodFormService[] = [
    { id: 'name-id', type: 'name' },
    { id: 'cleaning-id', type: 'fee', tax_ids: ['tax-1'] },
    { id: 'pet-id', type: 'checkbox', tax_ids: ['tax-1'] },
  ];

  it('finds the configured checkbox service', () => {
    expect(findCheckboxService(offered, 'pet-id')?.id).toBe('pet-id');
  });

  it('returns null when no id is configured, the id is unknown, or the service is not a checkbox', () => {
    expect(findCheckboxService(offered, '')).toBeNull();
    expect(findCheckboxService(offered, null)).toBeNull();
    expect(findCheckboxService(offered, 'missing-id')).toBeNull();
    expect(findCheckboxService(offered, 'cleaning-id')).toBeNull();
    expect(findCheckboxService(undefined, 'pet-id')).toBeNull();
  });
});

describe('formatFormValueForDisplay', () => {
  it('joins address parts for review', () => {
    const text = formatFormValueForDisplay(services[2]!, {
      street: '214 Maple Street',
      city: 'Fayetteville',
      zip: '72701',
      country: 'United States',
    });
    expect(text).toContain('Fayetteville');
    expect(text).toContain('72701');
  });

  it('shows checkbox and number values', () => {
    const pet: BookingmoodFormService = { id: 'pet-id', type: 'checkbox' };
    expect(formatFormValueForDisplay(pet, true)).toBe('Yes');
    expect(formatFormValueForDisplay(pet, false)).toBe('No');
    expect(formatFormValueForDisplay({ id: 'n', type: 'number' }, 3)).toBe('3');
    expect(formatFormValueForDisplay(pet, null)).toBe('—');
  });
});
