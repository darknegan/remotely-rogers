import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="rr-section">
      <h1>Page not found</h1>
      <p>We could not find that page. Try the cabins listing or return home.</p>
      <p>
        <a class="rr-btn" routerLink="/">Home</a>
        <a class="rr-btn" routerLink="/cabins">All cabins</a>
      </p>
    </section>
  `,
})
export class NotFound {}