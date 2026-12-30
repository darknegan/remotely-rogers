/**
 * @vitest-environment jsdom
 */
import { TestBed } from '@angular/core/testing';
import { NavigationCancel, NavigationError, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  RouteContentLoadingService,
  SHELL_HOLD_MAX_MS,
} from './route-content-loading.service';

describe('RouteContentLoadingService shell hold', () => {
  let service: RouteContentLoadingService;
  const events$ = new Subject<NavigationError | NavigationCancel>();

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        RouteContentLoadingService,
        {
          provide: Router,
          useValue: { events: events$ },
        },
      ],
    });
    service = TestBed.inject(RouteContentLoadingService);
    const main = document.createElement('main');
    main.appendChild(document.createElement('router-outlet'));
    service.watchMainElement(main);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('releases shell hold on NavigationError', () => {
    expect(service.reserveMainShell()).toBe(true);
    events$.next(new NavigationError(1, '/bad', new Error('boom')));
    expect(service.shellHoldReleased()).toBe(true);
    expect(service.reserveMainShell()).toBe(false);
  });

  it('releases shell hold on NavigationCancel', () => {
    expect(service.reserveMainShell()).toBe(true);
    events$.next(new NavigationCancel(1, '/x', ''));
    expect(service.shellHoldReleased()).toBe(true);
  });

  it('releases shell hold after the max wait', () => {
    expect(service.reserveMainShell()).toBe(true);
    vi.advanceTimersByTime(SHELL_HOLD_MAX_MS);
    expect(service.shellHoldReleased()).toBe(true);
    expect(service.reserveMainShell()).toBe(false);
  });
});
