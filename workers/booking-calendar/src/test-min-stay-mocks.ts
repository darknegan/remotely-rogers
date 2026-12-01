import { vi } from 'vitest';

import { CABIN_CONFIG } from '../../../src/environments/cabin-config';

const DEFAULT_CAPACITY = 'f8558449-6548-4559-8f5d-31448942969d';

export function listProductsMinStayMock(productId: string, minDuration: number) {
  return listProductsWorkerMock(productId, minDuration, CABIN_CONFIG.maxGuestsPerCabin);
}

export function listProductsWorkerMock(
  productId: string,
  minDuration: number,
  capacityMax = CABIN_CONFIG.maxGuestsPerCabin,
  capacityGroupId = DEFAULT_CAPACITY,
) {
  return vi.fn().mockResolvedValue([
    {
      id: productId,
      price_calendar_entries: [
        {
          min_duration: minDuration,
          intervals: '{[2020-01-01,2032-01-01)}',
        },
      ],
      capacity: {
        [capacityGroupId]: { min: 1, max: capacityMax },
      },
    },
  ]);
}