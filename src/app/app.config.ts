import { APP_INITIALIZER, ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { providePrimeNG } from 'primeng/config';

import { readPrimengLicenseKey } from './core/theme/primeng-license-key';
import { RemotelyRogersPreset } from './core/theme/remotely-rogers-preset';
import { routes } from './app.routes';
import { SeoService } from './core/seo/seo.service';

const primengLicense = readPrimengLicenseKey();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideClientHydration(withEventReplay()),
    provideHttpClient(withFetch()),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'enabled',
        anchorScrolling: 'enabled',
      }),
    ),
    provideAnimationsAsync(),
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: (seo: SeoService) => () => seo.listen(),
      deps: [SeoService],
    },
    providePrimeNG({
      ...(primengLicense ? { license: primengLicense } : {}),
      theme: {
        preset: RemotelyRogersPreset,
        options: {
          darkModeSelector: false,
        },
      },
    }),
  ],
};
