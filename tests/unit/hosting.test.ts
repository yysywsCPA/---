import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import {
  addDaysIso,
  DEFAULT_HOSTING_DAYS,
  getHostingProgress,
  getHostingDayEntries,
  getTodayHostingReminders,
  isHostingOrder,
  startOfDayIso,
} from '@/domain/hosting';
import { makeItem, makeOrder } from '../factories';
import { orderSchema } from '@/data/schema';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('hosting orders (托管天数 / 起止时间 / 每日提醒与进度)', () => {
  beforeEach(reset);

  it('detects hosting orders from 托管 items', () => {
    expect(isHostingOrder({ items: [makeItem({ groupName: '托管' })] })).toBe(true);
    expect(isHostingOrder({ items: [makeItem({ groupName: '任务' })] })).toBe(false);
    expect(isHostingOrder({ items: [] })).toBe(false);
  });

  it('computes upcoming / active / ended hosting progress by day', () => {
    const start = new Date(2026, 11, 20, 0, 0, 0, 0).toISOString();
    const days = 5;
    const end = addDaysIso(start, days);
    const base = { hostingDays: days, hostingStartAt: start, hostingEndAt: end };

    const before = getHostingProgress(base, new Date(2026, 11, 19, 12, 0));
    expect(before).toMatchObject({ status: 'upcoming', dayNumber: 0, remainingDays: 5, percent: 0, totalDays: 5 });

    const day1 = getHostingProgress(base, new Date(2026, 11, 20, 10, 0));
    expect(day1).toMatchObject({ status: 'active', dayNumber: 1, remainingDays: 4, percent: 20 });

    const day3 = getHostingProgress(base, new Date(2026, 11, 22, 23, 30));
    expect(day3).toMatchObject({ status: 'active', dayNumber: 3, remainingDays: 2, percent: 60 });

    const lastDay = getHostingProgress(base, new Date(2026, 11, 25, 8, 0));
    expect(lastDay).toMatchObject({ status: 'active', dayNumber: 5, remainingDays: 0, percent: 100 });

    const after = getHostingProgress(base, new Date(2026, 11, 26, 0, 1));
    expect(after).toMatchObject({ status: 'ended', dayNumber: 5, remainingDays: 0, percent: 100 });

    expect(getHostingProgress({ items: [] }, new Date())).toBeNull();
  });

  it('lists today hosting reminders only for pending active hosting orders', () => {
    const now = new Date(2026, 11, 20, 9, 0);
    const start = startOfDayIso(now);
    const active = makeOrder({
      id: 'active',
      customerName: '进行中',
      status: 'pending',
      items: [makeItem({ groupName: '托管' })],
      hostingDays: 30,
      hostingStartAt: start,
      hostingEndAt: addDaysIso(start, 30),
    });
    const done = makeOrder({
      id: 'done',
      customerName: '已完成',
      status: 'done',
      completedAt: start,
      items: [makeItem({ groupName: '托管' })],
      hostingDays: 30,
      hostingStartAt: start,
      hostingEndAt: addDaysIso(start, 30),
    });
    const future = makeOrder({
      id: 'future',
      customerName: '未开始',
      status: 'pending',
      items: [makeItem({ groupName: '托管' })],
      hostingDays: 30,
      hostingStartAt: addDaysIso(start, 2),
      hostingEndAt: addDaysIso(start, 32),
    });
    const normal = makeOrder({
      id: 'normal',
      customerName: '普通订单',
      status: 'pending',
      items: [makeItem({ groupName: '任务' })],
    });
    const reminders = getTodayHostingReminders([active, done, future, normal], now);
    expect(reminders.map((r) => r.order.id)).toEqual(['active']);
    expect(reminders[0].progress).toMatchObject({ status: 'active', dayNumber: 1, totalDays: 30 });
  });

  it('defaults hosting time when saving a hosting order and keeps explicit start / end edits', () => {
    const store = () => useAppStore.getState();
    const game = store().games.find((g) => g.name === '终末地')!;
    const baseInput = {
      orderedAt: new Date().toISOString(),
      gameId: game.id,
      items: [makeItem({ priceItemId: null, groupName: '托管', name: '精托' })],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    };

    // 未传入托管字段时：默认从当天开始，按默认天数计算结束时间
    const res1 = store().createOrder({ ...baseInput, customerName: '默认托管' });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      const order = store().orders.find((o) => o.id === res1.id)!;
      expect(order.hostingDays).toBe(DEFAULT_HOSTING_DAYS);
      expect(order.hostingStartAt).toBe(startOfDayIso());
      expect(order.hostingEndAt).toBe(addDaysIso(order.hostingStartAt!, DEFAULT_HOSTING_DAYS));
    }

    // 显式天数 + 自定义开始 / 结束时间
    const start = new Date(2026, 11, 22, 8, 0, 0, 0).toISOString();
    const end = new Date(2026, 11, 31, 20, 0, 0, 0).toISOString();
    const res2 = store().createOrder({
      ...baseInput,
      customerName: '自定义托管',
      hostingDays: 9,
      hostingStartAt: start,
      hostingEndAt: end,
    });
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      const order = store().orders.find((o) => o.id === res2.id)!;
      expect(order).toMatchObject({ hostingDays: 9, hostingStartAt: start, hostingEndAt: end });
    }

    // 非托管订单不保存托管信息
    const res3 = store().createOrder({
      ...baseInput,
      customerName: '普通订单',
      items: [makeItem({ priceItemId: null, groupName: '任务', name: '主线任务' })],
      hostingDays: 10,
      hostingStartAt: start,
      hostingEndAt: end,
    });
    expect(res3.ok).toBe(true);
    if (res3.ok) {
      const order = store().orders.find((o) => o.id === res3.id)!;
      expect(order.hostingDays).toBeNull();
      expect(order.hostingStartAt).toBeNull();
      expect(order.hostingEndAt).toBeNull();
    }
  });

  it('rejects invalid hosting days / time ranges', () => {
    const store = () => useAppStore.getState();
    const game = store().games.find((g) => g.name === '终末地')!;
    const base = {
      customerName: '校验',
      orderedAt: new Date().toISOString(),
      gameId: game.id,
      items: [makeItem({ priceItemId: null, groupName: '托管', name: '普托' })],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    };
    expect(store().createOrder({ ...base, hostingDays: 0 })).toMatchObject({ ok: false });
    expect(store().createOrder({ ...base, hostingDays: 1.5 })).toMatchObject({ ok: false });
    const start = new Date(2026, 11, 20, 0, 0, 0, 0).toISOString();
    expect(store().createOrder({ ...base, hostingDays: 5, hostingStartAt: start, hostingEndAt: start })).toMatchObject({ ok: false });
  });

  it('fills hosting fields with null for legacy orders in schema', () => {
    const legacy = makeOrder({ items: [makeItem({ groupName: '托管' })] });
    delete (legacy as { hostingDays?: unknown }).hostingDays;
    delete (legacy as { hostingStartAt?: unknown }).hostingStartAt;
    delete (legacy as { hostingEndAt?: unknown }).hostingEndAt;
    const parsed = orderSchema.parse(legacy);
    expect(parsed.hostingDays).toBeNull();
    expect(parsed.hostingStartAt).toBeNull();
    expect(parsed.hostingEndAt).toBeNull();
  });

  it('lists every hosting day with confirmation state, today marker and future disabled flags', () => {
    const now = new Date(2026, 11, 22, 10, 0);
    const start = new Date(2026, 11, 20, 0, 0, 0, 0).toISOString();
    const order = makeOrder({
      items: [makeItem({ groupName: '托管' })],
      hostingDays: 5,
      hostingStartAt: start,
      hostingEndAt: addDaysIso(start, 5),
      hostingLogs: [
        { date: '2026-12-20', confirmedAt: new Date(2026, 11, 20, 20, 0).toISOString(), images: ['data:image/png;base64,AAA'] },
        { date: '2026-12-21', confirmedAt: new Date(2026, 11, 21, 20, 0).toISOString(), images: [] },
      ],
    });
    const entries = getHostingDayEntries(order, now);
    expect(entries.map((e) => e.date)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    expect(entries.map((e) => e.dayNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(entries[0]).toMatchObject({ confirmed: true, imageCount: 1, isToday: false, isFuture: false });
    expect(entries[1]).toMatchObject({ confirmed: true, imageCount: 0, isToday: false, isFuture: false });
    expect(entries[2]).toMatchObject({ confirmed: false, confirmedAt: null, isToday: true, isFuture: false });
    expect(entries[3]).toMatchObject({ confirmed: false, isToday: false, isFuture: true });
    expect(entries[4]).toMatchObject({ confirmed: false, isToday: false, isFuture: true });

    // 托管期外的已确认记录也会列出，并按日期排序重新编号
    const withExtra = {
      ...order,
      hostingLogs: [...(order.hostingLogs ?? []), { date: '2026-12-30', confirmedAt: now.toISOString(), images: [] }],
    };
    const entriesWithExtra = getHostingDayEntries(withExtra, now);
    expect(entriesWithExtra[entriesWithExtra.length - 1]).toMatchObject({
      date: '2026-12-30',
      confirmed: true,
      isFuture: true,
    });
    expect(entriesWithExtra).toHaveLength(6);

    // 没有托管信息时返回空列表（未确认记录也为空）
    expect(getHostingDayEntries(makeOrder({ items: [], hostingLogs: [] }), now)).toEqual([]);
  });
});
