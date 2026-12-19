import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';
import { getPendingOrders } from '@/domain/selectors';

function resetStore() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function setupItems() {
  const s = useAppStore.getState();
  const en = s.games.find((g) => g.name === '终末地')!;
  const host = s.groups.find((g) => g.gameId === en.id && g.name === '托管')!;
  const pu = s.items.find((i) => i.groupId === host.id && i.name === '普托')!;
  const task = s.groups.find((g) => g.gameId === en.id && g.name === '任务')!;
  const rangeRes = s.addItem({
    gameId: en.id,
    groupId: task.id,
    name: '范围测试项',
    priceType: 'range',
    price: null,
    minPrice: 1000,
    maxPrice: 3000,
    unit: '个',
    description: '',
    note: '',
    enabled: true,
  });
  if (!rangeRes.ok) throw new Error('add range item failed');
  const main = useAppStore.getState().items.find((i) => i.id === rangeRes.id)!;
  const infra = s.groups.find((g) => g.gameId === en.id && g.name === '基建')!;
  const blue = s.items.find((i) => i.groupId === infra.id && i.name === '基建毕业蓝图')!;
  // 普托：50 元/月；范围测试项 ¥10–¥30；免费蓝图
  s.updateItem(pu.id, { price: 5000 });
  return { en, host, task, infra, pu, main, blue };
}

describe('orders store', () => {
  beforeEach(resetStore);

  it('creates an order, normalizes totals, ignores invalid input', () => {
    const { en, pu } = setupItems();
    const store = () => useAppStore.getState();
    const snapshot = snapFor(pu.id);
    expect(
      store().createOrder({
        customerName: '  ',
        orderedAt: new Date().toISOString(),
        gameId: en.id,
        items: [snapshot],
        rushFee: 0,
        discount: 0,
        total: 0,
        totalOverridden: false,
        note: '',
      }),
    ).toMatchObject({ ok: false });
    expect(
      store().createOrder({
        customerName: '张三',
        orderedAt: new Date().toISOString(),
        gameId: null,
        items: [snapshot],
        rushFee: 0,
        discount: 0,
        total: 0,
        totalOverridden: false,
        note: '',
      }),
    ).toMatchObject({ ok: false });
    expect(
      store().createOrder({
        customerName: '张三',
        orderedAt: new Date().toISOString(),
        gameId: en.id,
        items: [],
        rushFee: 0,
        discount: 0,
        total: 0,
        totalOverridden: false,
        note: '',
      }),
    ).toMatchObject({ ok: false });

    const res = store().createOrder({
      customerName: ' 张三 ',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId: en.id,
      items: [{ ...snapshot, quantity: 2, actualUnitPrice: 4000, subtotal: 99999 }],
      rushFee: 1000,
      discount: 500,
      total: 12345, // not overridden -> ignored and recalculated
      totalOverridden: false,
      note: ' 备注 ',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const order = store().orders.find((o) => o.id === res.id)!;
    expect(order.customerName).toBe('张三');
    expect(order.gameName).toBe('终末地');
    expect(order.status).toBe('pending');
    expect(order.completedAt).toBeNull();
    expect(order.items[0]).toMatchObject({ quantity: 2, actualUnitPrice: 4000, subtotal: 8000 });
    expect(order).toMatchObject({ itemsTotal: 8000, rushFee: 1000, discount: 500, total: 8500, totalOverridden: false });
  });

  it('keeps historical order amounts unchanged after price list changes', () => {
    const { en, pu, main, blue } = setupItems();
    const store = () => useAppStore.getState();
    const { host, task, infra } = {
      host: store().groups.find((g) => g.name === '托管')!,
      task: store().groups.find((g) => g.name === '任务')!,
      infra: store().groups.find((g) => g.name === '基建')!,
    };
    void task;
    void infra;
    const fixed = snapFor(pu.id);
    const range = { ...snapFor(main.id), actualUnitPrice: 2000, actualPriceFilled: true, subtotal: 4000, quantity: 2 };
    const free = { ...snapFor(blue.id), quantity: 3 };
    const created = store().createOrder({
      customerName: '王五',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId: en.id,
      items: [{ ...fixed, quantity: 2 }, range, free],
      rushFee: 500,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const before = JSON.parse(JSON.stringify(store().orders.find((o) => o.id === created.id)));
    expect(before.total).toBe(10000 + 4000 + 0 + 500);
    void host;
    expect(before.items[2].subtotal).toBe(0);
    expect(before.items[2].referenceType).toBe('free');

    // Now change prices, rename, disable and delete
    store().updateItem(pu.id, { price: 9999, name: '普托改' });
    store().updateItem(main.id, { minPrice: 8000, maxPrice: 9000 });
    store().toggleItem(blue.id, false);
    store().deleteItem(blue.id);
    store().deleteGroup(store().groups.find((g) => g.name === '托管')!.id);

    const after = store().orders.find((o) => o.id === created.id)!;
    // trace ids may be cleared when a price-list item is deleted, but every snapshot field stays identical
    const withoutTrace = <T extends { priceItemId: string | null }>(items: T[]) =>
      items.map(({ priceItemId: _pid, ...rest }) => rest);
    expect(withoutTrace(after.items)).toEqual(withoutTrace(before.items));
    expect(after.items[0].priceItemId).toBeNull();
    expect(after.items[1].priceItemId).toBe(main.id);
    expect(after.items[2].priceItemId).toBeNull();
    expect(after.itemsTotal).toBe(before.itemsTotal);
    expect(after.total).toBe(before.total);
    expect(after.items[0]).toMatchObject({ name: '普托', groupName: '托管', actualUnitPrice: 5000 });
    expect(after.items[2]).toMatchObject({ name: '基建毕业蓝图', priceItemId: null });
  });

  it('supports manual subtotal, manual total, editing and adding new item with latest price', () => {
    const { en, pu, main } = setupItems();
    const store = () => useAppStore.getState();
    const manualSubtotalItem = { ...snapFor(pu.id), quantity: 2, subtotal: 7000, subtotalOverridden: true };
    const created = store().createOrder({
      customerName: '赵六',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId: en.id,
      items: [manualSubtotalItem],
      rushFee: 0,
      discount: 0,
      total: 8888,
      totalOverridden: true,
      note: '',
    });
    if (!created.ok) throw new Error('create failed');
    let order = store().orders.find((o) => o.id === created.id)!;
    expect(order).toMatchObject({ itemsTotal: 7000, total: 8888, totalOverridden: true });

    const updated = store().updateOrder(order.id, {
      customerName: '赵六改',
      orderedAt: order.orderedAt,
      gameId: en.id,
      items: [manualSubtotalItem, { ...snapFor(main.id), actualUnitPrice: 2500, actualPriceFilled: true, subtotal: 2500 }],
      rushFee: 100,
      discount: 0,
      total: 8888,
      totalOverridden: true,
      note: '改动',
    });
    expect(updated.ok).toBe(true);
    order = store().orders.find((o) => o.id === created.id)!;
    expect(order).toMatchObject({ customerName: '赵六改', itemsTotal: 9500, total: 8888, totalOverridden: true });
    expect(order.items[1].referenceMinPrice).toBe(1000);

    // not overridden: totals recalc from draft values
    const updated2 = store().updateOrder(order.id, {
      customerName: '赵六改',
      orderedAt: order.orderedAt,
      gameId: en.id,
      items: order.items,
      rushFee: 100,
      discount: 200,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    expect(updated2.ok).toBe(true);
    order = store().orders.find((o) => o.id === created.id)!;
    expect(order).toMatchObject({ itemsTotal: 9500, total: 9400, totalOverridden: false });

  });

  it('completes, reopens, deletes and updates completion time', () => {
    const { en, pu } = setupItems();
    const store = () => useAppStore.getState();
    const created = store().createOrder({
      customerName: '钱七',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId: en.id,
      items: [snapFor(pu.id)],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    if (!created.ok) throw new Error('create failed');
    expect(getPendingOrders(store().orders)).toHaveLength(1);
    store().completeOrder(created.id);
    let order = store().orders.find((o) => o.id === created.id)!;
    expect(order.status).toBe('done');
    expect(order.completedAt).toBeTruthy();
    expect(getPendingOrders(store().orders)).toHaveLength(0);
    store().reopenOrder(created.id);
    order = store().orders.find((o) => o.id === created.id)!;
    expect(order.status).toBe('pending');
    expect(order.completedAt).toBeNull();
    store().deleteOrder(created.id);
    expect(store().orders).toHaveLength(0);
  });

  it('persists orders across store reload', () => {
    const { en, pu } = setupItems();
    const store = () => useAppStore.getState();
    store().createOrder({
      customerName: '持久化',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId: en.id,
      items: [snapFor(pu.id)],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().orders).toHaveLength(1);
    expect(store().orders[0].customerName).toBe('持久化');
    expect(store().orders[0].total).toBe(5000);
  });
});

function snapFor(itemId: string) {
  const s = useAppStore.getState();
  const item = s.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`missing item ${itemId}`);
  const group = s.groups.find((g) => g.id === item.groupId);
  const game = s.games.find((g) => g.id === item.gameId);
  if (!group || !game) throw new Error('missing group/game');
  return createOrderItemSnapshot(game, group, item);
}
