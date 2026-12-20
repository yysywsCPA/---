import type { Order } from '@/data/types';

export const DEFAULT_HOSTING_DAYS = 30;
export const MAX_HOSTING_DAYS = 3650;

export interface HostingLike {
  items?: Array<{ groupName?: string }>;
  hostingDays?: number | null;
  hostingStartAt?: string | null;
  hostingEndAt?: string | null;
}

export type HostingStatus = 'upcoming' | 'active' | 'ended';

export interface HostingProgress {
  status: HostingStatus;
  totalDays: number;
  dayNumber: number;
  remainingDays: number;
  percent: number;
  startAt: string;
  endAt: string;
}

/** 订单明细中包含「托管」分组项目时为托管类订单。 */
export function isHostingItem(item: { groupName?: string } | null | undefined): boolean {
  return !!item && typeof item.groupName === 'string' && item.groupName.includes('托管');
}

export function isHostingOrder(order: Pick<HostingLike, 'items'>): boolean {
  return Array.isArray(order.items) && order.items.some(isHostingItem);
}

export function startOfDay(date: Date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function startOfDayIso(date: Date = new Date()): string {
  return startOfDay(date).toISOString();
}

/** 按本地日期相加天数（从 startIso 起加 days 天）。 */
export function addDaysIso(startIso: string, days: number): string {
  const d = new Date(startIso);
  if (Number.isNaN(d.getTime())) return startIso;
  const next = startOfDay(d);
  next.setDate(next.getDate() + Math.max(0, Math.round(days)));
  return next.toISOString();
}

/** 计算托管进度：第 X / N 天、剩余天数与百分比（0–100）。 */
export function getHostingProgress(order: HostingLike | Order, now: Date = new Date()): HostingProgress | null {
  const days = order.hostingDays;
  const startAt = order.hostingStartAt;
  const endAt = order.hostingEndAt;
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || !startAt || !endAt) return null;
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const startDay = startOfDay(start).getTime();
  const endDay = startOfDay(end).getTime();
  const today = startOfDay(now).getTime();
  const msPerDay = 24 * 3600 * 1000;
  const base = { totalDays: days, startAt, endAt };
  if (today < startDay) {
    return { ...base, status: 'upcoming', dayNumber: 0, remainingDays: days, percent: 0 };
  }
  if (today > endDay) {
    return { ...base, status: 'ended', dayNumber: days, remainingDays: 0, percent: 100 };
  }
  const dayNumber = Math.max(1, Math.min(days, Math.floor((today - startDay) / msPerDay) + 1));
  const remainingDays = Math.max(0, days - dayNumber);
  const percent = Math.max(0, Math.min(100, Math.round((dayNumber / days) * 100)));
  return { ...base, status: 'active', dayNumber, remainingDays, percent };
}

/** 当天的托管提醒：待完成且今天处于托管期内的托管订单。 */
export function getTodayHostingReminders(orders: Order[], now: Date = new Date()): Array<{ order: Order; progress: HostingProgress }> {
  const result: Array<{ order: Order; progress: HostingProgress }> = [];
  for (const order of orders) {
    if (order.status !== 'pending') continue;
    if (!isHostingOrder(order)) continue;
    const progress = getHostingProgress(order, now);
    if (progress && progress.status === 'active') result.push({ order, progress });
  }
  return result;
}
