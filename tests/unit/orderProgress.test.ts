import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { orderSchema, orderItemSchema } from '@/data/schema';
import { makeItem, makeOrder } from '../factories';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

const IMG_A = 'data:image/jpeg;base64,AAAA';
const IMG_B = 'data:image/jpeg;base64,BBBB';
const IMG_C = 'data:image/png;base64,CCCC';

function createTestOrder(store: () => ReturnType<typeof useAppStore.getState>, hosting: boolean) {
  const game = store().games.find((g) => g.name === '终末地')!;
  const item = makeItem({
    id: 'it-1',
    priceItemId: null,
    groupName: hosting ? '托管' : '任务',
    name: hosting ? '普托' : '主线任务',
  });
  const res = store().createOrder({
    customerName: '进度测试',
    orderedAt: new Date().toISOString(),
    gameId: game.id,
    items: [item, makeItem({ id: 'it-2', priceItemId: null, groupName: '任务', name: '支线任务' })],
    rushFee: 0,
    discount: 0,
    total: 0,
    totalOverridden: false,
    note: '',
  });
  if (!res.ok) throw new Error(res.error);
  return { orderId: res.id, itemIds: store().orders.find((o) => o.id === res.id)!.items.map((it) => it.id) };
}

describe('order task progress: item confirmations, hosting daily confirmations and proof images', () => {
  beforeEach(reset);

  it('marks each order item complete independently with proof images and persists reloads', () => {
    const store = () => useAppStore.getState();
    reset();
    const { orderId, itemIds } = createTestOrder(store, false);
    let order = store().orders.find((o) => o.id === orderId)!;
    expect(order.items.every((it) => !it.completed)).toBe(true);

    store().setOrderItemCompleted(orderId, itemIds[0], true);
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.items[0]).toMatchObject({ completed: true, proofImages: [] });
    expect(order.items[0].completedAt).toBeTruthy();
    expect(order.items[1].completed).toBeFalsy();

    // 上传凭证图片（最多 4 张）
    const added = store().addOrderItemProofImages(orderId, itemIds[0], [IMG_A, IMG_B]);
    expect(added).toEqual({ ok: true, count: 2 });
    expect(store().addOrderItemProofImages(orderId, itemIds[0], [IMG_C, IMG_A, IMG_B])).toMatchObject({
      ok: false,
      error: expect.stringContaining('最多'),
    });
    expect(store().addOrderItemProofImages(orderId, 'missing', [IMG_A])).toMatchObject({ ok: false });

    store().removeOrderItemProofImage(orderId, itemIds[0], 0);
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.items[0].proofImages).toEqual([IMG_B]);

    // 取消完成保留凭证图片，完成时间清空
    store().setOrderItemCompleted(orderId, itemIds[0], false);
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.items[0]).toMatchObject({ completed: false, completedAt: null, proofImages: [IMG_B] });

    // 刷新后仍保留
    useAppStore.setState({ initialized: false });
    store().init();
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.items[0].proofImages).toEqual([IMG_B]);
  });

  it('confirms hosting completion once per day, supports proof images and can undo a day', () => {
    const store = () => useAppStore.getState();
    reset();
    const { orderId } = createTestOrder(store, true);

    expect(store().confirmHostingDay(orderId, '2026-12-20')).toEqual({ ok: true });
    // 同一天不能重复确认
    expect(store().confirmHostingDay(orderId, '2026-12-20')).toMatchObject({ ok: false, error: expect.stringContaining('已确认') });
    expect(store().confirmHostingDay(orderId, 'bad-date')).toMatchObject({ ok: false });

    // 每天可上传多张凭证
    expect(store().confirmHostingDay(orderId, '2026-12-21', [IMG_A])).toEqual({ ok: true });
    expect(store().addHostingDayProofImages(orderId, '2026-12-20', [IMG_B, IMG_C])).toEqual({ ok: true, count: 2 });
    expect(store().addHostingDayProofImages(orderId, '2026-12-22', [IMG_A])).toMatchObject({ ok: false });
    expect(store().addHostingDayProofImages(orderId, '2026-12-20', [IMG_A, IMG_A, IMG_A])).toMatchObject({ ok: false });

    let order = store().orders.find((o) => o.id === orderId)!;
    expect(order.hostingLogs?.map((l) => l.date)).toEqual(['2026-12-20', '2026-12-21']);
    expect(order.hostingLogs?.[0]).toMatchObject({ date: '2026-12-20', images: [IMG_B, IMG_C] });
    expect(order.hostingLogs?.[0].confirmedAt).toBeTruthy();

    store().removeHostingDayProofImage(orderId, '2026-12-20', 0);
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.hostingLogs?.[0].images).toEqual([IMG_C]);

    store().removeHostingDayConfirmation(orderId, '2026-12-21');
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.hostingLogs?.map((l) => l.date)).toEqual(['2026-12-20']);

    // 持久化
    useAppStore.setState({ initialized: false });
    store().init();
    order = store().orders.find((o) => o.id === orderId)!;
    expect(order.hostingLogs).toHaveLength(1);
    expect(order.hostingLogs?.[0].images).toEqual([IMG_C]);
  });

  it('rejects hosting daily confirmation for non-hosting orders', () => {
    const store = () => useAppStore.getState();
    reset();
    const { orderId } = createTestOrder(store, false);
    expect(store().confirmHostingDay(orderId, '2026-12-20')).toMatchObject({ ok: false, error: expect.stringContaining('非托管') });
    expect(store().orders.find((o) => o.id === orderId)?.hostingLogs ?? []).toEqual([]);
  });

  it('fills progress fields with defaults for legacy orders and keeps them when editing an order', () => {
    const legacy = makeOrder({ items: [makeItem()] });
    const parsed = orderSchema.parse(legacy);
    expect(parsed.hostingLogs).toEqual([]);
    expect(parsed.items[0]).toMatchObject({ completed: false, completedAt: null, proofImages: [] });
    const parsedItem = orderItemSchema.parse(makeItem());
    expect(parsedItem.proofImages).toEqual([]);

    const store = () => useAppStore.getState();
    reset();
    const { orderId, itemIds } = createTestOrder(store, false);
    store().setOrderItemCompleted(orderId, itemIds[0], true);
    store().addOrderItemProofImages(orderId, itemIds[0], [IMG_A]);
    const current = store().orders.find((o) => o.id === orderId)!;
    const res = store().updateOrder(orderId, {
      customerName: '进度测试改名',
      orderedAt: current.orderedAt,
      gameId: current.gameId,
      items: current.items,
      rushFee: current.rushFee,
      discount: current.discount,
      total: current.total,
      totalOverridden: current.totalOverridden,
      note: '修改备注',
    });
    expect(res.ok).toBe(true);
    const updated = store().orders.find((o) => o.id === orderId)!;
    expect(updated.customerName).toBe('进度测试改名');
    expect(updated.items[0]).toMatchObject({ completed: true, proofImages: [IMG_A] });
  });
});
