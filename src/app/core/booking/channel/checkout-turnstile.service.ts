import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  TURNSTILE_ALWAYS_PASS_SITE_KEY,
  TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
} from './turnstile.constants';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          action: string;
          callback: (token: string) => void;
          'error-callback'?: () => void;
          'expired-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

@Injectable({ providedIn: 'root' })
export class CheckoutTurnstileService {
  private readonly http = inject(HttpClient);

  readonly token = signal<string | null>(null);
  readonly errored = signal(false);
  readonly ready = signal(false);

  private widgetId: string | null = null;
  private scriptLoading: Promise<void> | null = null;
  private resolvedSiteKey: string | null = null;

  async mount(host: HTMLElement): Promise<void> {
    this.errored.set(false);
    this.token.set(null);
    const siteKey = await this.resolveSiteKey();
    if (!siteKey) {
      this.errored.set(true);
      return;
    }

    await this.loadScript();
    if (!window.turnstile) {
      this.errored.set(true);
      return;
    }

    if (this.widgetId) {
      try {
        window.turnstile.remove(this.widgetId);
      } catch {
        // ignore
      }
      this.widgetId = null;
    }

    host.replaceChildren();
    this.widgetId = window.turnstile.render(host, {
      sitekey: siteKey,
      action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
      callback: (value) => {
        this.token.set(value);
        this.errored.set(false);
        this.ready.set(true);
      },
      'error-callback': () => {
        this.token.set(null);
        this.errored.set(true);
        this.ready.set(false);
      },
      'expired-callback': () => {
        this.token.set(null);
        this.ready.set(false);
      },
    });
    this.ready.set(false);
  }

  reset(): void {
    this.token.set(null);
    this.ready.set(false);
    if (this.widgetId && window.turnstile) {
      window.turnstile.reset(this.widgetId);
    }
  }

  destroy(): void {
    if (this.widgetId && window.turnstile) {
      try {
        window.turnstile.remove(this.widgetId);
      } catch {
        // ignore
      }
    }
    this.widgetId = null;
    this.token.set(null);
    this.ready.set(false);
  }

  private async resolveSiteKey(): Promise<string | null> {
    if (this.resolvedSiteKey) {
      return this.resolvedSiteKey;
    }

    const configured = environment.turnstileSiteKey?.trim();
    if (configured) {
      this.resolvedSiteKey = configured;
      return configured;
    }

    const base = environment.apiBaseUrl?.replace(/\/$/, '') ?? '';
    const configUrl = base ? `${base}/api/booking/public-config` : '/api/booking/public-config';
    try {
      const payload = await firstValueFrom(
        this.http.get<{ turnstileSiteKey?: string }>(configUrl, {
          headers: { 'Cache-Control': 'no-store' },
        }),
      );
      const remote = payload.turnstileSiteKey?.trim();
      if (remote) {
        this.resolvedSiteKey = remote;
        return remote;
      }
    } catch {
      // fall through to test key for local dev without Worker config
    }

    if (!environment.production) {
      this.resolvedSiteKey = TURNSTILE_ALWAYS_PASS_SITE_KEY;
      return TURNSTILE_ALWAYS_PASS_SITE_KEY;
    }

    return null;
  }

  private loadScript(): Promise<void> {
    if (typeof document === 'undefined') {
      return Promise.resolve();
    }
    if (window.turnstile) {
      return Promise.resolve();
    }
    if (this.scriptLoading) {
      return this.scriptLoading;
    }

    const existing = document.querySelector(`script[src^="${TURNSTILE_SCRIPT_SRC}"]`);
    if (existing) {
      this.scriptLoading = new Promise((resolve, reject) => {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('turnstile_script_failed')), {
          once: true,
        });
      });
      return this.scriptLoading;
    }

    this.scriptLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('turnstile_script_failed'));
      document.head.appendChild(script);
    });
    return this.scriptLoading;
  }
}