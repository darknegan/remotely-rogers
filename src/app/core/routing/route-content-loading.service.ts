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

import { mainElementHasRouteContent, shouldShowRouteContentLoader } from './route-content-presence';

/** Delay before showing loader so fast navigations never flash (~200ms). */
export const ROUTE_CONTENT_LOADER_DELAY_MS = 200;

/** Max time to defer footer / reserve shell on a stuck CSR navigation. */
export const SHELL_HOLD_MAX_MS = 8000;

@Injectable({ providedIn: 'root' })
export class RouteContentLoadingService {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly navigating = signal(false);
  readonly initialNavigationDone = signal(false);
  readonly delayElapsed = signal(false);
  readonly mainHasContent = signal(false);
  readonly suppressForHydratedPrerender = signal(false);
  /** When true, footer deferral and main reserve are released even if main is empty. */
  readonly shellHoldReleased = signal(false);

  private delayTimer: ReturnType<typeof setTimeout> | null = null;
  private shellHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private mainObserver: MutationObserver | null = null;
  private watchedMain: HTMLElement | null = null;
  private started = false;

  readonly showLoader = computed(() =>
    shouldShowRouteContentLoader({
      navigating: this.navigating(),
      initialNavigationDone: this.initialNavigationDone(),
      delayElapsed: this.delayElapsed(),
      mainHasContent: this.mainHasContent(),
      isBrowser: this.isBrowser,
      suppressForHydratedPrerender: this.suppressForHydratedPrerender(),
    }),
  );

  /** Holds footer position on CSR shells until routed content mounts. */
  readonly reserveMainShell = computed(
    () =>
      this.isBrowser &&
      !this.shellHoldReleased() &&
      !this.mainHasContent() &&
      !this.suppressForHydratedPrerender(),
  );

  /** Attach after site shell `<main>` exists (browser only). */
  watchMainElement(main: HTMLElement): void {
    if (!this.isBrowser) {
      return;
    }
    this.ensureStarted();
    this.watchedMain = main;
    if (mainElementHasRouteContent(main)) {
      this.suppressForHydratedPrerender.set(true);
      this.mainHasContent.set(true);
      this.shellHoldReleased.set(true);
    }
    this.mainObserver?.disconnect();
    this.refreshMainFrom(main);
    this.mainObserver = new MutationObserver(() => this.refreshMainFrom(main));
    this.mainObserver.observe(main, { childList: true });
    this.resetAndScheduleDelay();
    this.armShellHoldTimer();
  }

  /** Called from `RouterOutlet` activate when a routed component is attached. */
  notifyOutletActivated(): void {
    if (!this.isBrowser) {
      return;
    }
    this.ensureStarted();
    if (this.watchedMain) {
      this.refreshMainFrom(this.watchedMain);
    } else {
      this.mainHasContent.set(true);
    }
    this.releaseShellHold();
  }

  /** Test hook: force-release footer deferral / main reserve. */
  releaseShellHold(): void {
    this.shellHoldReleased.set(true);
    this.clearShellHoldTimer();
  }

  private ensureStarted(): void {
    if (this.started || !this.isBrowser) {
      return;
    }
    this.started = true;

    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.suppressForHydratedPrerender.set(false);
        this.shellHoldReleased.set(false);
        this.navigating.set(true);
        this.resetAndScheduleDelay();
        this.armShellHoldTimer();
      } else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) {
        this.navigating.set(false);
        if (event instanceof NavigationEnd) {
          this.initialNavigationDone.set(true);
        }
        if (event instanceof NavigationCancel || event instanceof NavigationError) {
          this.releaseShellHold();
        }
        this.refreshMainPresence();
      }
    });

    this.destroyRef.onDestroy(() => {
      this.clearDelayTimer();
      this.clearShellHoldTimer();
      this.mainObserver?.disconnect();
    });
  }

  private refreshMainPresence(): void {
    if (!this.isBrowser) {
      return;
    }
    if (this.watchedMain) {
      this.refreshMainFrom(this.watchedMain);
      return;
    }
    const main = document.querySelector('app-site-shell main');
    if (main instanceof HTMLElement) {
      this.refreshMainFrom(main);
    }
  }

  private refreshMainFrom(main: HTMLElement): void {
    const has = mainElementHasRouteContent(main);
    this.mainHasContent.set(has);
    if (has) {
      this.releaseShellHold();
    }
  }

  private resetAndScheduleDelay(): void {
    this.clearDelayTimer();
    this.delayElapsed.set(false);
    this.scheduleDelay();
  }

  private clearDelayTimer(): void {
    if (this.delayTimer) {
      clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
  }

  private scheduleDelay(): void {
    if (!this.isBrowser) {
      return;
    }
    this.delayTimer = setTimeout(() => {
      this.delayElapsed.set(true);
      this.delayTimer = null;
    }, ROUTE_CONTENT_LOADER_DELAY_MS);
  }

  private armShellHoldTimer(): void {
    this.clearShellHoldTimer();
    if (!this.isBrowser || this.shellHoldReleased()) {
      return;
    }
    this.shellHoldTimer = setTimeout(() => {
      this.releaseShellHold();
      this.shellHoldTimer = null;
    }, SHELL_HOLD_MAX_MS);
  }

  private clearShellHoldTimer(): void {
    if (this.shellHoldTimer) {
      clearTimeout(this.shellHoldTimer);
      this.shellHoldTimer = null;
    }
  }
}
