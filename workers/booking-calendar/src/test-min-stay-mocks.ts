import { vi } from 'vitest';

export function listProductsMinStayMock(productId: string, minDuration: number) {
  return vi.fn().mockResolvedValue([
    {
      id: productId,
      price_calendar_entries: [
        {
          min_duration: minDuration,
          intervals: '{[2020-01-01,2032-01-01)}',
        },
      ],
    },
  ]);
}