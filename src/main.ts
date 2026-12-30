import { bootstrapApplication } from '@angular/platform-browser';

import { appConfig } from './app/app.config';
import { App } from './app/app';
import { prefetchPrerenderRouteChunk } from './app/core/routing/prefetch-prerender-route';

async function boot(): Promise<void> {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    await prefetchPrerenderRouteChunk(window.location.pathname);
  }
  await bootstrapApplication(App, appConfig);
}

boot().catch((err) => console.error(err));