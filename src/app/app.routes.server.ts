import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: 'preview/activities', renderMode: RenderMode.Prerender },
  { path: 'preview/recommendations', renderMode: RenderMode.Prerender },
  { path: 'preview/work-stays', renderMode: RenderMode.Prerender },
  { path: 'preview/reviews', renderMode: RenderMode.Prerender },
  { path: 'group-booking/checkout/**', renderMode: RenderMode.Client },
  { path: 'group-booking/status/**', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Server },
];
