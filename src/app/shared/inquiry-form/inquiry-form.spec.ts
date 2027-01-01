import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { InquiryForm } from './inquiry-form';

const URL = `${environment.apiBaseUrl}/api/inquiry`;

describe('InquiryForm', () => {
  let fixture: ComponentFixture<InquiryForm>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [InquiryForm],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(InquiryForm);
    http = TestBed.inject(HttpTestingController);
  });

  function fill(): void {
    fixture.componentInstance.form.patchValue({
      email: 'guest@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      checkIn: new Date(2027, 1, 3),
      date: new Date(2027, 1, 4),
      notes: 'Hello',
    });
  }

  it('sends nothing until email and name are present', async () => {
    await fixture.componentInstance.submit();
    http.expectNone(URL);
    expect(fixture.componentInstance.sent()).toBe(false);
  });

  it('says the message was received only after the server accepts it', async () => {
    fill();
    const done = fixture.componentInstance.submit();
    void fixture.componentInstance.submit();
    const request = http.expectOne(URL);
    expect(request.request.body).toMatchObject({
      variant: 'contact',
      email: 'guest@example.com',
      date: '2027-02-04',
      notes: 'Hello',
    });
    expect(request.request.body).not.toHaveProperty('checkIn');
    expect(fixture.componentInstance.sent()).toBe(false);

    request.flush({ sent: true });
    await done;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Message received');
  });

  it('sends stay details for a work inquiry', async () => {
    fixture.componentRef.setInput('variant', 'work');
    fill();
    const done = fixture.componentInstance.submit();
    const request = http.expectOne(URL);
    expect(request.request.body).toMatchObject({ variant: 'work', guests: 2, checkIn: '2027-02-03' });
    request.flush({ sent: true });
    await done;
  });

  it('keeps the message and offers phone and email when sending fails', async () => {
    fill();
    const done = fixture.componentInstance.submit();
    http.expectOne(URL).flush({ error: 'x' }, { status: 503, statusText: 'Unavailable' });
    await done;
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).not.toContain('Message received');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be sent');
    expect(page.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(fixture.componentInstance.form.controls.notes.value).toBe('Hello');
  });
});
