import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { TURNSTILE_ALWAYS_PASS_SITE_KEY } from './turnstile.constants';
import { CheckoutTurnstileService } from './checkout-turnstile.service';

describe('CheckoutTurnstileService', () => {
  let service: CheckoutTurnstileService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [CheckoutTurnstileService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CheckoutTurnstileService);
    http = TestBed.inject(HttpTestingController);
    environment.turnstileSiteKey = TURNSTILE_ALWAYS_PASS_SITE_KEY;
  });

  afterEach(() => {
    http.verify();
    environment.turnstileSiteKey = TURNSTILE_ALWAYS_PASS_SITE_KEY;
  });

  it('uses configured turnstileSiteKey without calling public-config', async () => {
    const host = document.createElement('div');
    window.turnstile = {
      render: vi.fn(() => 'widget-1'),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    await service.mount(host);
    expect(window.turnstile.render).toHaveBeenCalled();
    http.expectNone(`${environment.apiBaseUrl}/api/booking/public-config`);
  });
});