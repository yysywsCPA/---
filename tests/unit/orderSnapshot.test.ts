import { describe, expect, it } from 'vitest';
import type { GameCategory, PriceGroup, PriceItem } from '@/data/types';
import { buildOrderSummary, createOrderItemSnapshot, findPurchasableItem, referencePriceLabel } from '@/domain/orderSnapshot';
import { makeOrder } from '../factories';

const now = '2026-12-19T04:00:00.000Z';
const game: GameCategory = { id: 'g1', name: '终末地', sort: 1, enabled: true, note: '', createdAt: now, updatedAt: now };
const group: PriceGroup = { id: 'gr1', gameId: 'g1', name: '托管', sort: 1, enabled: true, note: '', createdAt: now, updatedAt: now };
const baseItem: PriceItem = {
  id: 'p1',
  gameId: 'g1',
  groupId: 'gr1',
  name: '普托',
  priceType: 'fixed',
  price: 5000,
  minPrice: null,
  maxPrice: null,
  unit: '月',
  description: '说明',
  note: '',
  enabled: true,
  sort: 1,
  createdAt: now,
  updatedAt: now,
};

describe('createOrderItemSnapshot', () => {
  it('snapshots a fixed-price item with default price filled', () => {
    const snap = createOrderItemSnapshot(game, group, baseItem);
    expect(snap).toMatchObject({
      priceItemId: 'p1',
      name: '普托',
      groupName: '托管',
      gameName: '终末地',
      unit: '月',
      referenceType: 'fixed',
      referencePrice: 5000,
      actualUnitPrice: 5000,
      actualPriceFilled: true,
      subtotal: 5000,
      quantity: 1,
      subtotalOverridden: false,
    });
    expect(referencePriceLabel(snap)).toBe('¥50.00');
  });

  it('range item starts unfilled with zero amount', () => {
    const snap = createOrderItemSnapshot(game, group, { ...baseItem, priceType: 'range', price: null, minPrice: 1000, maxPrice: 3000 });
    expect(snap.actualUnitPrice).toBe(0);
    expect(snap.actualPriceFilled).toBe(false);
    expect(snap.subtotal).toBe(0);
    expect(snap.referenceMinPrice).toBe(1000);
    expect(snap.referenceMaxPrice).toBe(3000);
    expect(referencePriceLabel(snap)).toBe('¥10.00–¥30.00');
  });

  it('free item is zero and filled', () => {
    const snap = createOrderItemSnapshot(game, group, { ...baseItem, priceType: 'free', price: null });
    expect(snap.actualUnitPrice).toBe(0);
    expect(snap.actualPriceFilled).toBe(true);
    expect(snap.subtotal).toBe(0);
    expect(referencePriceLabel(snap)).toBe('免费');
  });

  it('snapshot is unaffected by later price-list mutations', () => {
    const item = { ...baseItem };
    const snap = createOrderItemSnapshot(game, group, item);
    item.name = '改名了';
    item.price = 9999;
    group.name = '新分组';
    expect(snap.name).toBe('普托');
    expect(snap.referencePrice).toBe(5000);
    expect(snap.groupName).toBe('托管');
  });
});

describe('findPurchasableItem', () => {
  it('returns only enabled items in enabled groups of the game', () => {
    expect(findPurchasableItem('p1', 'g1', [baseItem], [group])?.id).toBe('p1');
    expect(findPurchasableItem('p1', 'g2', [baseItem], [group])).toBeNull();
    expect(findPurchasableItem('p1', 'g1', [{ ...baseItem, enabled: false }], [group])).toBeNull();
    expect(findPurchasableItem('p1', 'g1', [baseItem], [{ ...group, enabled: false }])).toBeNull();
    expect(findPurchasableItem('missing', 'g1', [baseItem], [group])).toBeNull();
  });
});

describe('buildOrderSummary', () => {
  it('formats full summary with manual total marker', () => {
    const order = makeOrder({
      customerName: '李四',
      gameName: '终末地',
      orderedAt: new Date(2026, 11, 19, 12, 30).toISOString(),
      items: [
        {
          ...makeOrder().items[0],
          name: '普托',
          groupName: '托管',
          quantity: 1,
          unit: '月',
          actualUnitPrice: 5000,
          subtotal: 5000,
        },
        {
          ...makeOrder().items[0],
          id: 'i2',
          name: '主线任务',
          groupName: '任务',
          quantity: 2,
          unit: '进程',
          actualUnitPrice: 1500,
          subtotal: 3000,
        },
      ],
      itemsTotal: 8000,
      rushFee: 1000,
      discount: 500,
      total: 8000,
      totalOverridden: true,
      note: '晚上交',
      status: 'pending',
    });
    const text = buildOrderSummary(order);
    expect(text).toContain('【代肝订单】客户：李四');
    expect(text).toContain('游戏：终末地');
    expect(text).toContain('下单时间：2026-12-19 12:30');
    expect(text).toContain('状态：待完成');
    expect(text).toContain('1. 托管/普托 ×1月  ¥50.00 = ¥50.00');
    expect(text).toContain('2. 任务/主线任务 ×2进程  ¥15.00 = ¥30.00');
    expect(text).toContain('明细合计：¥80.00');
    expect(text).toContain('加急费：¥10.00');
    expect(text).toContain('折扣：-¥5.00');
    expect(text).toContain('最终总价：¥80.00（手改）');
    expect(text).toContain('备注：晚上交');
  });
});
