import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { firstValueFrom } from 'rxjs';

import { CABIN_LISTINGS } from '../../core/content/cabin-catalog';
import {
  SITE_EMAIL,
  SITE_EMAIL_MAILTO,
  SITE_PHONE,
  SITE_PHONE_TEL,
} from '../../core/content/site-nav';
import { INQUIRY_MAX_LENGTH, InquiryRequest } from '../../core/models/inquiry.models';
import { InquiryApiService } from '../../core/services/inquiry-api.service';
import { toDateKey } from '../../core/utils/date-utils';

@Component({
  selector: 'app-inquiry-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Button, DatePicker, InputText, Message, Select, Textarea],
  templateUrl: './inquiry-form.html',
})
export class InquiryForm {
  readonly variant = input<'work' | 'contact'>('contact');
  readonly sent = signal(false);
  readonly sending = signal(false);
  /** Why the last attempt failed; the form keeps what the guest typed. */
  readonly error = signal<string | null>(null);
  readonly maxLength = INQUIRY_MAX_LENGTH;
  readonly phone = SITE_PHONE;
  readonly phoneHref = SITE_PHONE_TEL;
  readonly email = SITE_EMAIL;
  readonly emailHref = SITE_EMAIL_MAILTO;
  readonly cabins = CABIN_LISTINGS.map((cabin) => ({ label: cabin.name, value: cabin.slug }));
  readonly times = [
    '00:00 - 02:00',
    '02:00 - 04:00',
    '04:00 - 06:00',
    '06:00 - 08:00',
    '08:00 - 10:00',
    '10:00 - 12:00',
    '12:00 - 14:00',
    '14:00 - 16:00',
    '16:00 - 18:00',
    '18:00 - 20:00',
    '20:00 - 22:00',
    '22:00 - 00:00',
  ].map((label) => ({ label, value: label }));

  private readonly api = inject(InquiryApiService);
  private readonly formBuilder = inject(FormBuilder);
  readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    phone: [''],
    guests: [2],
    checkIn: [null as Date | null],
    checkOut: [null as Date | null],
    date: [null as Date | null],
    time: [''],
    rental: [''],
    notes: [''],
    website: [''],
  });

  async submit(): Promise<void> {
    if (this.sending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.sending.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.send(this.buildRequest()));
      this.sent.set(true);
    } catch (error) {
      this.error.set(inquiryErrorMessage(error));
    } finally {
      this.sending.set(false);
    }
  }

  private buildRequest(): InquiryRequest {
    const value = this.form.getRawValue();
    const dateKey = (date: Date | null) => (date ? toDateKey(date) : undefined);
    const shared = {
      variant: this.variant(),
      email: value.email,
      firstName: value.firstName,
      lastName: value.lastName,
      phone: value.phone,
      rental: value.rental,
      notes: value.notes,
      website: value.website,
    };
    return this.variant() === 'work'
      ? {
          ...shared,
          guests: value.guests,
          checkIn: dateKey(value.checkIn),
          checkOut: dateKey(value.checkOut),
        }
      : { ...shared, date: dateKey(value.date), time: value.time };
  }
}

function inquiryErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 400 && typeof error.error?.error === 'string') {
      return error.error.error;
    }
    if (error.status === 429) {
      return 'Too many messages in a short time. Wait a minute and try again.';
    }
  }
  return 'Your message could not be sent.';
}
