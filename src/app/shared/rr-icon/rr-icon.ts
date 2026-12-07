import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { RrIconName } from '../../core/content/cabin-catalog';

interface IconShape {
  t: 'path' | 'circle';
  d?: string;
  cx?: string;
  cy?: string;
  r?: string;
  fill?: string;
  stroke?: string;
  'stroke-width'?: string;
}

/** Line icons from Designer's DES-6 handoff (24px grid, 1.5 stroke, square caps). */
const ICONS: Record<RrIconName, IconShape[]> = {
  guests: [
    {
      t: 'circle',
      cx: '9',
      cy: '8',
      r: '3.2',
    },
    {
      t: 'path',
      d: 'M3 19.5c0-3.3 2.7-5.6 6-5.6s6 2.3 6 5.6M15.5 5.2a3 3 0 0 1 0 5.6M17 13.9c2.4.5 4 2.4 4 5.6',
    },
  ],
  door: [
    {
      t: 'path',
      d: 'M6 21V3.5h12V21M3 21h18',
    },
    {
      t: 'path',
      d: 'M14.5 12.5h.01',
      'stroke-width': '2.4',
    },
  ],
  bed: [
    {
      t: 'path',
      d: 'M3 5.5v14M3 14.5h18v5M21 14.5V12a3 3 0 0 0-3-3h-7v5.5M5.5 11.5h3',
    },
  ],
  bath: [
    {
      t: 'path',
      d: 'M3.5 12h17v3a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 15v-3zM6 12V5.5A2 2 0 0 1 9.6 4.3M7 19.5 6 21.5M17 19.5l1 2',
    },
  ],
  wifi: [
    {
      t: 'path',
      d: 'M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0',
    },
    {
      t: 'path',
      d: 'M12 19.5h.01',
      'stroke-width': '2.6',
    },
  ],
  desk: [
    {
      t: 'path',
      d: 'M5 5.5h14v9.5H5zM2.5 18.5h19',
    },
  ],
  fire: [
    {
      t: 'path',
      d: 'M12 21c-3.9 0-6.5-2.6-6.5-6 0-3.2 2.4-5 3.5-8 1.6 1.4 2.5 3 2.7 4.6C13 10 13.7 8 13.5 4.5c3 2 5 5.8 5 10 0 3.7-2.6 6.5-6.5 6.5z',
    },
  ],
  snow: [
    {
      t: 'path',
      d: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.5l2.5-2M9.5 19.5 12 17.5l2.5 2',
    },
  ],
  heat: [
    {
      t: 'path',
      d: 'M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z',
    },
    {
      t: 'path',
      d: 'M12 9v7.5',
    },
  ],
  kitchen: [
    {
      t: 'path',
      d: 'M4.5 3.5h15v17h-15zM4.5 9h15M14.5 12.5v4.5',
    },
    {
      t: 'path',
      d: 'M8 6.2h.01M11 6.2h.01',
      'stroke-width': '2.2',
    },
  ],
  coffee: [
    {
      t: 'path',
      d: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9zM17 10.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3c-.8 1 .8 2 0 3M12 3c-.8 1 .8 2 0 3',
    },
  ],
  bbq: [
    {
      t: 'path',
      d: 'M3.5 9h17a8.5 8.5 0 0 1-17 0zM8 16.5 6 21M16 16.5l2 4.5M12 17.5V21M9 2.8c-.8 1 .8 2 0 3M13 2.8c-.8 1 .8 2 0 3',
    },
  ],
  park: [
    {
      t: 'path',
      d: 'M3.5 3.5h17v17h-17z',
    },
    {
      t: 'path',
      d: 'M9.5 16.5v-9h3.2a2.7 2.7 0 0 1 0 5.4H9.5',
    },
  ],
  patio: [
    {
      t: 'path',
      d: 'M3 11a9 9 0 0 1 18 0zM12 11v10M8 21h8',
    },
  ],
  paw: [
    {
      t: 'path',
      d: 'M12.5 11.5c-2.6 0-5.5 3.7-5.5 6.2 0 1.6 1.3 2.3 2.6 2.3 1.2 0 1.9-.6 2.9-.6s1.7.6 2.9.6c1.3 0 2.6-.7 2.6-2.3 0-2.5-2.9-6.2-5.5-6.2z',
    },
    {
      t: 'circle',
      cx: '6.5',
      cy: '10',
      r: '1.8',
    },
    {
      t: 'circle',
      cx: '10',
      cy: '5.8',
      r: '1.8',
    },
    {
      t: 'circle',
      cx: '15',
      cy: '5.8',
      r: '1.8',
    },
    {
      t: 'circle',
      cx: '18.5',
      cy: '10',
      r: '1.8',
    },
  ],
  star: [
    {
      t: 'path',
      fill: 'currentColor',
      stroke: 'none',
      d: 'm12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z',
    },
  ],
  clock: [
    {
      t: 'circle',
      cx: '12',
      cy: '12',
      r: '8.5',
    },
    {
      t: 'path',
      d: 'M12 7v5l3.5 2',
    },
  ],
  moon: [
    {
      t: 'path',
      d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 6.8 6.8 0 0 0 20 14.5z',
    },
  ],
  nosmoke: [
    {
      t: 'path',
      d: 'M2.5 13.5h13v4h-13zM18.5 13.5v4M21 13.5v4M18.5 10c0-2 2.5-2 2.5-4M3 3l18 18',
    },
  ],
  child: [
    {
      t: 'circle',
      cx: '12',
      cy: '5',
      r: '2.2',
    },
    {
      t: 'path',
      d: 'M7 9.5l5 1.5 5-1.5M12 11v4.5M9 21l3-5.5 3 5.5',
    },
  ],
  pin: [
    {
      t: 'path',
      d: 'M12 21.5s-7-6.4-7-11.7a7 7 0 0 1 14 0c0 5.3-7 11.7-7 11.7z',
      fill: 'currentColor',
      stroke: 'none',
    },
    {
      t: 'circle',
      cx: '12',
      cy: '9.8',
      r: '2.6',
      fill: '#FBF8F1',
      stroke: 'none',
    },
  ],
  lake: [
    {
      t: 'path',
      d: 'M2.5 9c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 3-1.5M2.5 14c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 3-1.5M2.5 19c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 3-1.5',
    },
  ],
  museum: [
    {
      t: 'path',
      d: 'M3 9.5 12 4l9 5.5M4 20h16M6 11v6.5M10 11v6.5M14 11v6.5M18 11v6.5',
    },
  ],
  bike: [
    {
      t: 'circle',
      cx: '6',
      cy: '16',
      r: '3.5',
    },
    {
      t: 'circle',
      cx: '18',
      cy: '16',
      r: '3.5',
    },
    {
      t: 'path',
      d: 'M6 16l4-7h5l3 7M10 9 8.5 6H6.5M12.5 16 15 9',
    },
  ],
  phone: [
    {
      t: 'path',
      d: 'M5 3.5h3.5l1.5 4-2 1.5a11 11 0 0 0 7 7l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A16.5 16.5 0 0 1 3.5 5 1.5 1.5 0 0 1 5 3.5z',
    },
  ],
  mail: [
    {
      t: 'path',
      d: 'M3 5.5h18v13H3z',
    },
    {
      t: 'path',
      d: 'm3.5 6 8.5 7 8.5-7',
    },
  ],
  lock: [
    {
      t: 'path',
      d: 'M5 10.5h14v10H5zM8 10.5v-3a4 4 0 0 1 8 0v3',
    },
  ],
  close: [
    {
      t: 'path',
      d: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
    },
  ],
  cl: [
    {
      t: 'path',
      d: 'M15 5l-7 7 7 7',
    },
  ],
  cr: [
    {
      t: 'path',
      d: 'M9 5l7 7-7 7',
    },
  ],
  ar: [
    {
      t: 'path',
      d: 'M4 12h16M14 6l6 6-6 6',
    },
  ],
  grid: [
    {
      t: 'path',
      d: 'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM13.5 13.5h7v7h-7z',
    },
  ],
  mtn: [
    {
      t: 'path',
      d: 'M2.5 19.5 9 8l4 7 2.5-4 6 8.5z',
    },
  ],
  smoke: [
    {
      t: 'circle',
      cx: '12',
      cy: '12',
      r: '8.5',
    },
    {
      t: 'circle',
      cx: '12',
      cy: '12',
      r: '3',
    },
  ],
  doc: [
    {
      t: 'path',
      d: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
    },
  ],
  plus: [
    {
      t: 'path',
      d: 'M12 5v14M5 12h14',
    },
  ],
  minus: [
    {
      t: 'path',
      d: 'M5 12h14',
    },
  ],
  aframe: [
    {
      t: 'path',
      d: 'M12 3 3 21h18zM12 3v18M7.5 12.5h9',
    },
  ],
  entry: [
    {
      t: 'path',
      d: 'M5 21V3.5h10V21M3 21h18M12 12.5h.01M15 6h4v15',
    },
  ],
  cal: [
    {
      t: 'path',
      d: 'M3.5 5h17v15.5h-17zM3.5 10h17M8 3v4M16 3v4',
    },
  ],
  fan: [
    {
      t: 'circle',
      cx: '12',
      cy: '12',
      r: '1.6',
    },
    {
      t: 'path',
      d: 'M12 10.4c-.6-3.4.4-6.4 2.6-6.4 2 0 2 3-2.6 6.4zM13.6 12c3.4-.6 6.4.4 6.4 2.6 0 2-3 2-6.4-2.6zM12 13.6c.6 3.4-.4 6.4-2.6 6.4-2 0-2-3 2.6-6.4zM10.4 12c-3.4.6-6.4-.4-6.4-2.6 0-2 3-2 6.4 2.6z',
    },
  ],
  info: [
    {
      t: 'circle',
      cx: '12',
      cy: '12',
      r: '8.5',
    },
    {
      t: 'path',
      d: 'M12 11v5.5',
    },
    {
      t: 'path',
      d: 'M12 7.7h.01',
      'stroke-width': '2.4',
    },
  ],
};

/**
 * Decorative line icon. Always `aria-hidden`; put the meaning in adjacent text.
 * Size with CSS (`width`/`height` on the host), colour follows `currentColor`.
 */
@Component({
  selector: 'app-rr-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'rr-ic', 'aria-hidden': 'true' },
  styleUrl: './rr-icon.scss',
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="square"
      focusable="false"
    >
      @for (shape of shapes(); track $index) {
        @if (shape.t === 'circle') {
          <svg:circle
            [attr.cx]="shape.cx"
            [attr.cy]="shape.cy"
            [attr.r]="shape.r"
            [attr.fill]="shape.fill ?? null"
            [attr.stroke]="shape.stroke ?? null"
          />
        } @else {
          <svg:path
            [attr.d]="shape.d"
            [attr.fill]="shape.fill ?? null"
            [attr.stroke]="shape.stroke ?? null"
            [attr.stroke-width]="shape['stroke-width'] ?? null"
          />
        }
      }
    </svg>
  `,
})
export class RrIcon {
  readonly name = input.required<RrIconName>();
  readonly shapes = computed(() => ICONS[this.name()] ?? []);
}
