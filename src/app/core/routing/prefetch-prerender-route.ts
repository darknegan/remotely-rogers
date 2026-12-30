/**
 * Loads the lazy chunk for the current URL before bootstrap so prerendered HTML can
 * hydrate without the router clearing `<main>` while waiting on `loadComponent`.
 */
export async function prefetchPrerenderRouteChunk(pathname: string): Promise<void> {
  const path = pathname.split('?')[0];
  if (path === '/' || path === '') {
    await import('../../features/home/home');
    return;
  }
  if (path === '/cabins') {
    await import('../../features/cabins/cabin-listing');
    return;
  }
  if (path.startsWith('/cabins/')) {
    await import('../../features/cabins/cabin-detail');
    return;
  }
  if (path === '/activities') {
    await import('../../features/content/activities/activities');
    return;
  }
  if (path === '/recommendations') {
    await import('../../features/content/recommendations/recommendations');
    return;
  }
  if (path === '/work-stays') {
    await import('../../features/content/work-stays/work-stays');
    return;
  }
  if (path === '/contact') {
    await import('../../features/contact/contact');
    return;
  }
  if (path === '/preview/foundations') {
    await import('../../features/foundations/foundations');
    return;
  }
  if (path === '/preview/reviews') {
    await import('../../features/content/reviews/reviews');
    return;
  }
  if (path === '/group-booking' || path.startsWith('/group-booking/')) {
    await import('../../features/group-booking/layout/booking-layout');
    if (path === '/group-booking') {
      await import('../../features/group-booking/shell/shell');
    }
    return;
  }
  if (path === '/not-found') {
    await import('../../features/not-found/not-found');
    return;
  }
}