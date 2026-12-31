import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import {
  buildPriceIndex,
  childPriceCents,
  createsLinkCycle,
  getEffectivePrice,
  getLinkedContentLeafIds,
  getLinkedChildSelectionIds,
  getLinkedContentGroups,
  getLinkedItemIds,
  getLinkedOverride,
  getLinkedTargetCents,
  getLinkedTargets,
  getLinkTargetOptions,
  getMaxLinkDepth,
  flattenLinkedGroupLeaves,
  MAX_LINK_NEST_DEPTH,
  linkedTargetNames,
  normalizeLinkedItemChildIds,
  normalizeLinkedItemOverrides,
  normalizeLinkedItemQuantities,
  priceLabelWithItems,
  resolveLinkedQuantity,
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

describe('priceTree multi-linked sub-item pricing', () => {
  it('sums all linked targets (including bundles) into bundle sums and keeps them in sync', () => {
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
    const c1 = makePriceItem({
      id: 'c1',
      groupId: 'g-pack',
      parentId: 'parent',
      name: '关联多个项目',
      price: 0,
      sort: 1,
      linkedItemIds: ['plain', 'bundle'],
    });
    const c2 = makePriceItem({ id: 'c2', groupId: 'g-pack', parentId: 'parent', name: '手动子项', price: 500, sort: 2 });
    const items = [plain, bundle, b1, b2, parent, c1, c2];

    expect(getLinkedItemIds(c1)).toEqual(['plain', 'bundle']);
    expect(getLinkedTargets(c1, items).map((i) => i.id)).toEqual(['plain', 'bundle']);
    expect(linkedTargetNames(c1, items)).toBe('普托、四号谷地');
    expect(childPriceCents(c1, items)).toBe(16500);
    expect(getEffectivePrice(parent, items)).toBe(17000);
    expect(priceLabelWithItems(parent, items)).toBe('¥170.00');
    expect(priceLabelWithItems(c1, items)).toBe('¥165.00');

    const synced = syncDerivedPrices(items);
    expect(synced.find((i) => i.id === 'c1')).toMatchObject({ priceType: 'fixed', price: 16500 });
    expect(synced.find((i) => i.id === 'parent')?.price).toBe(17000);

    const idx = buildPriceIndex(items);
    expect(idx.labels.get('c1')).toBe('¥165.00');
    expect(idx.labels.get('parent')).toBe('¥170.00');

    // target price changes propagate to the multi-linked child and the parent sum
    const targetChanged = syncDerivedPrices(items.map((i) => (i.id === 'plain' ? { ...i, price: 12000 } : i)));
    expect(targetChanged.find((i) => i.id === 'c1')?.price).toBe(18500);
    expect(targetChanged.find((i) => i.id === 'parent')?.price).toBe(19000);

    // disabling a bundle target child lowers the linked child price and the parent sum
    const disabledBundleChild = items.map((i) => (i.id === 'b2' ? { ...i, enabled: false } : i));
    expect(getEffectivePrice(c1, disabledBundleChild)).toBe(14000);
    expect(getEffectivePrice(parent, disabledBundleChild)).toBe(14500);

    // disabling a linked child removes all of its linked targets from the bundle sum
    const disabledChild = items.map((i) => (i.id === 'c1' ? { ...i, enabled: false } : i));
    expect(getEffectivePrice(parent, disabledChild)).toBe(500);

    // missing targets in a multi-link list contribute 0 and never crash
    expect(childPriceCents({ ...c1, linkedItemIds: ['plain', 'missing'] }, items)).toBe(10000);

    // legacy single-linked data still resolves through getLinkedItemIds
    const legacy = { ...c1, linkedItemIds: undefined, linkedItemId: 'plain' };
    expect(getLinkedItemIds(legacy)).toEqual(['plain']);
    expect(childPriceCents(legacy, items)).toBe(10000);
  });

  it('guards against circular links between bundles', () => {
    const a = makePriceItem({ id: 'a', name: '套餐A', autoPrice: 'sum-children', price: 0 });
    const ac = makePriceItem({ id: 'ac', parentId: 'a', name: '子A', linkedItemIds: ['b'], price: 0 });
    const b = makePriceItem({ id: 'b', name: '套餐B', autoPrice: 'sum-children', price: 0 });
    const bc = makePriceItem({ id: 'bc', parentId: 'b', name: '子B', linkedItemIds: ['a'], price: 0 });
    const plain = makePriceItem({ id: 'plain', name: '普托', price: 1000 });
    const items = [a, ac, b, bc, plain];
    expect(() => getEffectivePrice(a, items)).not.toThrow();
    expect(getEffectivePrice(a, items)).toBe(0);
    expect(syncDerivedPrices(items).every((i) => ['a', 'ac', 'b', 'bc'].includes(i.id) ? i.price === 0 : true)).toBe(true);
    expect(createsLinkCycle(items, 'a', 'b')).toBe(true);
    expect(createsLinkCycle(items, 'a', ['plain', 'b'])).toBe(true);
    expect(createsLinkCycle(items, 'a', ['plain'])).toBe(false);
    expect(createsLinkCycle(items, 'a', 'a')).toBe(true);
  });

  it('lists link targets from any group in the same game, excluding the parent and non-fixed items', () => {
    const groups = [
      { id: 'g1', gameId: 'game1', name: '托管', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g2', gameId: 'game1', name: '开荒套餐', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g3', gameId: 'game2', name: '其他游戏', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const plain = makePriceItem({ id: 'plain', gameId: 'game1', groupId: 'g1', name: '普托', price: 10000 });
    const bundle = makePriceItem({ id: 'bundle', gameId: 'game1', groupId: 'g1', name: '组合项目', autoPrice: 'sum-children', price: 0 });
    const free = makePriceItem({ id: 'free', gameId: 'game1', groupId: 'g1', name: '免费项目', priceType: 'free', price: null });
    const range = makePriceItem({ id: 'range', gameId: 'game1', groupId: 'g1', name: '范围项目', priceType: 'range', minPrice: 100, maxPrice: 200 });
    const parent = makePriceItem({ id: 'parent', gameId: 'game1', groupId: 'g2', name: '开荒套餐', autoPrice: 'sum-children', price: 0 });
    const child = makePriceItem({ id: 'child', gameId: 'game1', groupId: 'g2', parentId: 'parent', name: '子项', price: 100 });
    const otherGame = makePriceItem({ id: 'other', gameId: 'game2', groupId: 'g3', name: '别的项目', price: 5000 });
    const options = getLinkTargetOptions([plain, bundle, free, range, parent, child, otherGame], groups, 'game1', 'parent', null);
    expect(options.map((o) => o.item.id).sort()).toEqual(['bundle', 'free', 'plain']);
    expect(options.find((o) => o.item.id === 'plain')?.groupName).toBe('托管');
  });

  it('expands a linked sub-item into linked targets and their freely selectable child contents', () => {
    const groups = [
      { id: 'g1', gameId: 'game1', name: '托管', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g2', gameId: 'game1', name: '地图收集', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g3', gameId: 'game1', name: '开荒套餐', sort: 3, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const plain = makePriceItem({ id: 'plain', gameId: 'game1', groupId: 'g1', name: '普托', price: 10000 });
    const disabledTarget = makePriceItem({ id: 'off', gameId: 'game1', groupId: 'g1', name: '已停用项目', price: 5000, enabled: false });
    const bundle = makePriceItem({ id: 'bundle', gameId: 'game1', groupId: 'g2', name: '四号谷地', autoPrice: 'sum-children', price: 6000 });
    const b1 = makePriceItem({ id: 'b1', gameId: 'game1', groupId: 'g2', parentId: 'bundle', name: '枢纽区', price: 4000, sort: 1 });
    const b2 = makePriceItem({ id: 'b2', gameId: 'game1', groupId: 'g2', parentId: 'bundle', name: '高地', price: 2000, sort: 2 });
    const bOff = makePriceItem({ id: 'bOff', gameId: 'game1', groupId: 'g2', parentId: 'bundle', name: '停用子区', price: 3000, enabled: false, sort: 3 });
    const child = makePriceItem({
      id: 'child',
      gameId: 'game1',
      groupId: 'g3',
      parentId: 'parent',
      name: '开荒内容',
      linkedItemIds: ['plain', 'bundle', 'off'],
      price: 0,
    });
    const content = getLinkedContentGroups(child, [plain, disabledTarget, bundle, b1, b2, bOff, child], groups);
    expect(content.map((g) => [g.target.id, g.groupName, g.isBundle, g.items.map((i) => i.id)])).toEqual([
      ['plain', '托管', false, ['plain']],
      ['bundle', '地图收集', true, ['b1', 'b2']],
    ]);
    // legacy single-linked data expands as well
    const legacy = getLinkedContentGroups({ linkedItemIds: undefined, linkedItemId: 'bundle' }, [bundle, b1, b2], groups);
    expect(legacy).toHaveLength(1);
    expect(legacy[0].items.map((i) => i.id)).toEqual(['b1', 'b2']);
  });

  it('multiplies linked target prices by the configured quantity only when the target allows quantity', () => {
    const plain = makePriceItem({ id: 'plain', groupId: 'g-host', name: '普托', price: 10000, allowLinkedQuantity: true });
    const locked = makePriceItem({ id: 'locked', groupId: 'g-host', name: '精托', price: 18000 });
    const bundle = makePriceItem({
      id: 'bundle',
      groupId: 'g-map',
      name: '四号谷地',
      autoPrice: 'sum-children',
      price: 6000,
      allowLinkedQuantity: true,
    });
    const b1 = makePriceItem({ id: 'b1', groupId: 'g-map', parentId: 'bundle', name: '枢纽区', price: 6000, sort: 1 });
    const parent = makePriceItem({ id: 'parent', groupId: 'g-pack', name: '开荒套餐', autoPrice: 'sum-children', price: 0 });
    const c1 = makePriceItem({
      id: 'c1',
      groupId: 'g-pack',
      parentId: 'parent',
      name: '关联多个项目',
      price: 0,
      sort: 1,
      linkedItemIds: ['plain', 'bundle'],
      linkedItemQuantities: { plain: 2, bundle: 3 },
    });
    const c2 = makePriceItem({
      id: 'c2',
      groupId: 'g-pack',
      parentId: 'parent',
      name: '关联锁定数量项目',
      price: 0,
      sort: 2,
      linkedItemIds: ['locked'],
      linkedItemQuantities: { locked: 5 },
    });
    const items = [plain, locked, bundle, b1, parent, c1, c2];

    expect(resolveLinkedQuantity(plain, { plain: 2 })).toBe(2);
    expect(resolveLinkedQuantity(locked, { locked: 5 })).toBe(1);
    expect(resolveLinkedQuantity(plain, { plain: 0 })).toBe(1);
    expect(resolveLinkedQuantity(plain, { plain: 9999 })).toBe(999);
    expect(childPriceCents(c1, items)).toBe(10000 * 2 + 6000 * 3);
    expect(childPriceCents(c2, items)).toBe(18000);
    expect(getEffectivePrice(parent, items)).toBe(10000 * 2 + 6000 * 3 + 18000);
    expect(priceLabelWithItems(parent, items)).toBe(`¥${((10000 * 2 + 6000 * 3 + 18000) / 100).toFixed(2)}`);
    expect(linkedTargetNames(c1, items)).toBe('普托 ×2、四号谷地 ×3');
    expect(linkedTargetNames(c2, items)).toBe('精托');

    const idx = buildPriceIndex(items);
    expect(idx.labels.get('c1')).toBe(`¥${((10000 * 2 + 6000 * 3) / 100).toFixed(2)}`);
    expect(idx.labels.get('parent')).toBe(`¥${((10000 * 2 + 6000 * 3 + 18000) / 100).toFixed(2)}`);
    const synced = syncDerivedPrices(items);
    expect(synced.find((i) => i.id === 'c1')?.price).toBe(10000 * 2 + 6000 * 3);
    expect(synced.find((i) => i.id === 'c2')?.price).toBe(18000);
    expect(synced.find((i) => i.id === 'parent')?.price).toBe(10000 * 2 + 6000 * 3 + 18000);

    // target price changes still scale by the configured quantity
    const changed = syncDerivedPrices(items.map((i) => (i.id === 'plain' ? { ...i, price: 12000 } : i)));
    expect(changed.find((i) => i.id === 'c1')?.price).toBe(12000 * 2 + 6000 * 3);

    // normalization keeps only selected targets that allow quantity and drops 1
    expect(normalizeLinkedItemQuantities(['plain', 'bundle', 'locked'], { plain: 2, bundle: 1, locked: 5 }, items)).toEqual({
      plain: 2,
    });
  });

  it('prices only the chosen sub-items when the linked target allows selecting sub-items', () => {
    const bundle = makePriceItem({
      id: 'bundle',
      groupId: 'g-map',
      name: '四号谷地',
      autoPrice: 'sum-children',
      price: 0,
      allowLinkedChildSelection: true,
      allowLinkedQuantity: true,
    });
    const b1 = makePriceItem({ id: 'b1', groupId: 'g-map', parentId: 'bundle', name: '枢纽区', price: 4000, sort: 1 });
    const b2 = makePriceItem({ id: 'b2', groupId: 'g-map', parentId: 'bundle', name: '供能高地', price: 2000, sort: 2 });
    const b3 = makePriceItem({ id: 'b3', groupId: 'g-map', parentId: 'bundle', name: '停用子区', price: 3000, enabled: false, sort: 3 });
    const lockedBundle = makePriceItem({
      id: 'lockedBundle',
      groupId: 'g-map',
      name: '武陵',
      autoPrice: 'sum-children',
      price: 5000,
    });
    const l1 = makePriceItem({ id: 'l1', groupId: 'g-map', parentId: 'lockedBundle', name: '武陵城', price: 5000, sort: 1 });
    const l2 = makePriceItem({ id: 'l2', groupId: 'g-map', parentId: 'lockedBundle', name: '清波寨', price: 2000, sort: 2 });
    const parent = makePriceItem({ id: 'parent', groupId: 'g-pack', name: '开荒套餐', autoPrice: 'sum-children', price: 0 });
    const child = makePriceItem({
      id: 'child',
      groupId: 'g-pack',
      parentId: 'parent',
      name: '部分子项',
      price: 0,
      linkedItemIds: ['bundle'],
      linkedItemChildIds: { bundle: ['b1'] },
    });
    const lockedChild = makePriceItem({
      id: 'lockedChild',
      groupId: 'g-pack',
      parentId: 'parent',
      name: '关闭选择',
      price: 0,
      linkedItemIds: ['lockedBundle'],
      linkedItemChildIds: { lockedBundle: ['l1'] },
    });
    const items = [bundle, b1, b2, b3, lockedBundle, l1, l2, parent, child, lockedChild];

    expect(getLinkedChildSelectionIds(child, bundle)).toEqual(['b1']);
    // 显式勾选过子项时，即使被关联项目未开启“关联时允许选择子项目”，也按已保存的选择计算
    expect(getLinkedChildSelectionIds(lockedChild, lockedBundle)).toEqual(['l1']);
    expect(childPriceCents(child, items)).toBe(4000);
    expect(getEffectivePrice(child, items)).toBe(4000);
    expect(childPriceCents(lockedChild, items)).toBe(5000); // 仅包含已勾选的 l1（5000），而不是全部子项 7000
    expect(childPriceCents({ ...lockedChild, linkedItemChildIds: {} }, items)).toBe(7000); // 未显式选择时包含全部启用子项
    expect(linkedTargetNames(child, items)).toBe('四号谷地（已选 1/2 子项）');
    expect(linkedTargetNames(lockedChild, items)).toBe('武陵（已选 1/2 子项）');
    expect(priceLabelWithItems(child, items)).toBe('¥40.00');
    expect(getEffectivePrice(parent, items)).toBe(9000);
    const idx = buildPriceIndex(items);
    expect(idx.labels.get('child')).toBe('¥40.00');

    // all enabled sub-items selected
    const allSelected = { ...child, linkedItemChildIds: { bundle: ['b1', 'b2', 'b3'] } };
    expect(childPriceCents(allSelected, items)).toBe(6000);
    expect(linkedTargetNames(allSelected, items)).toBe('四号谷地（已选 2/2 子项）');

    // empty selection and disabled selected children contribute 0
    expect(childPriceCents({ ...child, linkedItemChildIds: { bundle: [] } }, items)).toBe(0);
    expect(childPriceCents({ ...child, linkedItemChildIds: { bundle: ['b3'] } }, items)).toBe(0);

    // quantity multiplies the selected sub-item subtotal
    const qtyChild = { ...child, linkedItemQuantities: { bundle: 2 } };
    expect(childPriceCents(qtyChild, items)).toBe(8000);
    expect(linkedTargetNames(qtyChild, items)).toBe('四号谷地 ×2（已选 1/2 子项）');

    // content groups expose only the chosen children when the switch is on
    const groups = [
      { id: 'g-map', gameId: 'game-1', name: '地图收集', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g-pack', gameId: 'game-1', name: '开荒套餐', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const content = getLinkedContentGroups(child, items, groups);
    expect(content[0].items.map((i) => i.id)).toEqual(['b1']);
    const lockedContent = getLinkedContentGroups(lockedChild, items, groups);
    expect(lockedContent[0].items.map((i) => i.id)).toEqual(['l1']);

    // normalization defaults to all enabled children, filters invalid ids and respects the target switch
    expect(normalizeLinkedItemChildIds(['bundle'], undefined, items)).toEqual({
      bundle: ['b1', 'b2'],
    });
    expect(normalizeLinkedItemChildIds(['bundle'], { bundle: ['b1', 'b3', 'nope'] }, items)).toEqual({
      bundle: ['b1'],
    });
    expect(normalizeLinkedItemChildIds(['bundle'], { bundle: [] }, items)).toEqual({ bundle: [] });
    expect(normalizeLinkedItemChildIds(['lockedBundle'], undefined, items)).toEqual({});
    expect(normalizeLinkedItemChildIds(['lockedBundle'], { lockedBundle: ['l1'] }, items)).toEqual({
      lockedBundle: ['l1'],
    });
  });

  it('keeps per-link price / unit overrides local to the link without changing the linked project itself', () => {
    reset();
    const store = () => useAppStore.getState();
    const scene = setupScene();
    // 给地图收集 · 四号谷地（枢纽区 60 + 供能高地 20 = 80 / 图）增加一个子项
    const extra = store().addItem(
      baseItemInput(scene.gameId, scene.mapGroupId, { name: '供能高地', priceType: 'fixed', price: 2000, unit: '图', parentId: scene.sgId }),
    );
    if (!extra.ok) throw new Error(extra.error);
    const target = store().items.find((i) => i.id === scene.putuoId)!;
    expect(target).toMatchObject({ price: 10000, unit: '月' });

    // 新项目关联普托与四号谷地：普托自定义价格 88 / 套；四号谷地只自定义单位「份」（价格仍按子项合计）
    const src = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '关联自定义套餐',
        linkedItemIds: [scene.putuoId, scene.sgId],
        linkedItemOverrides: {
          [scene.putuoId]: { priceType: 'fixed', price: 8800, unit: '套' },
          [scene.sgId]: { unit: '份' },
        },
      }),
    );
    if (!src.ok) throw new Error(src.error);
    const source = store().items.find((i) => i.id === src.id)!;
    expect(getLinkedOverride(source, scene.putuoId)).toEqual({ priceType: 'fixed', price: 8800, unit: '套' });
    // 关联内价格：普托 88（覆盖 100）+ 四号谷地 80（子项合计）= 168
    expect(getLinkedTargetCents(source, target, store().items)).toBe(8800);
    expect(getEffectivePrice(source, store().items)).toBe(16800);
    expect(priceLabelWithItems(source, store().items)).toBe('¥168.00');

    // 被关联项目在所属分组的设置未被修改
    const targetAfter = store().items.find((i) => i.id === scene.putuoId)!;
    expect(targetAfter.price).toBe(10000);
    expect(targetAfter.unit).toBe('月');
    expect(targetAfter.linkedItemOverrides ?? {}).toEqual({});
    const bundleAfter = store().items.find((i) => i.id === scene.sgId)!;
    expect(bundleAfter.unit).toBe('图');
    expect(bundleAfter.price).toBe(8000);

    // 内容组：有自定义价格的关联按单个项目处理（使用覆盖后的价格与单位）；仅覆盖单位的仍展开子项
    const groups = [
      { id: scene.packGroupId, gameId: scene.gameId, name: '开荒套餐', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: scene.mapGroupId, gameId: scene.gameId, name: '地图收集', sort: 3, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const content = getLinkedContentGroups(source, store().items, groups);
    expect(content).toHaveLength(2);
    expect(content[0].isBundle).toBe(false);
    expect(content[0].items[0]).toMatchObject({ id: scene.putuoId, priceType: 'fixed', price: 8800, unit: '套' });
    expect(content[1].isBundle).toBe(true);
    expect(content[1].items.map((i) => i.id)).toEqual([scene.sgChildId, extra.id]);
    // 关联内显式删除单位：合成叶子的单位为空，不跟随被关联项目单位
    const noUnitSource = { ...source, linkedItemOverrides: { [scene.putuoId]: { unit: '' } } };
    const noUnitContent = getLinkedContentGroups(noUnitSource, store().items, groups);
    expect(noUnitContent[0].isBundle).toBe(false);
    expect(noUnitContent[0].items[0].unit).toBe('');

    // 修改被关联项目原价不会影响自定义价格的关联；取消自定义价格后恢复跟随
    expect(store().updateItem(scene.putuoId, { price: 12000 }).ok).toBe(true);
    const source2 = store().items.find((i) => i.id === src.id)!;
    expect(getEffectivePrice(source2, store().items)).toBe(16800);
    expect(store().updateItem(src.id, { linkedItemOverrides: { [scene.putuoId]: { unit: '套' } } }).ok).toBe(true);
    const source3 = store().items.find((i) => i.id === src.id)!;
    expect(getEffectivePrice(source3, store().items)).toBe(20000);

    // 规范化：仅保留已关联项目、去除空设置、单位去空白并截断
    expect(
      normalizeLinkedItemOverrides(
        [scene.putuoId],
        {
          [scene.putuoId]: { unit: '  套  ' },
          [scene.sgId]: { unit: '份' },
          nope: { unit: 'x' },
        } as never,
      ),
    ).toEqual({ [scene.putuoId]: { unit: '套' } });
    // 显式留空表示这次关联不显示单位（与未设置 = 跟随被关联项目区分）
    expect(normalizeLinkedItemOverrides([scene.putuoId], { [scene.putuoId]: { unit: '   ' } })).toEqual({
      [scene.putuoId]: { unit: '' },
    });
    expect(normalizeLinkedItemOverrides([scene.putuoId], { [scene.putuoId]: {} })).toEqual({});
    expect(
      normalizeLinkedItemOverrides([scene.sgId], { [scene.sgId]: { priceType: 'range', minPrice: 5000, maxPrice: 1000 } }),
    ).toEqual({ [scene.sgId]: { priceType: 'range', minPrice: 5000, maxPrice: 5000 } });
  });
  it('expands nested linked projects up to 3 levels with free leaf selection and enforces the depth limit', () => {
    reset();
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const c = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '项目C',
        linkedItemIds: [scene.putuoId],
        allowLinkedChildSelection: true,
      }),
    );
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const b = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '项目B',
        linkedItemIds: [c.id],
        allowLinkedChildSelection: true,
      }),
    );
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    const a = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '项目A',
        linkedItemIds: [b.id],
        linkedItemChildIds: { [b.id]: [scene.putuoId] },
      }),
    );
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(store().items.find((i) => i.id === c.id)?.price).toBe(10000);
    expect(store().items.find((i) => i.id === b.id)?.price).toBe(10000);
    expect(store().items.find((i) => i.id === a.id)?.price).toBe(10000);
    expect(getLinkedContentLeafIds(store().items.find((i) => i.id === b.id)!, store().items)).toEqual([
      scene.putuoId,
    ]);

    const aItem = store().items.find((i) => i.id === a.id)!;
    const groups = getLinkedContentGroups(aItem, store().items, store().groups);
    expect(groups).toHaveLength(1);
    expect(groups[0].target.id).toBe(b.id);
    expect(groups[0].linkedGroups?.[0].target.id).toBe(c.id);
    expect(groups[0].linkedGroups?.[0].linkedGroups?.[0].target.id).toBe(scene.putuoId);
    expect(flattenLinkedGroupLeaves(groups).map((i) => i.id)).toEqual([scene.putuoId]);

    // deselecting the nested leaf reduces the top-level linked project price to 0
    expect(store().updateItem(a.id, { linkedItemChildIds: { [b.id]: [] } }).ok).toBe(true);
    expect(store().items.find((i) => i.id === a.id)?.price).toBe(0);
    expect(store().updateItem(a.id, { linkedItemChildIds: { [b.id]: [scene.putuoId] } }).ok).toBe(true);
    expect(store().items.find((i) => i.id === a.id)?.price).toBe(10000);

    // A -> B -> C -> 普托 is 3 link edges; adding a 4th level is rejected
    expect(getMaxLinkDepth(store().items)).toBe(MAX_LINK_NEST_DEPTH);
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, {
          name: '第四层',
          linkedItemIds: [a.id],
        }),
      ),
    ).toMatchObject({ ok: false, error: '关联嵌套最多支持 3 层' });

    // backup validation accepts a nested leaf selection and rejects an unrelated item
    const aWithNestedSelection = store().items.find((i) => i.id === a.id)!;
    expect(aWithNestedSelection.linkedItemChildIds?.[b.id]).toEqual([scene.putuoId]);
    const bad = {
      ...aItem,
      linkedItemChildIds: { [b.id]: [scene.sgChildId] },
    };
    expect(normalizeLinkedItemChildIds([b.id], bad.linkedItemChildIds, [...store().items])).toEqual({
      [b.id]: [],
    });
  });
});

describe('store multi-linked sub-item actions', () => {
  beforeEach(reset);

  it('links a sub-item to multiple projects, sums prices and reacts to target edits', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();

    // add one linked sub-item referencing 托管 · 普托 (¥100) + 地图收集 · 四号谷地 (¥60)
    const linked1 = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '开荒套餐内容',
        parentId: scene.packId,
        linkedItemIds: [scene.putuoId, scene.sgId],
        price: null,
      }),
    );
    expect(linked1.ok).toBe(true);
    if (!linked1.ok) return;
    let child = store().items.find((i) => i.id === linked1.id)!;
    expect(child).toMatchObject({ linkedItemIds: [scene.putuoId, scene.sgId], parentId: scene.packId, priceType: 'fixed', price: 16000 });
    expect(store().items.find((i) => i.id === scene.packId)).toMatchObject({ autoPrice: 'sum-children', price: 16000 });

    // add another linked sub-item referencing 托管 · 精托 (¥180)
    const linked2 = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '额外精托',
        parentId: scene.packId,
        linkedItemIds: [scene.jingtuoId],
        unit: '月',
      }),
    );
    expect(linked2.ok).toBe(true);
    if (!linked2.ok) return;
    expect(store().items.find((i) => i.id === linked2.id)).toMatchObject({ linkedItemIds: [scene.jingtuoId], price: 18000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(34000);

    // target plain project price change automatically syncs the multi-linked child and parent bundle
    expect(store().updateItem(scene.putuoId, { price: 12000 }).ok).toBe(true);
    child = store().items.find((i) => i.id === linked1.id)!;
    expect(child.price).toBe(18000);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(36000);

    // target bundle child price change also flows through
    expect(store().updateItem(scene.sgChildId, { price: 8000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)?.price).toBe(20000);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(38000);

    // disabling the linked child removes it from the parent sum; re-enabling restores it
    store().toggleItem(linked1.id, false);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(18000);
    store().toggleItem(linked1.id, true);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(38000);

    // switching multi-link selection updates the price
    expect(store().updateItem(linked1.id, { linkedItemIds: [scene.jingtuoId] }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemIds: [scene.jingtuoId], price: 18000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(36000);

    // duplicate ids are normalized so the target is not counted twice
    expect(store().updateItem(linked1.id, { linkedItemIds: [scene.jingtuoId, scene.jingtuoId] }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemIds: [scene.jingtuoId], price: 18000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(36000);

    // legacy single linkedItemId patch still works
    expect(store().updateItem(linked1.id, { linkedItemId: scene.putuoId }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemIds: [scene.putuoId], price: 12000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(30000);

    // unlinking keeps the last synced price as a normal fixed child and can be edited manually
    expect(store().updateItem(linked1.id, { linkedItemIds: [], price: 5000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked1.id)).toMatchObject({ linkedItemIds: [], priceType: 'fixed', price: 5000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(23000);
  });

  it('validates every linked target and rejects circular dependencies', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();

    // group-level (top-level) projects can also link other projects (association is configured on top-level items)
    const topLinked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: '顶层关联', linkedItemIds: [scene.putuoId] }),
    );
    expect(topLinked.ok).toBe(true);
    if (topLinked.ok) {
      expect(store().items.find((i) => i.id === topLinked.id)).toMatchObject({
        parentId: null,
        linkedItemIds: [scene.putuoId],
        price: 10000,
      });
    }
    // cannot link to the parent itself
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联自己', parentId: scene.packId, linkedItemIds: [scene.packId] }),
      ),
    ).toMatchObject({ ok: false, error: '子项不能关联当前组合项自身' });
    // cannot link to a sub-item (only top-level projects)
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联子项', parentId: scene.packId, linkedItemIds: [scene.sgChildId] }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联顶层的代肝项目（不能关联子项）' });
    // invalid target in a multi-link list rejects the whole save
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '含无效关联', parentId: scene.packId, linkedItemIds: [scene.putuoId, 'missing'] }),
      ),
    ).toMatchObject({ ok: false, error: '关联的代肝项目不存在' });
    // cannot link to a range project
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
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联范围', parentId: scene.packId, linkedItemIds: [range.id] }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联固定价、免费或组合项项目' });
    // cannot link to another game's item
    const otherGame = store().addGame({ name: '另一个游戏' });
    if (!otherGame.ok) throw new Error('add other game failed');
    const otherGroup = store().addGroup({ gameId: otherGame.id, name: '托管' });
    if (!otherGroup.ok) throw new Error('add other group failed');
    const otherItem = store().addItem(baseItemInput(otherGame.id, otherGroup.id, { name: '别游项目', price: 5000 }));
    if (!otherItem.ok) throw new Error('add other item failed');
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: '关联别游', parentId: scene.packId, linkedItemIds: [otherItem.id] }),
      ),
    ).toMatchObject({ ok: false, error: '只能关联同一游戏分类下的代肝项目' });

    // circular dependency: bundle B has a child linked to A, then A's child tries to also link to B
    const packB = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: '开荒套餐B', price: null, autoPrice: 'sum-children' }),
    );
    if (!packB.ok) throw new Error('add pack B failed');
    const bChild = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: 'B关联A', parentId: packB.id, linkedItemIds: [scene.packId] }),
    );
    if (!bChild.ok) throw new Error('add B child failed');
    expect(
      store().addItem(
        baseItemInput(scene.gameId, scene.packGroupId, { name: 'A关联B', parentId: scene.packId, linkedItemIds: [scene.putuoId, packB.id] }),
      ),
    ).toMatchObject({ ok: false, error: '关联会形成循环，请选择其他代肝项目' });
  });

  it('removes only deleted targets from multi-links and keeps historical order snapshots', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '开荒套餐内容',
        parentId: scene.packId,
        linkedItemIds: [scene.putuoId, scene.sgId],
      }),
    );
    if (!linked.ok) throw new Error('add linked failed');
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(16000);

    // order snapshot uses the summed linked target price and stays frozen after target deletion
    const game = store().games.find((g) => g.id === scene.gameId)!;
    const packGroup = store().groups.find((g) => g.id === scene.packGroupId)!;
    const child = store().items.find((i) => i.id === linked.id)!;
    const parent = store().items.find((i) => i.id === scene.packId)!;
    const childSnap = createOrderItemSnapshot(game, packGroup, child, store().items);
    expect(childSnap).toMatchObject({ referenceType: 'fixed', referencePrice: 16000, actualUnitPrice: 16000, subtotal: 16000 });
    const parentSnap = createOrderItemSnapshot(game, packGroup, parent, store().items);
    expect(parentSnap).toMatchObject({ referenceType: 'fixed', referencePrice: 16000, actualUnitPrice: 16000, subtotal: 16000 });

    // deleting one target only removes it from the link list; the remaining target stays linked
    store().deleteItem(scene.putuoId);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({ linkedItemIds: [scene.sgId], price: 6000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(6000);

    // deleting the remaining target's group clears the link list but keeps the last synced price
    store().deleteGroup(scene.mapGroupId);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({ linkedItemIds: [], price: 6000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(6000);
  });

  it('exports and imports multi-linked items through backups and validates the references', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '开荒套餐内容',
        parentId: scene.packId,
        linkedItemIds: [scene.putuoId, scene.sgId],
      }),
    );
    if (!linked.ok) throw new Error('add linked failed');
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.items.find((i) => i.id === linked.id)?.linkedItemIds).toEqual([scene.putuoId, scene.sgId]);

    type BackupShape = { data: { items: Array<{ id: string; linkedItemIds?: string[]; linkedItemId?: string | null }> } };
    const broken = JSON.parse(backup.text) as BackupShape;
    broken.data.items.find((i) => i.id === linked.id)!.linkedItemIds = [scene.putuoId, 'not-exist'];
    const bad = parseBackupText(JSON.stringify(broken));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('关联了不存在的代肝项目');

    const childTarget = JSON.parse(backup.text) as BackupShape;
    childTarget.data.items.find((i) => i.id === linked.id)!.linkedItemIds = [scene.sgChildId];
    const bad2 = parseBackupText(JSON.stringify(childTarget));
    expect(bad2.ok).toBe(false);
    if (!bad2.ok) expect(bad2.error).toContain('必须为顶层项目');

    const duplicated = JSON.parse(backup.text) as BackupShape;
    duplicated.data.items.find((i) => i.id === linked.id)!.linkedItemIds = [scene.putuoId, scene.putuoId];
    const bad3 = parseBackupText(JSON.stringify(duplicated));
    expect(bad3.ok).toBe(false);
    if (!bad3.ok) expect(bad3.error).toContain('重复关联了同一个代肝项目');

    // legacy single-linked backups remain importable
    const legacy = JSON.parse(backup.text) as BackupShape;
    const legacyItem = legacy.data.items.find((i) => i.id === linked.id)!;
    delete legacyItem.linkedItemIds;
    legacyItem.linkedItemId = scene.putuoId;
    const okLegacy = parseBackupText(JSON.stringify(legacy));
    expect(okLegacy.ok).toBe(true);
  });

  it('stores per-target linked quantities, respects the target allowLinkedQuantity switch and syncs prices', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    expect(store().items.find((i) => i.id === scene.putuoId)?.allowLinkedQuantity).toBeFalsy();

    // enable quantity on 普托 and 四号谷地, leave 精托 without the switch
    expect(store().updateItem(scene.putuoId, { allowLinkedQuantity: true }).ok).toBe(true);
    expect(store().updateItem(scene.sgId, { allowLinkedQuantity: true }).ok).toBe(true);
    expect(store().updateItem(scene.jingtuoId, { price: 18000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === scene.putuoId)?.allowLinkedQuantity).toBe(true);
    expect(store().items.find((i) => i.id === scene.jingtuoId)?.allowLinkedQuantity).toBeFalsy();

    // create a linked sub-item with quantities: 普托×2 (¥100×2) + 四号谷地×3 (¥60×3)
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '开荒套餐内容',
        parentId: scene.packId,
        linkedItemIds: [scene.putuoId, scene.sgId],
        linkedItemQuantities: { [scene.putuoId]: 2, [scene.sgId]: 3 },
      }),
    );
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({
      linkedItemQuantities: { [scene.putuoId]: 2, [scene.sgId]: 3 },
      price: 10000 * 2 + 6000 * 3,
    });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(10000 * 2 + 6000 * 3);

    // a target without the switch ignores the requested quantity (stays 1)
    const lockedChild = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '锁定数量项目',
        parentId: scene.packId,
        linkedItemIds: [scene.jingtuoId],
        linkedItemQuantities: { [scene.jingtuoId]: 4 },
      }),
    );
    expect(lockedChild.ok).toBe(true);
    if (!lockedChild.ok) return;
    expect(store().items.find((i) => i.id === lockedChild.id)).toMatchObject({ linkedItemQuantities: {}, price: 18000 });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(10000 * 2 + 6000 * 3 + 18000);

    // changing quantities recalculates child and parent prices automatically
    expect(
      store().updateItem(linked.id, { linkedItemQuantities: { [scene.putuoId]: 4, [scene.sgId]: 2 } }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(10000 * 4 + 6000 * 2);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(10000 * 4 + 6000 * 2 + 18000);

    // target price changes scale by the configured quantity
    expect(store().updateItem(scene.putuoId, { price: 12000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(12000 * 4 + 6000 * 2);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(12000 * 4 + 6000 * 2 + 18000);

    // turning the switch off forces quantity back to 1 and clears stored quantities referencing it
    expect(store().updateItem(scene.putuoId, { allowLinkedQuantity: false }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({
      linkedItemQuantities: { [scene.sgId]: 2 },
      price: 12000 + 6000 * 2,
    });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(12000 + 6000 * 2 + 18000);

    // turning it back on starts from quantity 1 again (not a stale value)
    expect(store().updateItem(scene.putuoId, { allowLinkedQuantity: true }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(12000 + 6000 * 2);
    expect(store().updateItem(linked.id, { linkedItemQuantities: { [scene.putuoId]: 2 } }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(12000 * 2 + 6000);

    // quantities are clamped to 1–999 and survive backup export / import
    expect(store().updateItem(linked.id, { linkedItemQuantities: { [scene.putuoId]: 5000 } }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.linkedItemQuantities).toEqual({ [scene.putuoId]: 999 });
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.items.find((i) => i.id === linked.id)?.linkedItemQuantities).toEqual({ [scene.putuoId]: 999 });
    expect(parsed.data.items.find((i) => i.id === scene.putuoId)?.allowLinkedQuantity).toBe(true);

    // invalid quantity references are rejected on import
    const broken = JSON.parse(backup.text) as {
      data: { items: Array<{ id: string; linkedItemIds?: string[]; linkedItemQuantities?: Record<string, number> }> };
    };
    broken.data.items.find((i) => i.id === linked.id)!.linkedItemQuantities = { [scene.jingtuoId]: 2 };
    const bad = parseBackupText(JSON.stringify(broken));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('为未关联的项目设置了数量');
  });

  it('stores selected sub-items per linked target, respects allowLinkedChildSelection and syncs prices', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    // add a second child to 四号谷地 so the bundle price is ¥80 (6000 + 2000)
    const secondChild = store().addItem(
      baseItemInput(scene.gameId, scene.mapGroupId, { name: '供能高地', price: 2000, parentId: scene.sgId }),
    );
    if (!secondChild.ok) throw new Error('add second child failed');
    expect(store().items.find((i) => i.id === scene.sgId)?.price).toBe(8000);
    // enable both sub-item selection and quantity on 四号谷地
    expect(
      store().updateItem(scene.sgId, { allowLinkedChildSelection: true, allowLinkedQuantity: true }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === scene.sgId)).toMatchObject({
      allowLinkedChildSelection: true,
      allowLinkedQuantity: true,
    });

    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '部分子项套餐',
        parentId: scene.packId,
        linkedItemIds: [scene.sgId],
        linkedItemQuantities: { [scene.sgId]: 2 },
        linkedItemChildIds: { [scene.sgId]: [scene.sgChildId] },
      }),
    );
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({
      linkedItemChildIds: { [scene.sgId]: [scene.sgChildId] },
      linkedItemQuantities: { [scene.sgId]: 2 },
      price: 6000 * 2,
    });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(12000);

    // selecting both children uses the full bundle subtotal × quantity
    expect(
      store().updateItem(linked.id, {
        linkedItemChildIds: { [scene.sgId]: [scene.sgChildId, secondChild.id] },
      }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(8000 * 2);
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(16000);

    // child price edits only affect the selected child's contribution
    expect(
      store().updateItem(linked.id, { linkedItemChildIds: { [scene.sgId]: [scene.sgChildId] } }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(12000);
    expect(store().updateItem(secondChild.id, { price: 5000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(12000); // unselected child change ignored
    expect(store().updateItem(scene.sgChildId, { price: 7000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(14000);

    // turning the target switch off clears stored selections and falls back to the full target × quantity
    expect(store().updateItem(scene.sgId, { allowLinkedChildSelection: false }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({
      linkedItemChildIds: {},
      linkedItemQuantities: { [scene.sgId]: 2 },
      price: (7000 + 5000) * 2,
    });
    expect(store().items.find((i) => i.id === scene.packId)?.price).toBe(24000);

    // turning it back on starts from the full target until selections are configured again
    expect(store().updateItem(scene.sgId, { allowLinkedChildSelection: true }).ok).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(24000);
    expect(
      store().updateItem(linked.id, { linkedItemChildIds: { [scene.sgId]: [scene.sgChildId] } }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)?.price).toBe(14000);

    // invalid selected child ids are filtered out during normalization
    expect(
      store().updateItem(linked.id, { linkedItemChildIds: { [scene.sgId]: [scene.putuoId] } }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({ linkedItemChildIds: { [scene.sgId]: [] }, price: 0 });

    // backup export / import preserves selections and validates child references
    expect(
      store().updateItem(linked.id, { linkedItemChildIds: { [scene.sgId]: [scene.sgChildId] } }).ok,
    ).toBe(true);
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.items.find((i) => i.id === linked.id)?.linkedItemChildIds).toEqual({
      [scene.sgId]: [scene.sgChildId],
    });
    expect(parsed.data.items.find((i) => i.id === scene.sgId)?.allowLinkedChildSelection).toBe(true);

    const broken = JSON.parse(backup.text) as {
      data: { items: Array<{ id: string; linkedItemChildIds?: Record<string, string[]> }> };
    };
    broken.data.items.find((i) => i.id === linked.id)!.linkedItemChildIds = { [scene.sgId]: [scene.putuoId] };
    const bad = parseBackupText(JSON.stringify(broken));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('选择的子项目不属于关联项目');
  });

  it('supports linking on group-level top projects and combines linked targets with their own sub-items', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const top = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '四号谷地拓荒',
        linkedItemIds: [scene.putuoId],
      }),
    );
    expect(top.ok).toBe(true);
    if (!top.ok) return;
    expect(store().items.find((i) => i.id === top.id)).toMatchObject({
      parentId: null,
      linkedItemIds: [scene.putuoId],
      price: 10000,
    });
    const child = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, { name: '矿点', price: 2000, parentId: top.id }),
    );
    expect(child.ok).toBe(true);
    expect(store().items.find((i) => i.id === top.id)).toMatchObject({
      autoPrice: 'sum-children',
      price: 12000,
    });
    const all = store().items;
    expect(getEffectivePrice(all.find((i) => i.id === top.id)!, all)).toBe(12000);
    // target price changes sync the combined price
    expect(store().updateItem(scene.putuoId, { price: 12000 }).ok).toBe(true);
    expect(store().items.find((i) => i.id === top.id)?.price).toBe(14000);
  });

  it('allows a linked target to link other projects except the project that already links it', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const top = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '四号谷地拓荒',
        linkedItemIds: [scene.putuoId],
      }),
    );
    expect(top.ok).toBe(true);
    if (!top.ok) return;
    // 普托 is referenced by top, so it cannot link top itself
    expect(store().updateItem(scene.putuoId, { linkedItemIds: [top.id] })).toMatchObject({
      ok: false,
      error: '被关联的项目不能关联已经关联了这个项目的项目',
    });
    // but it can link other projects
    expect(store().updateItem(scene.putuoId, { linkedItemIds: [scene.sgId] }).ok).toBe(true);
    expect(store().items.find((i) => i.id === scene.putuoId)?.price).toBe(6000);
    expect(store().items.find((i) => i.id === top.id)?.price).toBe(6000);
    // when editing 普托, its referrer top is excluded from target options
    const putuoOptions = getLinkTargetOptions(store().items, store().groups, scene.gameId, '', scene.putuoId).map(
      (o) => o.item.id,
    );
    expect(putuoOptions).not.toContain(top.id);
    expect(putuoOptions).toContain(scene.sgId);

    // a project that already links others can still be used as a link target (price resolves through it)
    const linkedToLinked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '二级关联',
        linkedItemIds: [top.id],
      }),
    );
    expect(linkedToLinked.ok).toBe(true);
    if (linkedToLinked.ok) {
      expect(store().items.find((i) => i.id === linkedToLinked.id)?.price).toBe(6000);
    }
    const options = getLinkTargetOptions(store().items, store().groups, scene.gameId, '', null).map((o) => o.item.id);
    expect(options).toContain(scene.putuoId);
    expect(options).toContain(top.id);

    // same-group projects are eligible link targets
    const sameGroup = store().addItem(
      baseItemInput(scene.gameId, scene.hostGroupId, {
        name: '同组项目',
        linkedItemIds: [scene.jingtuoId],
      }),
    );
    expect(sameGroup.ok).toBe(true);
    if (sameGroup.ok) {
      expect(store().items.find((i) => i.id === sameGroup.id)?.price).toBe(18000);
    }
    const sameGroupOptions = getLinkTargetOptions(
      store().items,
      store().groups,
      scene.gameId,
      '',
      null,
    ).filter((o) => o.item.groupId === scene.hostGroupId);
    expect(sameGroupOptions.map((o) => o.item.id)).toContain(scene.jingtuoId);
    expect(sameGroupOptions.map((o) => o.item.id)).toContain(sameGroup.ok ? sameGroup.id : '');
  });

  it('allows linking free projects (免费项目) as targets with zero price contribution', () => {
    const store = () => useAppStore.getState();
    const scene = setupScene();
    const free = store().addItem(
      baseItemInput(scene.gameId, scene.hostGroupId, {
        name: '基建毕业蓝图',
        priceType: 'free',
        price: null,
      }),
    );
    expect(free.ok).toBe(true);
    if (!free.ok) return;
    const linked = store().addItem(
      baseItemInput(scene.gameId, scene.packGroupId, {
        name: '免费关联套餐',
        linkedItemIds: [scene.putuoId, free.id],
      }),
    );
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(store().items.find((i) => i.id === linked.id)).toMatchObject({
      linkedItemIds: [scene.putuoId, free.id],
      price: 10000,
    });
    // linked free target contributes 0 and remains selectable in the picker content groups
    const linkedItem = store().items.find((i) => i.id === linked.id)!;
    const content = getLinkedContentGroups(linkedItem, store().items, store().groups);
    expect(content.map((g) => g.target.id)).toEqual([scene.putuoId, free.id]);
    expect(content.find((g) => g.target.id === free.id)?.items.map((i) => i.id)).toEqual([free.id]);
  });
});
