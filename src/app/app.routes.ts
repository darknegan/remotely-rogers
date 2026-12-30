import { inject } from '@angular/core';
import { Router, Routes, UrlTree } from '@angular/router';

import { cabinExistsGuard } from './core/seo/cabin-exists.guard';
import { notFoundStatusGuard } from './core/seo/not-found-status.guard';

function redirectToCabinsGroup(): UrlTree {
  return inject(Router).createUrlTree(['/cabins'], { fragment: 'group' });
}

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'cabins',
    loadComponent: () => import('./features/cabins/cabin-listing').then((m) => m.CabinListing),
  },
  {
    path: 'cabins/:slug',
    canActivate: [cabinExistsGuard],
    loadComponent: () => import('./features/cabins/cabin-detail').then((m) => m.CabinDetail),
  },
  {
    path: 'activities',
    loadComponent: () => import('./features/content/activities/activities').then((m) => m.Activities),
  },
  {
    path: 'recommendations',
    loadComponent: () =>
      import('./features/content/recommendations/recommendations').then((m) => m.Recommendations),
  },
  {
    path: 'work-stays',
    loadComponent: () => import('./features/content/work-stays/work-stays').then((m) => m.WorkStays),
  },
  {
    path: 'multi-cabin',
    redirectTo: redirectToCabinsGroup,
    pathMatch: 'full',
  },
  {
    path: 'contact',
    loadComponent: () => import('./features/contact/contact').then((m) => m.Contact),
  },
  {
    path: 'preview/foundations',
    loadComponent: () => import('./features/foundations/foundations').then((m) => m.Foundations),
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
    loadComponent: () => import('./features/content/reviews/reviews').then((m) => m.Reviews),
  },
  {
    path: 'group-booking',
    loadComponent: () =>
      import('./features/group-booking/layout/booking-layout').then((m) => m.BookingLayout),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/group-booking/shell/shell').then((m) => m.GroupBookingShell),
      },
      {
        path: 'checkout',
        loadComponent: () =>
          import('./features/group-booking/checkout/checkout-page/checkout-page').then(
            (m) => m.CheckoutPage,
          ),
      },
      // Details and review are part of the single checkout page now; keep old links working.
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
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
    data: { seoNotFound: true },
  },
  {
    path: '**',
    canActivate: [notFoundStatusGuard],
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
    data: { seoNotFound: true },
  },
];
