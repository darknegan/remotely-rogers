import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { CabinPhotoCarousel } from './cabin-photo-carousel';

@Component({
  imports: [CabinPhotoCarousel],
  template: `<app-cabin-photo-carousel [photos]="photos" label="Black Gum photos" [link]="['/cabins', 'black-gum']" tag="Cabin 01 of 06" [available]="true" />`,
})
class Host {
  photos = ['a', 'b', 'c', 'd'].map((name, i) => ({ src: `/media/cabins/${name}.jpg`, alt: `Black Gum photo ${i + 1}` }));
}

describe('CabinPhotoCarousel', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('shows the first of four slides with tags and a 1 / 4 indicator', () => {
    const { root } = setup();
    const region = root.querySelector('[aria-roledescription="carousel"]')!;
    expect(region.getAttribute('aria-label')).toBe('Black Gum photos');
    const slides = root.querySelectorAll('.rr-car__slide');
    expect(slides).toHaveLength(4);
    expect(slides[0].getAttribute('aria-hidden')).toBeNull();
    expect(slides[1].getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('.rr-car__ind')?.textContent).toContain('1 / 4');
    expect(root.querySelector('.rr-car__tags')?.textContent).toContain('Cabin 01 of 06');
    expect(root.querySelector('.rr-car__tag--ok')?.textContent).toContain('Available');
  });

  it('wraps with prev / next buttons and arrow keys', () => {
    const { fixture, root } = setup();
    root.querySelector<HTMLButtonElement>('.rr-car__btn--prev')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.rr-car__ind')?.textContent).toContain('4 / 4');
    root.querySelector<HTMLButtonElement>('.rr-car__btn--next')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.rr-car__ind')?.textContent).toContain('1 / 4');
    root
      .querySelector('[aria-roledescription="carousel"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('.rr-car__ind')?.textContent).toContain('2 / 4');
    expect(root.querySelectorAll('.rr-car__slide')[1].getAttribute('aria-hidden')).toBeNull();
    expect(root.querySelector<HTMLElement>('.rr-car__track')!.style.transform).toBe('translateX(-100%)');
  });
});
