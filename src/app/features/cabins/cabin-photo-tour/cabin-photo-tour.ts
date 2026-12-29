import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from '@angular/core';

import {
  CabinGalleryPhoto,
  PHOTO_TOUR_CATEGORIES,
  srcsetFor,
} from '../../../core/content/cabin-detail-data';
import { ModalDialog } from '../../../shared/modal-dialog/modal-dialog';
import { PhotoLightbox } from '../photo-lightbox/photo-lightbox';

export type TourTab = 'All' | (typeof PHOTO_TOUR_CATEGORIES)[number];

@Component({
  selector: 'app-cabin-photo-tour',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalDialog, PhotoLightbox],
  templateUrl: './cabin-photo-tour.html',
  styleUrl: './cabin-photo-tour.scss',
})
export class CabinPhotoTour {
  readonly cabinName = input.required<string>();
  readonly photos = input.required<readonly CabinGalleryPhoto[]>();
  readonly tour = input.required<Readonly<Record<string, readonly CabinGalleryPhoto[]>>>();
  readonly tourNote = input<string | null>(null);
  readonly opener = input<HTMLElement | null>(null);
  readonly closed = output<void>();

  readonly tab = signal<TourTab>('All');
  readonly lightboxOpen = signal(false);
  readonly lightboxIndex = model(0);

  readonly photoCount = computed(() => this.photos().length);

  readonly tabs = computed(() => {
    const tour = this.tour();
    const items: { id: TourTab; count: number }[] = [{ id: 'All', count: this.photoCount() }];
    for (const category of PHOTO_TOUR_CATEGORIES) {
      const count = tour[category]?.length ?? 0;
      if (count > 0) {
        items.push({ id: category, count });
      }
    }
    return items;
  });

  readonly visiblePhotos = computed(() => {
    const active = this.tab();
    if (active === 'All') {
      return this.photos();
    }
    return this.tour()[active] ?? [];
  });

  readonly srcsetFor = srcsetFor;

  setTab(id: TourTab): void {
    this.tab.set(id);
  }

  openPhoto(index: number, list: readonly CabinGalleryPhoto[]): void {
    const photo = list[index];
    if (!photo) {
      return;
    }
    const globalIndex = this.photos().findIndex((p) => p.id === photo.id);
    this.lightboxIndex.set(globalIndex >= 0 ? globalIndex : 0);
    this.lightboxOpen.set(true);
  }

  captionFor(photo: CabinGalleryPhoto): string | null {
    if (photo.gameRoom) {
      return 'Shared game room in the main house (open daily 11:00 AM–5:00 PM, closed Sunday).';
    }
    return photo.caption;
  }
}