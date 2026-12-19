import type { Order, OrderItem } from '@/data/types';

export function makeItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'item-1',
    priceItemId: 'price-1',
    name: '普托',
    groupName: '托管',
    gameName: '终末地',
    quantity: 1,
    unit: '月',
    referenceType: 'fixed',
    referencePrice: 5000,
    referenceMinPrice: null,
    referenceMaxPrice: null,
    actualUnitPrice: 5000,
    actualPriceFilled: true,
    subtotal: 5000,
    subtotalOverridden: false,
    note: '',
    ...overrides,
  };
}

export function makeOrder(overrides: Partial<Order> = {}): Order {
  const items = overrides.items ?? [makeItem()];
  const itemsTotal = items.reduce((s, i) => s + i.subtotal, 0);
  return {
    id: 'order-1',
    customerName: '张三',
    orderedAt: '2026-12-19T04:00:00.000Z',
    gameId: 'game-1',
    gameName: '终末地',
    status: 'pending',
    completedAt: null,
    items,
    itemsTotal,
    rushFee: 0,
    discount: 0,
    total: itemsTotal,
    totalOverridden: false,
    note: '',
    createdAt: '2026-12-19T04:00:00.000Z',
    updatedAt: '2026-12-19T04:00:00.000Z',
    ...overrides,
  };
}
