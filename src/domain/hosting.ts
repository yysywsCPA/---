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

export interface HostingDayEntry {
  /** 本地日期 YYYY-MM-DD */
  date: string;
  /** 托管第几天（从 1 开始） */
  dayNumber: number;
  confirmed: boolean;
  confirmedAt: string | null;
  imageCount: number;
  isToday: boolean;
  isFuture: boolean;
}

function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * 列出托管订单的每一天（第 1 天从托管开始日期起，共 hostingDays 天），并标记是否已确认、
 * 是否今天、是否未来日期；托管期外的已确认记录也会一并列出。
 */
export function getHostingDayEntries(
  order: Pick<Order, 'hostingDays' | 'hostingStartAt' | 'hostingEndAt' | 'hostingLogs'>,
  now: Date = new Date(),
): HostingDayEntry[] {
  const logs = Array.isArray(order.hostingLogs) ? order.hostingLogs : [];
  const logByDate = new Map(logs.map((l) => [l.date, l]));
  const todayKey = localDateKey(now);
  const toEntry = (date: string, isFuture: boolean, dayNumber: number): HostingDayEntry => {
    const log = logByDate.get(date);
    return {
      date,
      dayNumber,
      confirmed: !!log,
      confirmedAt: log?.confirmedAt ?? null,
      imageCount: Array.isArray(log?.images) ? log!.images.length : 0,
      isToday: date === todayKey,
      isFuture,
    };
  };

  const days = order.hostingDays;
  const start = order.hostingStartAt ? new Date(order.hostingStartAt) : null;
  const end = order.hostingEndAt ? new Date(order.hostingEndAt) : null;
  const entries: HostingDayEntry[] = [];
  const seen = new Set<string>();
  if (
    typeof days === 'number' &&
    Number.isInteger(days) &&
    days >= 1 &&
    start &&
    end &&
    !Number.isNaN(start.getTime()) &&
    !Number.isNaN(end.getTime())
  ) {
    const cursor = startOfDay(start);
    for (let i = 0; i < days; i += 1) {
      const date = localDateKey(cursor);
      entries.push(toEntry(date, date > todayKey, i + 1));
      seen.add(date);
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  for (const log of logs) {
    if (seen.has(log.date)) continue;
    entries.push(toEntry(log.date, log.date > todayKey, entries.length + 1));
    seen.add(log.date);
  }
  entries.sort((a, b) => a.date.localeCompare(b.date));
  return entries.map((e, i) => ({ ...e, dayNumber: i + 1 }));
}
