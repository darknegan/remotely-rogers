import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { RouteContentLoadingService } from '../../core/routing/route-content-loading.service';
import { SiteFooter } from '../site-footer/site-footer';
import { SiteHeader } from '../site-header/site-header';
import { RouteContentLoader } from './route-content-loader';

@Component({
  selector: 'app-site-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SiteHeader, SiteFooter, RouteContentLoader],
  templateUrl: './site-shell.html',
  styleUrl: './site-shell.scss',
})
export class SiteShell implements AfterViewInit {
  readonly showChrome = input(true);
  private readonly routeLoading = inject(RouteContentLoadingService);
  private readonly mainRef = viewChild<ElementRef<HTMLElement>>('mainEl');

  readonly showRouteLoader = this.routeLoading.showLoader;
  readonly reserveMainShell = this.routeLoading.reserveMainShell;

  ngAfterViewInit(): void {
    const main = this.mainRef()?.nativeElement;
    if (main) {
      this.routeLoading.watchMainElement(main);
    }
  }
}
