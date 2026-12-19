import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { getChildItems, getEffectivePrice, getTopLevelItems, priceLabelWithItems, sortBySort } from '@/domain/priceTree';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function baseItemInput(gameId: string, groupId: string, overrides: Record<string, unknown> = {}) {
  return {
    gameId,
    groupId,
    name: '项目',
    priceType: 'fixed' as const,
    price: 0,
    minPrice: null,
    maxPrice: null,
    unit: '图',
    description: '',
    note: '',
    enabled: true,
    ...overrides,
  };
}

function setupCustomGame() {
  const store = () => useAppStore.getState();
  const game = store().addGame({ name: '层级游戏' });
  if (!game.ok) throw new Error('add game failed');
  const group = store().addGroup({ gameId: game.id, name: '地图收集' });
  if (!group.ok) throw new Error('add group failed');
  return { gameId: game.id, groupId: group.id };
}

describe('seed map hierarchy', () => {
  beforeEach(reset);

  it('四号谷地 / 武陵 are sum bundles whose price equals the sum of their subregions', () => {
    const s = useAppStore.getState();
    const en = s.games.find((g) => g.name === '终末地')!;
    const mapGroup = s.groups.find((g) => g.gameId === en.id && g.name === '地图收集')!;
    const mapItems = s.items.filter((i) => i.groupId === mapGroup.id);
    const tops = getTopLevelItems(mapItems);
    expect(tops.map((i) => i.name)).toEqual(['四号谷地', '武陵']);
    for (const top of tops) {
      expect(top.autoPrice).toBe('sum-children');
      expect(top.priceType).toBe('fixed');
      const children = getChildItems(mapItems, top.id);
      const expected = children.filter((c) => c.enabled && c.priceType === 'fixed').reduce((sum, c) => sum + (c.price ?? 0), 0);
      expect(top.price).toBe(expected);
      expect(getEffectivePrice(top, s.items)).toBe(expected);
      expect(priceLabelWithItems(top, s.items)).toBe(`¥${(expected / 100).toFixed(2)}`);
    }
    const sg = tops[0];
    const wl = tops[1];
    expect(getChildItems(mapItems, sg.id).map((c) => c.name)).toEqual(['枢纽区', '供能高地', '阿伯莉采石场', '谷地通道', '源石研究园', '矿脉园区']);
    expect(getChildItems(mapItems, sg.id).map((c) => c.price)).toEqual([4000, 2000, 3000, 2000, 2000, 3000]);
    expect(sg.price).toBe(16000);
    expect(getChildItems(mapItems, wl.id)).toHaveLength(12);
    expect(wl.price).toBe(36500);
    expect(getChildItems(mapItems, wl.id).find((c) => c.name === '武陵城')?.price).toBe(5000);
    expect(getChildItems(mapItems, wl.id).find((c) => c.name === '应龙关')?.price).toBe(2500);
  });
});

describe('price item hierarchy store actions', () => {
  beforeEach(reset);

  it('adding children auto-converts a parent into a sum bundle and stays in sync', () => {
    const store = () => useAppStore.getState();
    const { gameId, groupId } = setupCustomGame();
    const parentRes = store().addItem(baseItemInput(gameId, groupId, { name: '测试大区', price: 5000 }));
    expect(parentRes.ok).toBe(true);
    if (!parentRes.ok) return;
    const parentId = parentRes.id;
    expect(store().items.find((i) => i.id === parentId)).toMatchObject({ price: 5000, autoPrice: null });

    const c1 = store().addItem(baseItemInput(gameId, groupId, { name: '子区A', price: 3000, parentId }));
    const c2 = store().addItem(baseItemInput(gameId, groupId, { name: '子区B', price: 2000, parentId }));
    expect(c1.ok && c2.ok).toBe(true);
    if (!c1.ok || !c2.ok) return;
    let parent = store().items.find((i) => i.id === parentId)!;
    expect(parent).toMatchObject({ autoPrice: 'sum-children', price: 5000, priceType: 'fixed' });
    expect(store().items.find((i) => i.id === c1.id)?.parentId).toBe(parentId);
    expect(store().items.find((i) => i.id === c1.id)?.sort).toBe(1);
    expect(store().items.find((i) => i.id === c2.id)?.sort).toBe(2);

    // duplicate name within same parent rejected, but allowed under another parent
    expect(store().addItem(baseItemInput(gameId, groupId, { name: '子区A', price: 100, parentId }))).toMatchObject({ ok: false });
    // range and nested children rejected
    expect(store().addItem(baseItemInput(gameId, groupId, { name: '范围子项', priceType: 'range', price: null, minPrice: 100, maxPrice: 200, parentId }))).toMatchObject({ ok: false });
    expect(store().addItem(baseItemInput(gameId, groupId, { name: '二级子项', price: 100, parentId: c1.id }))).toMatchObject({ ok: false });

    // free child contributes 0
    const free = store().addItem(baseItemInput(gameId, groupId, { name: '免费子区', priceType: 'free', price: null, parentId }));
    expect(free.ok).toBe(true);
    if (!free.ok) return;
    expect(store().items.find((i) => i.id === parentId)?.price).toBe(5000);

    // disable / enable child updates parent sum
    store().toggleItem(c1.id, false);
    expect(store().items.find((i) => i.id === parentId)?.price).toBe(2000);
    store().toggleItem(c1.id, true);
    expect(store().items.find((i) => i.id === parentId)?.price).toBe(5000);

    // change child price updates parent sum
    expect(store().updateItem(c1.id, { price: 2500 }).ok).toBe(true);
    parent = store().items.find((i) => i.id === parentId)!;
    expect(parent.price).toBe(4500);

    // parent with children cannot disable automatic sum; cannot move child to another group
    expect(store().updateItem(parentId, { autoPrice: null })).toMatchObject({ ok: false });
    const otherGroup = store().addGroup({ gameId, name: '其他分组' });
    if (otherGroup.ok) {
      expect(store().updateItem(c1.id, { groupId: otherGroup.id })).toMatchObject({ ok: false });
    }

    // delete child recalculates parent
    store().deleteItem(c2.id);
    expect(store().items.find((i) => i.id === parentId)?.price).toBe(2500);
    expect(store().items.some((i) => i.id === c2.id)).toBe(false);
  });

  it('supports creating a bundle parent directly and adding children later', () => {
    const store = () => useAppStore.getState();
    const { gameId, groupId } = setupCustomGame();
    const bundle = store().addItem(
      baseItemInput(gameId, groupId, { name: '新大区', priceType: 'fixed', price: null, autoPrice: 'sum-children' }),
    );
    expect(bundle.ok).toBe(true);
    if (!bundle.ok) return;
    expect(store().items.find((i) => i.id === bundle.id)).toMatchObject({ autoPrice: 'sum-children', price: 0, priceType: 'fixed' });
    const child = store().addItem(baseItemInput(gameId, groupId, { name: '新子区', price: 1234, parentId: bundle.id }));
    expect(child.ok).toBe(true);
    expect(store().items.find((i) => i.id === bundle.id)?.price).toBe(1234);
  });

  it('reorders children within their parent without disturbing top-level order', () => {
    const store = () => useAppStore.getState();
    const { gameId, groupId } = setupCustomGame();
    const p1 = store().addItem(baseItemInput(gameId, groupId, { name: '组合A' }));
    const p2 = store().addItem(baseItemInput(gameId, groupId, { name: '组合B' }));
    if (!p1.ok || !p2.ok) throw new Error('add parents failed');
    const a = store().addItem(baseItemInput(gameId, groupId, { name: 'A1', price: 100, parentId: p1.id }));
    const b = store().addItem(baseItemInput(gameId, groupId, { name: 'A2', price: 200, parentId: p1.id }));
    const c = store().addItem(baseItemInput(gameId, groupId, { name: 'A3', price: 300, parentId: p1.id }));
    if (!a.ok || !b.ok || !c.ok) throw new Error('add children failed');
    store().moveItem(c.id, -1);
    const children = sortBySort(store().items.filter((i) => i.parentId === p1.id)).map((i) => i.name);
    expect(children).toEqual(['A1', 'A3', 'A2']);
    const tops = sortBySort(store().items.filter((i) => i.groupId === groupId && !i.parentId)).map((i) => i.name);
    expect(tops).toEqual(['组合A', '组合B']);
  });

  it('deleting a bundle cascades its children and keeps historical order snapshots', () => {
    const store = () => useAppStore.getState();
    const { gameId, groupId } = setupCustomGame();
    const parentRes = store().addItem(baseItemInput(gameId, groupId, { name: '删除大区', priceType: 'fixed', price: null, autoPrice: 'sum-children' }));
    if (!parentRes.ok) throw new Error('add parent failed');
    const c1 = store().addItem(baseItemInput(gameId, groupId, { name: '子1', price: 4000, parentId: parentRes.id }));
    const c2 = store().addItem(baseItemInput(gameId, groupId, { name: '子2', price: 6000, parentId: parentRes.id }));
    if (!c1.ok || !c2.ok) throw new Error('add children failed');
    const game = store().games.find((g) => g.id === gameId)!;
    const group = store().groups.find((g) => g.id === groupId)!;
    const parent = store().items.find((i) => i.id === parentRes.id)!;
    const snap = createOrderItemSnapshot(game, group, parent, store().items);
    expect(snap).toMatchObject({ referenceType: 'fixed', referencePrice: 10000, actualUnitPrice: 10000, subtotal: 10000 });
    const created = store().createOrder({
      customerName: '层级客户',
      orderedAt: '2026-12-19T04:00:00.000Z',
      gameId,
      items: [snap],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    store().deleteItem(parentRes.id);
    expect(store().items.filter((i) => [parentRes.id, c1.id, c2.id].includes(i.id))).toHaveLength(0);
    const order = store().orders.find((o) => o.id === created.id)!;
    expect(order.items[0]).toMatchObject({ name: '删除大区', actualUnitPrice: 10000, subtotal: 10000, priceItemId: null });
    expect(order.total).toBe(10000);
  });
});
