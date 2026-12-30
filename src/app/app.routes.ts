import { inject } from '@angular/core';
import { Router, Routes, UrlTree } from '@angular/router';

import { cabinExistsGuard } from './core/seo/cabin-exists.guard';
import { notFoundStatusGuard } from './core/seo/not-found-status.guard';
import { Activities } from './features/content/activities/activities';
import { Recommendations } from './features/content/recommendations/recommendations';
import { Reviews } from './features/content/reviews/reviews';
import { WorkStays } from './features/content/work-stays/work-stays';
import { Contact } from './features/contact/contact';
import { Foundations } from './features/foundations/foundations';
import { CabinDetail } from './features/cabins/cabin-detail';
import { CabinListing } from './features/cabins/cabin-listing';
import { BookingLayout } from './features/group-booking/layout/booking-layout';
import { GroupBookingShell } from './features/group-booking/shell/shell';
import { Home } from './features/home/home';
import { NotFound } from './features/not-found/not-found';

function redirectToCabinsGroup(): UrlTree {
  return inject(Router).createUrlTree(['/cabins'], { fragment: 'group' });
}

/**
 * Prerendered marketing routes use eager `component` imports so client hydration
 * matches server HTML without waiting on lazy `loadComponent` chunks.
 */
export const routes: Routes = [
  {
    path: '',
    component: Home,
  },
  {
    path: 'cabins',
    component: CabinListing,
  },
  {
    path: 'cabins/:slug',
    canActivate: [cabinExistsGuard],
    component: CabinDetail,
  },
  {
    path: 'activities',
    component: Activities,
  },
  {
    path: 'recommendations',
    component: Recommendations,
  },
  {
    path: 'work-stays',
    component: WorkStays,
  },
  {
    path: 'multi-cabin',
    redirectTo: redirectToCabinsGroup,
    pathMatch: 'full',
  },
  {
    path: 'contact',
    component: Contact,
  },
  {
    path: 'preview/foundations',
    component: Foundations,
  },
  { path: 'preview/activities', redirectTo: 'activities', pathMatch: 'full' },
  { path: 'preview/recommendations', redirectTo: 'recommendations', pathMatch: 'full' },
  { path: 'preview/work-stays', redirectTo: 'work-stays', pathMatch: 'full' },
  {
    path: 'preview/multi-cabin-stays',
    redirectTo: redirectToCabinsGroup,
    pathMatch: 'full',
  },
  {
    path: 'preview/reviews',
    component: Reviews,
  },
  {
    path: 'group-booking',
    component: BookingLayout,
    children: [
      {
        path: '',
        component: GroupBookingShell,
      },
      {
        path: 'checkout',
        loadComponent: () =>
          import('./features/group-booking/checkout/checkout-page/checkout-page').then(
            (m) => m.CheckoutPage,
          ),
      },
      { path: 'checkout/guest', redirectTo: 'checkout', pathMatch: 'full' },
      { path: 'checkout/review', redirectTo: 'checkout', pathMatch: 'full' },
      {
        path: 'status/:bookingId',
        loadComponent: () =>
          import('./features/custom-booking/channel-booking-status/channel-booking-status').then(
            (m) => m.ChannelBookingStatus,
          ),
      },
      {
        path: 'checkout/success',
        loadComponent: () =>
          import('./features/group-booking/checkout/checkout-success/checkout-success').then(
            (m) => m.CheckoutSuccessPage,
          ),
      },
    ],
  },
  {
    path: 'not-found',
    canActivate: [notFoundStatusGuard],
    component: NotFound,
    data: { seoNotFound: true },
  },
  {
    path: '**',
    canActivate: [notFoundStatusGuard],
    component: NotFound,
    data: { seoNotFound: true },
  },
];