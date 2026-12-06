import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Checkout step bar: Dates · Details · Review · Payment. Done = brass square + tick, current =
 * oxblood square + number, upcoming = outlined square. On narrow screens only the current label shows.
 * Sits in normal flow under the sticky site header.
 */
@Component({
  selector: 'app-booking-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="rr-booking-progress" aria-label="Checkout progress">
      <ol>
        @for (item of steps; track item.id; let last = $last) {
          <li
            class="rr-booking-progress__step"
            [class.is-done]="step() > item.id"
            [class.is-active]="step() === item.id"
            [attr.aria-current]="step() === item.id ? 'step' : null"
          >
            <span class="rr-booking-progress__mark">
              @if (step() > item.id) {
                <svg
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="square"
                  aria-hidden="true"
                >
                  <path d="M2.5 6.3l2.4 2.4 4.6-5"></path>
                </svg>
              } @else {
                {{ item.id }}
              }
            </span>
            <span class="rr-booking-progress__label">
              {{ item.label }}
              @if (step() > item.id) {
                <span class="rr-booking-progress__sr"> (completed)</span>
              }
            </span>
          </li>
          @if (!last) {
            <li class="rr-booking-progress__sep" aria-hidden="true"></li>
          }
        }
      </ol>
    </nav>
  `,
  styles: `
    :host {
      display: block;
    }
    .rr-booking-progress {
      border-bottom: 1px solid var(--rr-line);
    }
    ol {
      list-style: none;
      margin: 0;
      padding: 22px 64px;
      display: flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
    }
    .rr-booking-progress__step {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: none;
    }
    .rr-booking-progress__mark {
      width: 26px;
      height: 26px;
      display: grid;
      place-items: center;
      flex: none;
      border: 1px solid var(--rr-field-line);
      color: var(--rr-muted);
      font-family: var(--rr-font-sans);
      font-size: 12px;
      font-weight: 600;
    }
    .rr-booking-progress__mark svg {
      width: 12px;
      height: 12px;
    }
    .is-done .rr-booking-progress__mark {
      background: var(--rr-brass);
      border-color: var(--rr-brass);
      color: var(--rr-ivory);
    }
    .is-active .rr-booking-progress__mark {
      background: var(--rr-oxblood);
      border-color: var(--rr-oxblood);
      color: var(--rr-ivory);
    }
    .rr-booking-progress__label {
      font-family: var(--rr-font-sans);
      font-size: 11.5px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      white-space: nowrap;
      color: var(--rr-muted);
    }
    .is-done .rr-booking-progress__label {
      color: var(--rr-walnut-soft);
    }
    .is-active .rr-booking-progress__label {
      color: var(--rr-walnut);
      font-weight: 600;
    }
    .rr-booking-progress__sep {
      flex: 1;
      max-width: 96px;
      min-width: 12px;
      height: 1px;
      background: var(--rr-brass-line);
    }
    .rr-booking-progress__sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    @media (max-width: 900px) {
      ol {
        padding: 14px 20px;
        gap: 10px;
      }
      .rr-booking-progress__sep {
        max-width: none;
      }
      .rr-booking-progress__step {
        gap: 8px;
      }
      .rr-booking-progress__mark {
        width: 24px;
        height: 24px;
        font-size: 11.5px;
      }
      .rr-booking-progress__step:not(.is-active) .rr-booking-progress__label {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
      }
    }
  `,
})
export class BookingProgress {
  /** 1 = Dates, 2 = Details, 3 = Review, 4 = Payment. */
  readonly step = input(2);

  readonly steps = [
    { id: 1, label: 'Dates' },
    { id: 2, label: 'Details' },
    { id: 3, label: 'Review' },
    { id: 4, label: 'Payment' },
  ];
}
