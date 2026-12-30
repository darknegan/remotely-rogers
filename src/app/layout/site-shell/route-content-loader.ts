import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-route-content-loader',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'rr-route-content-loader',
    role: 'status',
    'aria-live': 'polite',
  },
  template: `
    <span class="rr-route-content-loader__mark" aria-hidden="true"></span>
    <span class="rr-route-content-loader__label">Loading page…</span>
  `,
  styleUrl: './route-content-loader.scss',
})
export class RouteContentLoader {}
