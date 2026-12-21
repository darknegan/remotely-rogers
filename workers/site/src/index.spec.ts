import { describe, expect, it } from 'vitest';

import { parseGroupBookingStatusRoute, workersDevNoindexHeader } from './booking-status-route';

describe('parseGroupBookingStatusRoute', () => {
  it('accepts a single booking id segment', () => {
    expect(parseGroupBookingStatusRoute('/group-booking/status/abc-123')).toEqual({
      kind: 'booking',
      bookingId: 'abc-123',
    });
  });

  it('rejects bare status path and multi-segment tails', () => {
    expect(parseGroupBookingStatusRoute('/group-booking/status')).toEqual({ kind: 'invalid' });
    expect(parseGroupBookingStatusRoute('/group-booking/status/')).toEqual({ kind: 'invalid' });
    expect(parseGroupBookingStatusRoute('/group-booking/status/a/b')).toEqual({ kind: 'invalid' });
  });

  it('ignores non-status paths', () => {
    expect(parseGroupBookingStatusRoute('/group-booking/checkout')).toEqual({ kind: 'not-status' });
  });
});

describe('workersDevNoindexHeader', () => {
  it('sets X-Robots-Tag only on workers.dev hosts', () => {
    expect(workersDevNoindexHeader('remotely-rogers-web.drakedavisdev.workers.dev')).toEqual({
      'X-Robots-Tag': 'noindex, nofollow',
    });
    expect(workersDevNoindexHeader('remotelyrogers.com')).toEqual({});
    expect(workersDevNoindexHeader('www.remotelyrogers.com')).toEqual({});
  });
});