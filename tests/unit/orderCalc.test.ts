import { describe, expect, it } from 'vitest';
import {
  applyItemPatch,
  calcSubtotal,
  computeAutoTotals,
  computeFinalTotal,
  normalizeOrder,
  restoreAutoSubtotal,
  validateOrderDraft,
} from '@/domain/orderCalc';
import { makeItem, makeOrder } from '../factories';

describe('orderCalc.applyItemPatch', () => {
  it('recalculates subtotal when quantity changes (fractional quantity)', () => {
    const it0 = makeItem({ quantity: 1, actualUnitPrice: 5000, subtotal: 5000 });
    const next = applyItemPatch(it0, { quantity: 1.5 });
    expect(next.subtotal).toBe(7500);
    expect(next.subtotalOverridden).toBe(false);
  });

  it('recalculates subtotal when actual price changes and clears override', () => {
    const it0 = makeItem({ subtotal: 3000, subtotalOverridden: true, quantity: 2, actualUnitPrice: 5000 });
    const next = applyItemPatch(it0, { actualUnitPrice: 4000 });
    expect(next.subtotal).toBe(8000);
    expect(next.subtotalOverridden).toBe(false);
  });

  it('marks subtotal overridden when subtotal supplied', () => {
    const it0 = makeItem();
    const next = applyItemPatch(it0, { subtotal: 3888 });
    expect(next.subtotal).toBe(3888);
    expect(next.subtotalOverridden).toBe(true);
  });

  it('keeps manual subtotal when unrelated note changes', () => {
    const it0 = makeItem({ subtotal: 3888, subtotalOverridden: true });
    const next = applyItemPatch(it0, { note: '加急' });
    expect(next.subtotal).toBe(3888);
    expect(next.subtotalOverridden).toBe(true);
  });

  it('restores automatic subtotal', () => {
    const it0 = makeItem({ subtotal: 3888, subtotalOverridden: true, quantity: 2, actualUnitPrice: 1500 });
    const next = restoreAutoSubtotal(it0);
    expect(next.subtotal).toBe(3000);
    expect(next.subtotalOverridden).toBe(false);
  });

  it('free items always stay zero', () => {
    const it0 = makeItem({ referenceType: 'free', referencePrice: null, actualUnitPrice: 0, subtotal: 0 });
    const next = applyItemPatch(it0, { quantity: 3, actualUnitPrice: 9999, subtotal: 9999 });
    expect(next.actualUnitPrice).toBe(0);
    expect(next.subtotal).toBe(0);
    expect(next.subtotalOverridden).toBe(false);
  });

  it('range item unfilled stays zero, filling actual price sets filled flag', () => {
    const it0 = makeItem({
      referenceType: 'range',
      referencePrice: null,
      referenceMinPrice: 1000,
      referenceMaxPrice: 3000,
      actualUnitPrice: 0,
      actualPriceFilled: false,
      subtotal: 0,
    });
    const filled = applyItemPatch(it0, { actualUnitPrice: 2500, actualPriceFilled: true });
    expect(filled.subtotal).toBe(2500);
    expect(filled.actualPriceFilled).toBe(true);
  });

  it('calcSubtotal handles invalid values', () => {
    expect(calcSubtotal(2, 1234)).toBe(2468);
    expect(calcSubtotal(0, 100)).toBe(0);
    expect(calcSubtotal(1, -100)).toBe(0);
    expect(calcSubtotal(Number.NaN, 100)).toBe(0);
  });
});

describe('order totals', () => {
  it('computes auto total with rush fee and discount', () => {
    const items = [makeItem({ subtotal: 5000 }), makeItem({ id: 'i2', subtotal: 3000 })];
    expect(computeAutoTotals(items, 1000, 500)).toEqual({ itemsTotal: 8000, autoTotal: 8500, discountExcess: false });
    expect(computeAutoTotals(items, 0, 10000)).toEqual({ itemsTotal: 8000, autoTotal: 0, discountExcess: true });
  });

  it('manual total is kept when overridden', () => {
    const items = [makeItem({ subtotal: 5000 })];
    expect(computeFinalTotal(items, 1000, 0, false, 9999)).toBe(6000);
    expect(computeFinalTotal(items, 1000, 0, true, 9999)).toBe(9999);
    expect(computeFinalTotal(items, 0, 0, true, -5)).toBe(0);
  });

  it('normalizeOrder recalculates stored totals and respects manual subtotal/total', () => {
    const order = makeOrder({
      items: [
        makeItem({ id: 'a', quantity: 2, actualUnitPrice: 1000, subtotal: 99999, subtotalOverridden: false }),
        makeItem({ id: 'b', quantity: 2, actualUnitPrice: 1000, subtotal: 1234, subtotalOverridden: true }),
        makeItem({ id: 'c', referenceType: 'free', actualUnitPrice: 500, subtotal: 500 }),
      ],
      rushFee: 500,
      discount: 200,
      total: 77777,
      totalOverridden: false,
    });
    const normalized = normalizeOrder(order);
    expect(normalized.items[0].subtotal).toBe(2000);
    expect(normalized.items[1].subtotal).toBe(1234);
    expect(normalized.items[2].subtotal).toBe(0);
    expect(normalized.itemsTotal).toBe(3234);
    expect(normalized.total).toBe(3534);
  });

  it('normalizeOrder keeps manual total', () => {
    const order = makeOrder({
      items: [makeItem({ subtotal: 5000 })],
      total: 4321,
      totalOverridden: true,
    });
    expect(normalizeOrder(order).total).toBe(4321);
  });

  it('validateOrderDraft validates required fields', () => {
    const base = { customerName: '张三', orderedAt: new Date().toISOString(), gameId: 'g1', items: [makeItem()] };
    expect(validateOrderDraft(base)).toBeNull();
    expect(validateOrderDraft({ ...base, customerName: '  ' })).toContain('客户名称');
    expect(validateOrderDraft({ ...base, gameId: null })).toContain('游戏分类');
    expect(validateOrderDraft({ ...base, items: [] })).toContain('至少');
    expect(validateOrderDraft({ ...base, orderedAt: 'bad' })).toContain('下单时间');
    expect(validateOrderDraft({ ...base, items: [makeItem({ quantity: 0 })] })).toContain('数量');
    expect(validateOrderDraft({ ...base, items: [makeItem({ subtotal: -1 })] })).toContain('小计');
  });
});
