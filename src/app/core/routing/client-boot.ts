import { bootstrapApplication } from '@angular/platform-browser';

import { appConfig } from '../../app.config';
import { App } from '../../app';
import { defaultClientPrefetch } from './client-boot-prefetch';

export type ClientBootDeps = {
  pathname: string;
  prefetch: (pathname: string) => Promise<void>;
  bootstrapApp: () => Promise<unknown>;
};

export async function runClientBootWith(deps: ClientBootDeps): Promise<void> {
  try {
    await deps.prefetch(deps.pathname);
  } catch (error) {
    console.warn('[rr] route chunk prefetch failed; booting anyway', error);
  }
  await deps.bootstrapApp();
}

export async function runClientBoot(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    await bootstrapApplication(App, appConfig);
    return;
  }
  await runClientBootWith({
    pathname: window.location.pathname,
    prefetch: async (pathname) => {
      await defaultClientPrefetch(pathname);
    },
    bootstrapApp: () => bootstrapApplication(App, appConfig),
  });
}
