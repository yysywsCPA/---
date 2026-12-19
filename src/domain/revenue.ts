import type { Cents, Order } from '@/data/types';

export interface DailyRevenue {
  date: string; // YYYY-MM-DD（本地日期）
  label: string; // M/D
  revenue: Cents;
  orderCount: number;
}

export interface RevenueSummary {
  today: Cents;
  last7: Cents;
  last14: Cents;
  last30: Cents;
  ordersToday: number;
  ordersLast7: number;
  totalCompleted: number;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function localDateKey(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Daily revenue for the last `days` local calendar days ending today (ascending).
 * Revenue is recognized on the order's completion date and uses its final total.
 * Pending/reopened orders are not counted.
 */
export function getDailyRevenue(orders: Order[], days: number, now: Date = new Date()): DailyRevenue[] {
  const count = Math.max(1, Math.floor(days));
  const buckets = new Map<string, { revenue: number; count: number }>();
  for (const o of orders) {
    if (o.status !== 'done' || !o.completedAt) continue;
    const key = localDateKey(o.completedAt);
    if (!key) continue;
    const cur = buckets.get(key) ?? { revenue: 0, count: 0 };
    cur.revenue += Math.max(0, Math.round(o.total));
    cur.count += 1;
    buckets.set(key, cur);
  }
  const result: DailyRevenue[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12, 0, 0, 0);
    const key = localDateKey(d);
    const bucket = buckets.get(key);
    result.push({
      date: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      revenue: bucket?.revenue ?? 0,
      orderCount: bucket?.count ?? 0,
    });
  }
  return result;
}

export function sumRevenue(days: DailyRevenue[]): Cents {
  return days.reduce((sum, d) => sum + d.revenue, 0);
}

export function sumOrders(days: DailyRevenue[]): number {
  return days.reduce((sum, d) => sum + d.orderCount, 0);
}

export function getRevenueSummary(orders: Order[], now: Date = new Date()): RevenueSummary {
  const daily30 = getDailyRevenue(orders, 30, now);
  const last7Days = daily30.slice(-7);
  const last14Days = daily30.slice(-14);
  const totalCompleted = orders.filter((o) => o.status === 'done' && !!o.completedAt && !Number.isNaN(new Date(o.completedAt).getTime())).length;
  return {
    today: daily30[daily30.length - 1]?.revenue ?? 0,
    last7: sumRevenue(last7Days),
    last14: sumRevenue(last14Days),
    last30: sumRevenue(daily30),
    ordersToday: daily30[daily30.length - 1]?.orderCount ?? 0,
    ordersLast7: sumOrders(last7Days),
    totalCompleted,
  };
}
