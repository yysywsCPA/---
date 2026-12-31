import { describe, expect, it } from 'vitest';
import type { Message, Order } from '@/data/types';
import { buildSeed } from '@/data/seed';
import { makeItem } from '../factories';
import {
  EMPTY_ORDER_FILTER,
  filterMessages,
  filterOrders,
  getDataStats,
  getHomeMessages,
  getOrderItemProgress,
  getPendingOrders,
  groupMessagesByPlatform,
  messageTitle,
  ordersExcerpt,
} from '@/domain/selectors';

const msg = (overrides: Partial<Message>): Message => ({
  id: 'm1',
  platformId: 'p1',
  platformNameSnapshot: 'B站',
  title: '标题',
  content: '内容',
  sourceUrl: '',
  receivedAt: '2026-12-19T04:00:00.000Z',
  read: false,
  handled: false,
  pinned: false,
  sourceType: 'manual',
  note: '',
  createdAt: '2026-12-19T04:00:00.000Z',
  updatedAt: '2026-12-19T04:00:00.000Z',
  ...overrides,
});

describe('message selectors', () => {
  const messages: Message[] = [
    msg({ id: 'a', receivedAt: '2026-12-19T03:00:00.000Z', read: false, handled: false }),
    msg({ id: 'b', receivedAt: '2026-12-19T05:00:00.000Z', read: true, handled: true, pinned: true, platformId: 'p2', platformNameSnapshot: '闲鱼' }),
    msg({ id: 'c', receivedAt: '2026-12-19T04:00:00.000Z', read: true, handled: false, title: '加急订单', content: '客户催单', sourceType: 'paste', platformId: null }),
  ];

  it('sorts pinned first then newest', () => {
    expect(filterMessages(messages, {}).map((m) => m.id)).toEqual(['b', 'c', 'a']);
  });

  it('filters by platform, read, handled, pinned, source, keyword', () => {
    expect(filterMessages(messages, { platform: 'p2' }).map((m) => m.id)).toEqual(['b']);
    expect(filterMessages(messages, { platform: '__none__' }).map((m) => m.id)).toEqual(['c']);
    expect(filterMessages(messages, { read: 'unread' }).map((m) => m.id)).toEqual(['a']);
    expect(filterMessages(messages, { handled: 'pending' }).map((m) => m.id)).toEqual(['c', 'a']);
    expect(filterMessages(messages, { pinned: 'pinned' }).map((m) => m.id)).toEqual(['b']);
    expect(filterMessages(messages, { source: 'paste' }).map((m) => m.id)).toEqual(['c']);
    expect(filterMessages(messages, { keyword: '催单' }).map((m) => m.id)).toEqual(['c']);
    expect(filterMessages(messages, { keyword: '不存在' })).toEqual([]);
  });

  it('home messages are unread or unhandled sorted by time desc', () => {
    expect(getHomeMessages(messages).map((m) => m.id)).toEqual(['c', 'a']);
  });

  it('messageTitle falls back to content first line', () => {
    expect(messageTitle(msg({ title: '  ', content: '\n 第一行内容\n第二行' }))).toBe('第一行内容');
    expect(messageTitle(msg({ title: '', content: '' }))).toBe('（无标题）');
  });

  it('groups messages by existing platform in platform order and keeps deleted platforms in snapshot groups', () => {
    const platforms = buildSeed().platforms; // B站, 闲鱼, 小黑盒
    const [bili, xianyu] = platforms;
    const list: Message[] = [
      msg({ id: 'm1', platformId: bili.id, platformNameSnapshot: 'B站', title: 'B1' }),
      msg({ id: 'm2', platformId: xianyu.id, platformNameSnapshot: '闲鱼', title: 'X1', read: true, handled: true }),
      msg({ id: 'm3', platformId: xianyu.id, platformNameSnapshot: '闲鱼', title: 'X2' }),
      msg({ id: 'm4', platformId: null, platformNameSnapshot: 'B站', title: '已删除平台消息' }),
      msg({ id: 'm5', platformId: 'deleted-id', platformNameSnapshot: '旧平台', title: '旧平台消息' }),
    ];
    const groups = groupMessagesByPlatform(list, platforms);
    expect(groups.map((g) => g.name)).toEqual(['B站', '闲鱼', '旧平台', 'B站']);
    expect(groups.map((g) => g.key)).toEqual(['platform:' + bili.id, 'platform:' + xianyu.id, 'unknown:旧平台', 'unknown:B站']);
    expect(groups[0]).toMatchObject({ platformId: bili.id, total: 1, unread: 1, pending: 1 });
    expect(groups[0].messages.map((m) => m.id)).toEqual(['m1']);
    expect(groups[1]).toMatchObject({ platformId: xianyu.id, total: 2, unread: 1, pending: 1 });
    expect(groups[1].messages.map((m) => m.id)).toEqual(['m2', 'm3']);
    expect(groups[2]).toMatchObject({ platformId: null, total: 1, unread: 1, pending: 1 });
    expect(groups[2].messages[0].id).toBe('m5');
    expect(groups[3]).toMatchObject({ platformId: null, total: 1 });
    expect(groups[3].messages[0].id).toBe('m4');
    expect(groups.some((g) => g.name === '小黑盒')).toBe(false);
    expect(groupMessagesByPlatform([], platforms)).toEqual([]);
  });
});

function order(overrides: Partial<Order>): Order {
  return {
    id: 'o1',
    customerName: '张三',
    orderedAt: '2026-12-19T04:00:00.000Z',
    gameId: 'g1',
    gameName: '终末地',
    status: 'pending',
    completedAt: null,
    items: [],
    itemsTotal: 0,
    rushFee: 0,
    discount: 0,
    total: 0,
    totalOverridden: false,
    note: '',
    createdAt: '2026-12-19T04:00:00.000Z',
    updatedAt: '2026-12-19T04:00:00.000Z',
    ...overrides,
  };
}

describe('order selectors', () => {
  const local = (d: number, h = 12) => new Date(2026, 11, d, h, 0).toISOString();
  const orders = [
    order({ id: 'o1', customerName: '张三', orderedAt: local(18), status: 'pending', gameId: 'g1' }),
    order({ id: 'o2', customerName: '李四', orderedAt: local(19), status: 'done', gameId: 'g2', completedAt: local(19, 14) }),
    order({ id: 'o3', customerName: '张小明', orderedAt: local(15), status: 'pending', gameId: 'g2' }),
  ];

  it('sorts by orderedAt desc', () => {
    expect(filterOrders(orders, EMPTY_ORDER_FILTER).map((o) => o.id)).toEqual(['o2', 'o1', 'o3']);
  });

  it('filters by customer, status, game, date range inclusive', () => {
    expect(filterOrders(orders, { q: '张' }).map((o) => o.id)).toEqual(['o1', 'o3']);
    expect(filterOrders(orders, { status: 'done' }).map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, { gameId: 'g2' }).map((o) => o.id)).toEqual(['o2', 'o3']);
    expect(filterOrders([...orders, order({ id: 'o4', gameId: null, gameName: '已删除游戏', orderedAt: local(16) })], { gameId: '__none__' }).map((o) => o.id)).toEqual(['o4']);
    expect(filterOrders(orders, { from: '2026-12-18', to: '2026-12-19' }).map((o) => o.id)).toEqual(['o2', 'o1']);
    expect(filterOrders(orders, { from: '2026-12-19', to: '2026-12-19' }).map((o) => o.id)).toEqual(['o2']);
    expect(filterOrders(orders, { to: '2026-12-15' }).map((o) => o.id)).toEqual(['o3']);
  });

  it('pending orders only, sorted desc', () => {
    expect(getPendingOrders(orders).map((o) => o.id)).toEqual(['o1', 'o3']);
  });

  it('stats reflect seed data', () => {
    const seed = buildSeed();
    const stats = getDataStats(seed);
    expect(stats.messages).toBe(0);
    expect(stats.orders).toBe(0);
    expect(stats.games).toBe(1);
    expect(stats.items).toBe(seed.items.length);
    expect(stats.platforms).toBe(3);
    expect(stats.groups).toBe(5);
    expect(stats.pendingOrders).toBe(0);
  });

  it('orders excerpt truncates after max items', () => {
    const o = order({
      items: [
        makeItem({ id: 'a', name: 'A', quantity: 2, unit: '个' }),
        makeItem({ id: 'b', name: 'B', quantity: 1, unit: '月' }),
        makeItem({ id: 'c', name: 'C', quantity: 1, unit: '次' }),
      ],
    });
    expect(ordersExcerpt(o)).toBe('A×2个、B×1月 等 3 项');
    expect(ordersExcerpt(order({ items: [] }))).toBe('无明细');
  });

  it('order item progress counts completed items and rounds percentage', () => {
    expect(getOrderItemProgress(order({ items: [] }))).toEqual({ done: 0, total: 0, percent: 0 });
    const none = order({
      items: [makeItem({ id: 'a', completed: false }), makeItem({ id: 'b', completed: false }), makeItem({ id: 'c' })],
    });
    expect(getOrderItemProgress(none)).toEqual({ done: 0, total: 3, percent: 0 });
    const one = order({
      items: [makeItem({ id: 'a', completed: true }), makeItem({ id: 'b', completed: false }), makeItem({ id: 'c' })],
    });
    expect(getOrderItemProgress(one)).toEqual({ done: 1, total: 3, percent: 33 });
    const all = order({
      items: [makeItem({ id: 'a', completed: true }), makeItem({ id: 'b', completed: true })],
    });
    expect(getOrderItemProgress(all)).toEqual({ done: 2, total: 2, percent: 100 });
  });
});
