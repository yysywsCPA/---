import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import {
  buildPriceIndex,
  childPriceCents,
  createsLinkCycle,
  getEffectivePrice,
  getLinkTargetOptions,
  priceLabelWithItems,
  syncDerivedPrices,
} from '@/domain/priceTree';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';
import { parseBackupText } from '@/domain/backup';
import { makePriceItem } from '../factories';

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
    unit: '个',
    description: '',
    note: '',
    enabled: true,
    ...overrides,
  };
}

function setupScene() {
  const store = () => useAppStore.getState();
  const game = store().addGame({ name: '关联测试游戏' });
  if (!game.ok) throw new Error('add game failed');
  const hostGroup = store().addGroup({ gameId: game.id, name: '托管' });
  const mapGroup = store().addGroup({ gameId: game.id, name: '地图收集' });
  const packGroup = store().addGroup({ gameId: game.id, name: '开荒套餐' });
  if (!hostGroup.ok || !mapGroup.ok || !packGroup.ok) throw new Error('add groups failed');
  const putuo = store().addItem(baseItemInput(game.id, hostGroup.id, { name: '普托', price: 10000, unit: '月' }));
  const jingtuo = store().addItem(baseItemInput(game.id, hostGroup.id, { name: '精托', price: 18000, unit: '月' }));
  const base = store().addItem(baseItemInput(game.id, mapGroup.id, { name: '基础区域', price: 4000, unit: '图' }));
  const sg = store().addItem(
    baseItemInput(game.id, mapGroup.id, { name: '四号谷地', price: null, autoPrice: 'sum-children', unit: '图' }),
  );
  if (!putuo.ok || !jingtuo.ok || !base.ok || !sg.ok) throw new Error('add seed items failed');
  const sgChild = store().addItem(
    baseItemInput(game.id, mapGroup.id, { name: '枢纽区', price: 6000, unit: '图', parentId: sg.id }),
  );
  if (!sgChild.ok) throw new Error('add bundled child failed');
  const pack = store().addItem(
    baseItemInput(game.id, packGroup.id, { name: '开荒套餐A', price: null, autoPrice: 'sum-children', unit: '套' }),
  );
  if (!pack.ok) throw new Error('add bundle failed');
  return {
    gameId: game.id,
    hostGroupId: hostGroup.id,
    mapGroupId: mapGroup.id,
    packGroupId: packGroup.id,
    putuoId: putuo.id,
    jingtuoId: jingtuo.id,
    baseId: base.id,
    sgId: sg.id,
    sgChildId: sgChild.id,
    packId: pack.id,
  };
}

describe('priceTree linked sub-item pricing', () => {
  it('adds linked target prices (including bundles) into bundle sums and keeps them in sync', () => {
    const plain = makePriceItem({ id: 'plain', groupId: 'g-host', name: '普托', price: 10000 });
    const bundle = makePriceItem({
      id: 'bundle',
      groupId: 'g-map',
      name: '四号谷地',
      autoPrice: 'sum-children',
      price: 0,
    });
    const b1 = makePriceItem({ id: 'b1', groupId: 'g-map', parentId: 'bundle', name: '枢纽区', price: 4000, sort: 1 });
    const b2 = makePriceItem({ id: 'b2', groupId: 'g-map', parentId: 'bundle', name: '高地', price: 2500, sort: 2 });
    const parent = makePriceItem({
      id: 'parent',
      groupId: 'g-pack',
      name: '开荒套餐',
      autoPrice: 'sum-children',
      price: 0,
    });
    const c1 = makePriceItem({ id: 'c1', groupId: 'g-pack', parentId: 'parent', name: '关联普托', price: 0, sort: 1, linkedItemId: 'plain' });
    const c2 = makePriceItem({ id: 'c2', groupId: 'g-pack', parentId: 'parent', name: '关联四号谷地', price: 0, sort: 2, linkedItemId: 'bundle' });
    const c3 = makePriceItem({ id: 'c3', groupId: 'g-pack', parentId: 'parent', name: '手动子项', price: 500, sort: 3 });
    const items = [plain, bundle, b1, b2, parent, c1, c2, c3];

    expect(childPriceCents(c1, items)).toBe(10000);
    expect(childPriceCents(c2, items)).toBe(6500);
    expect(getEffectivePrice(parent, items)).toBe(17000);
    expect(priceLabelWithItems(parent, items)).toBe('¥170.00');
    expect(priceLabelWithItems(c1, items)).toBe('¥100.00');
    expect(priceLabelWithItems(c2, items)).toBe('¥65.00');

    const synced = syncDerivedPrices(items);
    expect(synced.find((i) => i.id === 'c1')).toMatchObject({ priceType: 'fixed', price: 10000 });
    expect(synced.find((i) => i.id === 'c2')).toMatchObject({ priceType: 'fixed', price: 6500 });
    expect(synced.find((i) => i.id === 'parent')?.price).toBe(17000);

    const idx = buildPriceIndex(items);
    expect(idx.labels.get('c1')).toBe('¥100.00');
    expect(idx.labels.get('c2')).toBe('¥65.00');
    expect(idx.labels.get('parent')).toBe('¥170.00');

    // target price changes propagate to linked children and the parent sum
    const targetChanged = syncDerivedPrices(items.map((i) => (i.id === 'plain' ? { ...i, price: 12000 } : i)));
    expect(targetChanged.find((i) => i.id === 'c1')?.price).toBe(12000);
    expect(targetChanged.find((i) => i.id === 'parent')?.price).toBe(19000);

    // disabling a linked child removes it from the bundle sum; disabling a bundle target child lowers its price
    const disabledChild = items.map((i) => (i.id === 'c1' ? { ...i, enabled: false } : i));
    expect(getEffectivePrice(parent, disabledChild)).toBe(7000);
    const disabledBundleChild = items.map((i) => (i.id === 'b2' ? { ...i, enabled: false } : i));
    expect(getEffectivePrice(parent, disabledBundleChild)).toBe(14500);

    // missing target contributes 0 and never crashes
    expect(childPriceCents({ ...c1, linkedItemId: 'missing' }, items)).toBe(0);
  });

  it('guards against circular links between bundles', () => {
    const a = makePriceItem({ id: 'a', name: '套餐A', autoPrice: 'sum-children', price: 0 });
    const ac = makePriceItem({ id: 'ac', parentId: 'a', name: '子A', linkedItemId: 'b', price: 0 });
    const b = makePriceItem({ id: 'b', name: '套餐B', autoPrice: 'sum-children', price: 0 });
    const bc = makePriceItem({ id: 'bc', parentId: 'b', name: '子B', linkedItemId: 'a', price: 0 });
    const items = [a, ac, b, bc];
    expect(() => getEffectivePrice(a, items)).not.toThrow();
    expect(getEffectivePrice(a, items)).toBe(0);
    expect(syncDerivedPrices(items).every((i) => i.price === 0)).toBe(true);
    expect(createsLinkCycle(items, 'a', 'b')).toBe(true);
    expect(createsLinkCycle(items, 'a', 'a')).toBe(true);
  });

  it('lists link targets from any group in the same game, excluding the parent and non-fixed items', () => {
    const groups = [
      { id: 'g1', gameId: 'game1', name: '托管', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g2', gameId: 'game1', name: '开荒套餐', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g3', gameId: 'game2', name: '其他游戏', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const plain = makePriceItem({ id: 'plain', gameId: 'game1', groupId: 'g1', name: '普托', price: 10000 });
    const range = makePriceItem({ id: 'range', gameId: 'game1', groupId: 'g1', name: '范围项目', priceType: 'range', minPrice: 100, maxPrice: 200 });
    const parent = makePriceItem({ id: 'parent', gameId: 'game1', groupId: 'g2', name: '开荒套餐', autoPrice: 'sum-children', price: 0 });
    const child = makePriceItem({ id: 'child', gameId: 'game1', groupId: 'g2', parentId: 'parent', name: '子项', price: 100 });
    const otherGame = makePriceItem({ id: 'other', gameId: 'game2', groupId: 'g3', name: '别的项目', price: 5000 });
    const options = getLinkTargetOptions([plain, range, parent, child, otherGame], groups, 'game1', 'parent', null);
    expect(options.map((o) => o.item.id)).toEqual(['plain']);
    expect(options[0].groupName).toBe('托管');
  });
});

describe('store linked sub-item actions', () => {
  beforeEach(reset);

  it('links a sub-item to another group project, auto-calculates prices and reacts to target edits', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();

    // add linked sub-item referencing 托管 · 普托 (¥100)
    const linked1 = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联普托',
        parentId: scene.packId,
        linkedItemId: scene.putuoId,
        price: null,
      }),
    );
    expect(linked1.ok).toBe(true);
    if (!linked1.ok) return;
    let child = store().items.find((i) => i.id === linked1.id)!;
    expect(child).toMatchObject({ linkedItemId: scene.putuoId, parentId: scene.packId, priceType: 'fixed', price: 10000 });
    expect(store().items.find((i) => i.id === scene.packId)).toMatchObject({ autoPrice: 'sum-children', price: 10000 });

    // add linked sub-item referencing 地图收集 · 四号谷地 bundle (¥60)
    const linked2 = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联四号谷地',
        parentId: scene.packId,
        linkedItemId: scene.sgId,
        unit: '图',
      }),
    );
    expect(linked2.ok).toBe(true);
    if (!linked2.ok) return;
    expect(store().items.find((i) => i.id === linked2.id)).toMatchObject({ linkedItemId: scene.sgId, price: 6000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(16000);

    // target plain project price change automatically syncs the linked child and parent bundle
    expect(store().updateItem(scene.putuoId, { price: 12000 }).ok).toBe(true);
    child = store().items.find((i) => i.id === linked1.id)!;
    expect(child.price).toBe(12000);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(18000);

    // target bundle child price change also flows through
    expect(store().updateItem(scene.sgChildId, { price: 8000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked2.id)?.price).toBe(8000);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(20000);

    // disabling the linked child removes it from the parent sum; re-enabling restores it
    store().toggleItem(linked1.id, false);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(8000);
    store().toggleItem(linked1.id, true);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(20000);

    // switching the linked target updates the price
    expect(store().updateItem(linked1.id, { linkedItemId: scene.jingtuoId }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemId: scene.jingtuoId, price: 18000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(26000);

    // unlinking keeps the last synced price as a normal fixed child and can be edited manually
    expect(store().updateItem(linked1.id, { linkedItemId: null, price: 5000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemId: null, priceType: 'fixed', price: 5000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(13000);
  });

  it('validates link targets and rejects circular dependencies', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();

    // only sub-items can link
    expect(
      store().addItem(baseItemInput(scene.gameId, scene.packGroupId, { name: '顶层关联', linkedItemId: scene.putuoId })),
    ).toMatchObject({ ok: false, error: '仅子项可以关联其他代肝项目' });
    // cannot link to the parent itself
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联自己', parentId: scene.packId, linkedItemId: scene.packId }),
      ),
    ).toMatchObject({ ok: false, error: '子项不能关联当前组合项自身' });
    // cannot link to a sub-item (only top-level projects)
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联子项', parentId: scene.packId, linkedItemId: scene.sgChildId }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联顶层的代肝项目（不能关联子项）' });
    // cannot link to a missing item
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联不存在', parentId: scene.packId, linkedItemId: 'missing' }),
      ),
    ).toMatchObject({ ok: false, error: '关联的代肝项目不存在' });
    // cannot link to a range or free project
    const range = store().addItem(
      baseItemInput(scene.gameId, scene.hostGroupId, {
        name: '范围项目',
        priceType: 'range',
        price: null,
        minPrice: 100,
        maxPrice: 200,
      }),
    );
    if (!range.ok) throw new Error('add range failed');
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联范围', parentId: scene.packId, linkedItemId: range.id }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联固定价或组合项项目' });
    // cannot link to another game's item
    const otherGame = store().addGame({ name: '另一个游戏' });
    if (!otherGame.ok) throw new Error('add other game failed');
    const otherGroup = store().addGroup({ gameId: otherGame.id, name: '托管' });
    if (!otherGroup.ok) throw new Error('add other group failed');
    const otherItem = store().addItem(baseItemInput(otherGame.id, otherGroup.id, { name: '别游项目', price: 5000 }));
    if (!otherItem.ok) throw new Error('add other item failed');
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联别游', parentId: scene.packId, linkedItemId: otherItem.id }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联同一游戏分类下的代肝项目' });

    // circular dependency: bundle B has a child linked to A, then A's child tries to link to B
    const packB = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: '开荒套餐B', price: null, autoPrice: 'sum-children' }),
    );
    if (!packB.ok) throw new Error('add pack B failed');
    const bChild = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: 'B关联A', parentId: packB.id, linkedItemId: scene.packId }),
    );
    if (!bChild.ok) throw new Error('add B child failed');
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: 'A关联B', parentId: scene.packId, linkedItemId: packB.id }),
      ),
    ).toMatchObject({ ok: false, error: '关联会形成循环，请选择其他代肝项目' });
  });

  it('clears links when the referenced project or group is deleted and keeps historical order snapshots', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联普托',
        parentId: scene.packId,
        linkedItemId: scene.putuoId,
      }),
    );
    if (!linked.ok) throw new Error('add linked failed');
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(10000);

    // order snapshot uses the linked target price and stays frozen after target deletion
    const game = store().games.find((g) => g.id === scene.gameId)!;
    const packGroup = store().groups.find((g) => g.id === scene.packGroupId)!;
    const child = store().items.find((i) => i.id === linked.id)!;
    const parent = store().items.find((i) => i.id === scene.packId)!;
    const childSnap = createOrderItemSnapshot(game, packGroup, child, store().items);
    expect(childSnap).toMatchObject({ referenceType: 'fixed', referencePrice: 10000, actualUnitPrice: 10000, subtotal: 10000 });
    const parentSnap = createOrderItemSnapshot(game, packGroup, parent, store().items);
    expect(parentSnap).toMatchObject({ referenceType: 'fixed', referencePrice: 10000, actualUnitPrice: 10000, subtotal: 10000 });

    // deleting the target clears linkedItemId but keeps the last synced price
    store().deleteItem(scene.putuoId);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({ linkedItemId: null, price: 10000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(10000);

    // deleting the whole target group also clears links pointing at its items
    const linked2 = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联四号谷地',
        parentId: scene.packId,
        linkedItemId: scene.sgId,
      }),
    );
    if (!linked2.ok) throw new Error('add linked2 failed');
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(16000);
    store().deleteGroup(scene.mapGroupId);
    expect(store().items.find((i) => i.id === linked2.id)).toMatchObject({ linkedItemId: null, price: 6000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(16000);
  });

  it('exports and imports linked items through backups and validates the reference', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联普托',
        parentId: scene.packId,
        linkedItemId: scene.putuoId,
      }),
    );
    if (!linked.ok) throw new Error('add linked failed');
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.items.find((i) => i.id === linked.id)?.linkedItemId).toBe(scene.putuoId);

    const broken = JSON.parse(backup.text) as { data: { items: Array<{ id: string; linkedItemId?: string | null }> } };
    const target = broken.data.items.find((i) => i.id === linked.id)!;
    target.linkedItemId = 'not-exist';
    const bad = parseBackupText(JSON.stringify(broken));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('关联了不存在的代肝项目');

    const childTarget = JSON.parse(backup.text) as { data: { items: Array<{ id: string; linkedItemId?: string | null }> } };
    const target2 = childTarget.data.items.find((i) => i.id === linked.id)!;
    target2.linkedItemId = scene.sgChildId;
    const bad2 = parseBackupText(JSON.stringify(childTarget));
    expect(bad2.ok).toBe(false);
    if (!bad2.ok) expect(bad2.error).toContain('必须为顶层项目');
  });
});
