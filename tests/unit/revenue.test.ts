import { describe, expect, it } from 'vitest';
import type { Order } from '@/data/types';
import { getDailyRevenue, getRevenueSummary, localDateKey, sumOrders, sumRevenue } from '@/domain/revenue';
import { makeOrder } from '../factories';

function doneOrder(id: string, date: Date, total: number): Order {
  return makeOrder({
    id,
    status: 'done',
    completedAt: date.toISOString(),
    total,
    itemsTotal: total,
    orderedAt: date.toISOString(),
  });
}

describe('daily revenue', () => {
  const now = new Date(2026, 11, 19, 15, 30, 0);
  const orders: Order[] = [
    doneOrder('a', new Date(2026, 11, 19, 10, 0), 10000),
    doneOrder('b', new Date(2026, 11, 19, 0, 5), 2500),
    doneOrder('c', new Date(2026, 11, 18, 23, 55), 5000),
    doneOrder('d', new Date(2026, 11, 13, 0, 0), 2000),
    doneOrder('e', new Date(2026, 11, 12, 23, 59), 3000),
    makeOrder({ id: 'pending', status: 'pending', completedAt: null, total: 99999 }),
    makeOrder({ id: 'zero', status: 'done', completedAt: new Date(2026, 11, 17, 9, 0).toISOString(), total: 0 }),
  ];

  it('buckets completed orders by local completion date and excludes pending orders', () => {
    const daily = getDailyRevenue(orders, 7, now);
    expect(daily).toHaveLength(7);
    expect(daily.map((d) => d.date)).toEqual([
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ]);
    expect(daily.map((d) => d.label)).toEqual(['12/13', '12/14', '12/15', '12/16', '12/17', '12/18', '12/19']);
    expect(daily.map((d) => d.revenue)).toEqual([2000, 0, 0, 0, 0, 5000, 12500]);
    expect(daily.map((d) => d.orderCount)).toEqual([1, 0, 0, 0, 1, 1, 2]);
    expect(sumRevenue(daily)).toBe(19500);
    expect(sumOrders(daily)).toBe(5);
    const daily14 = getDailyRevenue(orders, 14, now);
    expect(daily14).toHaveLength(14);
    expect(daily14[0].date).toBe('2026-12-06');
    expect(daily14.find((d) => d.date === '2026-12-12')?.revenue).toBe(3000);
    expect(sumRevenue(daily14)).toBe(22500);
    expect(getDailyRevenue(orders, 30, now)).toHaveLength(30);
  });

  it('summarizes today / 7 / 30 day revenue and completed order counts', () => {
    const s = getRevenueSummary(orders, now);
    expect(s).toEqual({
      today: 12500,
      last7: 19500,
      last14: 22500,
      last30: 22500,
      ordersToday: 2,
      ordersLast7: 5,
      totalCompleted: 6,
    });
    expect(getRevenueSummary([], now)).toEqual({
      today: 0,
      last7: 0,
      last14: 0,
      last30: 0,
      ordersToday: 0,
      ordersLast7: 0,
      totalCompleted: 0,
    });
  });

  it('handles month/year boundaries and invalid data', () => {
    const newYear = new Date(2027, 0, 2, 10, 0, 0);
    const list = [doneOrder('dec31', new Date(2026, 11, 31, 20, 0), 700), doneOrder('jan1', new Date(2027, 0, 1, 0, 1), 300)];
    const daily = getDailyRevenue(list, 7, newYear);
    expect(daily.map((d) => d.date)).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(daily.map((d) => d.revenue)).toEqual([0, 0, 0, 0, 700, 300, 0]);
    expect(daily[4].label).toBe('12/31');
    expect(daily[6].label).toBe('1/2');
    expect(localDateKey('not-a-date')).toBe('');
    const invalid = makeOrder({ id: 'bad', status: 'done', completedAt: 'not-a-date', total: 500 });
    expect(getDailyRevenue([invalid], 7, now).every((d) => d.revenue === 0)).toBe(true);
    expect(getRevenueSummary([invalid], now).totalCompleted).toBe(0);
    // rounded totals only; negative totals ignored
    const odd = [doneOrder('neg', new Date(2026, 11, 19, 12, 0), -500)];
    expect(getDailyRevenue(odd, 1, now)[0].revenue).toBe(0);
  });
});
