import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { loadData } from '@/data/storage';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';
import { sortBySort } from '@/domain/priceTree';

function resetStore() {
  localStorage.clear();
  vi.restoreAllMocks();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function gameIdByName(name: string): string {
  const g = useAppStore.getState().games.find((x) => x.name === name);
  if (!g) throw new Error(`missing game ${name}`);
  return g.id;
}

describe('seed · 终末地', () => {
  beforeEach(resetStore);

  it('creates default platforms and the 终末地 price structure', () => {
    const s = useAppStore.getState();
    expect(s.platforms.map((p) => p.name)).toEqual(['B站', '闲鱼', '小黑盒']);
    const game = s.games.find((g) => g.name === '终末地');
    expect(game).toBeTruthy();
    const groups = sortBySort(s.groups.filter((g) => g.gameId === game!.id));
    expect(groups.map((g) => g.name)).toEqual(['托管', '地图收集', '任务', '常驻活动', '基建']);
    const groupId = (name: string) => groups.find((g) => g.name === name)!.id;
    const itemNames = (groupName: string) =>
      sortBySort(s.items.filter((i) => i.groupId === groupId(groupName))).map((i) => i.name);
    expect(itemNames('托管')).toEqual(['普托', '精托', '全托']);
    expect(itemNames('任务')).toEqual(['主线任务', '支线任务', '角色任务']);
    expect(itemNames('常驻活动')).toEqual([
      '蚀像寻遗',
      '挽弓试炼',
      '阵列建设',
      '秘境行者',
      '影拓丰碑',
      '战争回响',
      '烟火生缘',
    ]);
    expect(itemNames('基建')).toEqual(['矿点', '拉线', '基建毕业蓝图']);
    const find = (name: string) => s.items.find((i) => i.name === name)!;
    expect(find('普托')).toMatchObject({ priceType: 'fixed', unit: '月' });
    expect(find('主线任务')).toMatchObject({ priceType: 'fixed', unit: '进程', autoPrice: 'sum-children', price: 0 });
    expect(find('支线任务')).toMatchObject({ unit: '个', autoPrice: 'sum-children', price: 0 });
    expect(find('角色任务')).toMatchObject({ unit: '个', autoPrice: 'sum-children', price: 0 });
    expect(find('矿点')).toMatchObject({ unit: '图' });
    expect(find('拉线')).toMatchObject({ unit: '图' });
    expect(find('基建毕业蓝图')).toMatchObject({ priceType: 'free', unit: '份' });
    expect(find('基建毕业蓝图')).toMatchObject({ description: '', note: '' });
    for (const it of s.items) {
      expect(it.description).toBe('');
      expect(it.note).toBe('');
    }
    expect(s.items.some((i) => i.name.includes('四号谷地'))).toBe(true);
    expect(s.items.some((i) => i.name.includes('武陵'))).toBe(true);
    expect(s.items.length).toBe(36);
  });

  it('persists seed on first init', () => {
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data.games.map((g) => g.name)).toEqual(['终末地']);
  });
});

describe('price list store actions', () => {
  beforeEach(resetStore);

  it('adds, validates, renames and reorders games', () => {
    const store = () => useAppStore.getState();
    expect(store().addGame({ name: '   ' })).toMatchObject({ ok: false });
    expect(store().addGame({ name: '终末地' })).toMatchObject({ ok: false });
    const g2 = store().addGame({ name: '原神', note: '新游戏' });
    expect(g2.ok).toBe(true);
    if (!g2.ok) return;
    const g3 = store().addGame({ name: '崩铁' });
    if (!g3.ok) return;
    expect(store().games.find((g) => g.id === g2.id)?.sort).toBe(2);
    expect(store().games.find((g) => g.id === g3.id)?.sort).toBe(3);

    store().moveGame(g3.id, -1);
    expect(sortBySort(store().games).map((g) => g.name)).toEqual(['终末地', '崩铁', '原神']);
    expect(store().games.map((g) => g.sort).sort()).toEqual([1, 2, 3]);
    store().moveGame(g3.id, 1);
    expect(sortBySort(store().games).map((g) => g.name)).toEqual(['终末地', '原神', '崩铁']);

    expect(store().updateGame(g2.id, { name: '崩铁' })).toMatchObject({ ok: false });
    expect(store().updateGame(g2.id, { name: '原神2', note: '改', enabled: false }).ok).toBe(true);
    expect(store().games.find((g) => g.id === g2.id)).toMatchObject({ name: '原神2', note: '改', enabled: false });
    store().toggleGame(g2.id, true);
    expect(store().games.find((g) => g.id === g2.id)?.enabled).toBe(true);
  });

  it('adds groups and items with validation, uniqueness and sorting', () => {
    const store = () => useAppStore.getState();
    const en = gameIdByName('终末地');
    expect(store().addGroup({ gameId: en, name: '托管' })).toMatchObject({ ok: false });
    expect(store().addGroup({ gameId: 'missing', name: 'X' })).toMatchObject({ ok: false });
    const gr = store().addGroup({ gameId: en, name: '活动' });
    expect(gr.ok).toBe(true);
    if (!gr.ok) return;
    expect(store().groups.find((g) => g.id === gr.id)?.sort).toBe(6);

    const base = {
      gameId: en,
      groupId: gr.id,
      priceType: 'fixed' as const,
      price: 1200,
      minPrice: null,
      maxPrice: null,
      unit: '次',
      description: '完成一次',
      note: '',
    };
    expect(store().addItem({ ...base, name: '' })).toMatchObject({ ok: false });
    const it1 = store().addItem({ ...base, name: '活动一' });
    expect(it1.ok).toBe(true);
    expect(store().addItem({ ...base, name: '活动一' })).toMatchObject({ ok: false });
    expect(store().addItem({ ...base, name: '缺价', price: null })).toMatchObject({ ok: false });
    expect(store().addItem({ ...base, name: '范围错', priceType: 'range', price: null, minPrice: 300, maxPrice: 100 })).toMatchObject({
      ok: false,
    });
    const itRange = store().addItem({
      ...base,
      name: '范围项',
      priceType: 'range',
      price: null,
      minPrice: 100,
      maxPrice: 900,
    });
    expect(itRange.ok).toBe(true);
    const itFree = store().addItem({ ...base, name: '免费项', priceType: 'free', price: 500 });
    expect(itFree.ok).toBe(true);
    if (!itRange.ok || !itFree.ok) return;
    const createdRange = store().items.find((i) => i.id === itRange.id)!;
    expect(createdRange).toMatchObject({ price: null, minPrice: 100, maxPrice: 900 });
    expect(store().items.find((i) => i.id === itFree.id)).toMatchObject({ price: null, minPrice: null, maxPrice: null });

    // reorder items inside group
    store().moveItem(itFree.id, -1);
    const sorted = sortBySort(store().items.filter((i) => i.groupId === gr.id));
    expect(sorted.map((i) => i.name)).toEqual(['活动一', '免费项', '范围项']);

    // update with invalid range is rejected
    expect(store().updateItem(itRange.id, { minPrice: 1000, maxPrice: 500 })).toMatchObject({ ok: false });
    expect(store().updateItem(itRange.id, { name: '活动一' })).toMatchObject({ ok: false });
    expect(store().updateItem(itRange.id, { name: '范围项改', minPrice: 200, maxPrice: 800 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === itRange.id)).toMatchObject({ name: '范围项改', minPrice: 200, maxPrice: 800 });

    // moving item to another group gets a new sort at the end
    const hostId = store().groups.find((g) => g.name === '托管')!.id;
    expect(store().updateItem(itFree.id, { groupId: hostId }).ok).toBe(true);
    const moved = store().items.find((i) => i.id === itFree.id)!;
    expect(moved.groupId).toBe(hostId);
    expect(moved.sort).toBe(4);
  });

  it('reorders groups within their game', () => {
    const store = () => useAppStore.getState();
    const en = gameIdByName('终末地');
    const groups = sortBySort(store().groups.filter((g) => g.gameId === en));
    store().moveGroup(groups[4].id, -1);
    expect(sortBySort(store().groups.filter((g) => g.gameId === en)).map((g) => g.name)).toEqual([
      '托管',
      '地图收集',
      '任务',
      '基建',
      '常驻活动',
    ]);
  });

  it('deleting a game cascades groups/items and keeps order snapshots', () => {
    const store = () => useAppStore.getState();
    const en = gameIdByName('终末地');
    const game = store().games.find((g) => g.id === en)!;
    const group = store().groups.find((g) => g.gameId === en && g.name === '基建')!;
    const item = store().items.find((i) => i.groupId === group.id && i.name === '基建毕业蓝图')!;
    const snap = createOrderItemSnapshot(game, group, item);
    const created = store().createOrder({
      customerName: '张三',
      orderedAt: new Date().toISOString(),
      gameId: en,
      items: [snap],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    expect(created.ok).toBe(true);
    const groupCount = store().groups.filter((g) => g.gameId === en).length;
    const itemCount = store().items.filter((i) => i.gameId === en).length;
    store().deleteGame(en);
    expect(store().games).toHaveLength(0);
    expect(store().groups).toHaveLength(0);
    expect(store().items).toHaveLength(0);
    expect(groupCount).toBe(5);
    expect(itemCount).toBe(36);
    const order = store().orders[0];
    expect(order.gameId).toBeNull();
    expect(order.gameName).toBe('终末地');
    expect(order.items[0].name).toBe('基建毕业蓝图');
    expect(order.items[0].priceItemId).toBeNull();
    expect(order.total).toBe(0);
  });

  it('deleting a group/item clears dangling references but keeps snapshot', () => {
    const store = () => useAppStore.getState();
    const en = gameIdByName('终末地');
    const game = store().games.find((g) => g.id === en)!;
    const group = store().groups.find((g) => g.gameId === en && g.name === '任务')!;
    const item = store().items.find((i) => i.groupId === group.id && i.name === '主线任务')!;
    const snap = createOrderItemSnapshot(game, group, item);
    store().updateItem(item.id, { minPrice: 1000, maxPrice: 5000 });
    const currentItem = store().items.find((i) => i.id === item.id)!;
    const res = store().createOrder({
      customerName: '李四',
      orderedAt: new Date().toISOString(),
      gameId: en,
      items: [{ ...snap, actualUnitPrice: 2000, actualPriceFilled: true, subtotal: 2000, priceItemId: currentItem.id }],
      rushFee: 0,
      discount: 0,
      total: 2000,
      totalOverridden: false,
      note: '',
    });
    expect(res.ok).toBe(true);
    store().deleteItem(currentItem.id);
    expect(store().items.some((i) => i.id === currentItem.id)).toBe(false);
    expect(store().orders[0].items[0]).toMatchObject({ name: '主线任务', priceItemId: null, subtotal: 2000 });
    expect(store().orders[0].total).toBe(2000);

    const otherItem = store().items.find((i) => i.groupId === group.id)!;
    store().deleteGroup(group.id);
    expect(store().items.some((i) => i.groupId === group.id)).toBe(false);
    expect(store().items.some((i) => i.id === otherItem.id)).toBe(false);
    expect(store().orders[0].items[0].subtotal).toBe(2000);
  });

  it('persists price edits and reports save failures', () => {
    const store = () => useAppStore.getState();
    const added = store().addGame({ name: '新游戏' });
    expect(added.ok).toBe(true);
    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().games.map((g) => g.name)).toContain('新游戏');

    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const e = new Error('quota');
      e.name = 'QuotaExceededError';
      throw e;
    });
    const second = store().addGame({ name: '失败的游戏' });
    expect(second.ok).toBe(true); // in-memory update still succeeds
    expect(store().saveState).toBe('error');
    expect(store().saveError).toContain('存储空间已满');
    spy.mockRestore();
    expect(store().retrySave()).toBe(true);
    expect(store().saveState).toBe('saved');
    expect(store().saveError).toBeNull();
  });
});
