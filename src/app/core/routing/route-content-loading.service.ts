import {
  DestroyRef,
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';

import { mainHtmlHasRouteContent, shouldShowRouteContentLoader } from './route-content-presence';

/** Delay before showing loader so fast navigations never flash (~200ms). */
export const ROUTE_CONTENT_LOADER_DELAY_MS = 200;

@Injectable({ providedIn: 'root' })
export class RouteContentLoadingService {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly navigating = signal(false);
  readonly initialNavigationDone = signal(false);
  readonly delayElapsed = signal(false);
  readonly mainHasContent = signal(false);

  private delayTimer: ReturnType<typeof setTimeout> | null = null;
  private mainObserver: MutationObserver | null = null;
  private started = false;

  readonly showLoader = computed(() =>
    shouldShowRouteContentLoader({
      navigating: this.navigating(),
      initialNavigationDone: this.initialNavigationDone(),
      delayElapsed: this.delayElapsed(),
      mainHasContent: this.mainHasContent(),
      isBrowser: this.isBrowser,
    }),
  );

  /** Attach after site shell `<main>` exists (browser only). */
  watchMainElement(main: HTMLElement): void {
    if (!this.isBrowser) {
      return;
    }
    this.ensureStarted();
    this.mainObserver?.disconnect();
    this.refreshMainFrom(main);
    this.mainObserver = new MutationObserver(() => this.refreshMainFrom(main));
    this.mainObserver.observe(main, { childList: true, subtree: true, characterData: true });
    this.scheduleDelay();
  }

  private ensureStarted(): void {
    if (this.started || !this.isBrowser) {
      return;
    }
    this.started = true;

    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.navigating.set(true);
        this.scheduleDelay();
      } else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) {
        this.navigating.set(false);
        if (event instanceof NavigationEnd) {
          this.initialNavigationDone.set(true);
        }
        this.refreshMainPresence();
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.delayTimer) {
        clearTimeout(this.delayTimer);
      }
      this.mainObserver?.disconnect();
    });
  }

  private refreshMainPresence(): void {
    if (!this.isBrowser) {
      return;
    }
    const main = document.querySelector('app-site-shell main');
    if (main instanceof HTMLElement) {
      this.refreshMainFrom(main);
    }
  }

  private refreshMainFrom(main: HTMLElement): void {
    this.mainHasContent.set(mainHtmlHasRouteContent(main.innerHTML));
  }

  private scheduleDelay(): void {
    if (this.delayElapsed() || !this.isBrowser) {
      return;
    }
    if (this.delayTimer) {
      return;
    }
    this.delayTimer = setTimeout(() => {
      this.delayElapsed.set(true);
      this.delayTimer = null;
    }, ROUTE_CONTENT_LOADER_DELAY_MS);
  }
}