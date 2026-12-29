import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface CarouselPhoto {
  src: string;
  alt: string;
}

const SWIPE_MIN_PX = 40;

/** Four-photo carousel for a cabin row on /cabins (prev/next, dots, "1 / 4", swipe, arrow keys). */
@Component({
  selector: 'app-cabin-photo-carousel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './cabin-photo-carousel.html',
  styleUrl: './cabin-photo-carousel.scss',
  host: { class: 'rr-car-host' },
})
export class CabinPhotoCarousel {
  readonly photos = input.required<CarouselPhoto[]>();
  readonly label = input.required<string>();
  /** Router link for each slide (the cabin page). */
  readonly link = input<string[] | null>(null);
  /** Small tags over the top-left corner, e.g. "Cabin 01 of 06", "Available". */
  readonly tag = input<string | null>(null);
  readonly available = input(false);
  /** Load the first slide eagerly (first row above the fold). */
  readonly eager = input(false);
  /** Dots + fraction (listings) or a bottom-left pill only (cabin detail mobile). */
  readonly indicator = input<'dots' | 'pill'>('dots');
  /** Previous/next arrow controls. */
  readonly showNav = input(true);

  readonly index = signal(0);
  readonly count = computed(() => this.photos().length);
  readonly offset = computed(() => `translateX(-${this.index() * 100}%)`);

  private touchStartX: number | null = null;

  go(delta: number): void {
    const count = this.count();
    if (count === 0) {
      return;
    }
    this.index.set((this.index() + delta + count) % count);
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.go(1);
    }
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.touches[0]?.clientX ?? null;
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) {
      return;
    }
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    this.touchStartX = null;
    if (Math.abs(delta) >= SWIPE_MIN_PX) {
      this.go(delta < 0 ? 1 : -1);
    }
  }
}
