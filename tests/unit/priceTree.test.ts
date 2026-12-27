import { describe, expect, it } from 'vitest';
import {
  buildPriceIndex,
  extractNameSortNumber,
  isNameTaken,
  nextSort,
  priceLabel,
  reorderList,
  showsInlineHint,
  sortBySort,
  sortPriceItems,
} from '@/domain/priceTree';
import {
  childPriceCents,
  getChildItems,
  getEffectivePrice,
  getTopLevelItems,
  priceLabelWithItems,
  syncDerivedPrices,
} from '@/domain/priceTree';
import { makePriceItem } from '../factories';

const list = [
  { id: 'a', name: 'A', sort: 2 },
  { id: 'b', name: 'B', sort: 1 },
  { id: 'c', name: 'C', sort: 3 },
];

describe('priceTree', () => {
  it('shows edited hints inline only for map / task groups', () => {
    expect(showsInlineHint('地图收集')).toBe(true);
    expect(showsInlineHint('任务')).toBe(true);
    expect(showsInlineHint('主线任务')).toBe(true);
    expect(showsInlineHint('托管')).toBe(false);
    expect(showsInlineHint('常驻活动')).toBe(false);
    expect(showsInlineHint('基建')).toBe(false);
    expect(showsInlineHint('')).toBe(false);
  });

  it('sorts by sort ascending', () => {
    expect(sortBySort(list).map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  it('moves items up/down and resequences sort', () => {
    const up = reorderList(list, 'a', -1);
    expect(sortBySort(up).map((x) => [x.id, x.sort])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
    const down = reorderList(list, 'b', 1);
    expect(sortBySort(down).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('does nothing at boundary and returns continuous sorts', () => {
    const up = reorderList(list, 'b', -1);
    expect(sortBySort(up).map((x) => [x.id, x.sort])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 3],
    ]);
    const missing = reorderList(list, 'zzz', 1);
    expect(missing.every((x, i) => x.sort === i + 1)).toBe(true);
  });

  it('computes next sort and name uniqueness', () => {
    expect(nextSort([])).toBe(1);
    expect(nextSort(list)).toBe(4);
    expect(isNameTaken(list, 'a')).toBe(true);
    expect(isNameTaken(list, ' a ')).toBe(true);
    expect(isNameTaken(list, 'a', 'a')).toBe(false);
    expect(isNameTaken(list, 'd')).toBe(false);
  });

  it('labels prices by type', () => {
    expect(priceLabel({ priceType: 'fixed', price: 1234, minPrice: null, maxPrice: null })).toBe('¥12.34');
    expect(priceLabel({ priceType: 'range', price: null, minPrice: 1000, maxPrice: 2500 })).toBe('¥10.00–¥25.00');
    expect(priceLabel({ priceType: 'free', price: null, minPrice: null, maxPrice: null })).toBe('免费');
  });

  it('computes bundle price as the sum of enabled fixed children', () => {
    const parent = makePriceItem({ id: 'p', name: '大区', autoPrice: 'sum-children', price: 0, unit: '图' });
    const c1 = makePriceItem({ id: 'c1', parentId: 'p', name: '子1', price: 4000, unit: '图', sort: 1 });
    const c2 = makePriceItem({ id: 'c2', parentId: 'p', name: '子2', price: 2000, unit: '图', enabled: false, sort: 2 });
    const c3 = makePriceItem({ id: 'c3', parentId: 'p', name: '免费子项', priceType: 'free', price: null, unit: '图', sort: 3 });
    const c4 = makePriceItem({ id: 'c4', parentId: 'p', name: '范围子项', priceType: 'range', price: null, minPrice: 100, maxPrice: 200, unit: '图', sort: 4 });
    const items = [parent, c1, c2, c3, c4];
    expect(getTopLevelItems(items).map((i) => i.id)).toEqual(['p']);
    expect(getChildItems(items, 'p').map((i) => i.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(childPriceCents(c1)).toBe(4000);
    expect(childPriceCents(c2)).toBe(2000);
    expect(childPriceCents(c3)).toBe(0);
    expect(childPriceCents(c4)).toBe(0);
    expect(getEffectivePrice(parent, items)).toBe(4000);
    expect(priceLabelWithItems(parent, items)).toBe('¥40.00');
    const synced = syncDerivedPrices(items);
    expect(synced.find((i) => i.id === 'p')?.price).toBe(4000);
    // enabling c2 increases the bundle price
    const enabled = syncDerivedPrices(items.map((i) => (i.id === 'c2' ? { ...i, enabled: true } : i)));
    expect(enabled.find((i) => i.id === 'p')?.price).toBe(6000);
  });

  it('syncDerivedPrices upgrades a normal parent once children exist and leaves plain items untouched', () => {
    const parent = makePriceItem({ id: 'p', name: '大类', price: 9999, autoPrice: null });
    const child = makePriceItem({ id: 'c', parentId: 'p', name: '子', price: 3000 });
    const plain = makePriceItem({ id: 'x', name: '普通', price: 1234 });
    const synced = syncDerivedPrices([parent, child, plain]);
    expect(synced.find((i) => i.id === 'p')).toMatchObject({ autoPrice: 'sum-children', priceType: 'fixed', price: 3000 });
    expect(synced.find((i) => i.id === 'x')).toMatchObject({ price: 1234, autoPrice: null });
    expect(getEffectivePrice(synced.find((i) => i.id === 'x')!, synced)).toBe(1234);
    expect(getEffectivePrice(synced.find((i) => i.id === 'c')!, synced)).toBe(3000);
  });

  it('buildPriceIndex precomputes groups / children / labels equivalent to per-item lookups', () => {
    const parent = makePriceItem({ id: 'p', groupId: 'g2', name: '大区', autoPrice: 'sum-children', price: 0, unit: '图', sort: 1 });
    const c1 = makePriceItem({ id: 'c1', groupId: 'g2', parentId: 'p', name: '子1', price: 4000, sort: 2 });
    const c2 = makePriceItem({ id: 'c2', groupId: 'g2', parentId: 'p', name: '子2', price: 2000, sort: 1, enabled: false });
    const c3 = makePriceItem({ id: 'c3', groupId: 'g2', parentId: 'p', name: '子3', priceType: 'free', price: null, sort: 3 });
    const a = makePriceItem({ id: 'a', groupId: 'g1', name: '普托', price: 6800, sort: 2 });
    const b = makePriceItem({ id: 'b', groupId: 'g1', name: '精托', price: 12800, sort: 1 });
    const emptyBundle = makePriceItem({ id: 'e', groupId: 'g3', name: '空组合', autoPrice: 'sum-children', price: 0, sort: 1 });
    const items = [parent, c1, c2, c3, a, b, emptyBundle];
    const idx = buildPriceIndex(items);
    expect(idx.byGroup.get('g1')!.map((i) => i.id)).toEqual(['b', 'a']);
    expect(idx.topByGroup.get('g1')!.map((i) => i.id)).toEqual(['b', 'a']);
    expect(idx.topByGroup.get('g2')!.map((i) => i.id)).toEqual(['p']);
    expect(idx.childrenByParent.get('p')!.map((i) => i.id)).toEqual(['c2', 'c1', 'c3']);
    expect(idx.childrenByParent.get('a')).toBeUndefined();
    for (const it of items) {
      expect(idx.labels.get(it.id), it.id).toBe(priceLabelWithItems(it, items));
    }
    expect(idx.labels.get('p')).toBe('¥40.00');
    expect(idx.labels.get('e')).toBe('¥0.00');
    expect(idx.labels.get('b')).toBe('¥128.00');
  });

  it('sorts linked target / sub-item lists by group, price, letters or numeric sequence without changing the input order', () => {
    const groups = [
      { id: 'g1', gameId: 'game-1', name: '分组一', sort: 1, enabled: true, note: '', createdAt: '', updatedAt: '' },
      { id: 'g2', gameId: 'game-1', name: '分组二', sort: 2, enabled: true, note: '', createdAt: '', updatedAt: '' },
    ];
    const items = [
      makePriceItem({ id: 'i1', groupId: 'g1', name: '10号任务', price: 500, sort: 1 }),
      makePriceItem({ id: 'i2', groupId: 'g1', name: '2号任务', price: 100, sort: 2 }),
      makePriceItem({ id: 'i3', groupId: 'g2', name: 'Alpha', price: 300, sort: 1 }),
      makePriceItem({ id: 'i4', groupId: 'g2', name: 'beta', price: 200, sort: 2 }),
      makePriceItem({ id: 'i5', groupId: 'g1', name: '项目', price: 50, sort: 3 }),
    ];
    const before = items.map((i) => i.id);

    expect(sortPriceItems(items, groups, 'original').map((i) => i.id)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
    expect(sortPriceItems(items, groups, 'group').map((i) => i.id)).toEqual(['i1', 'i2', 'i5', 'i3', 'i4']);
    expect(sortPriceItems(items, groups, 'price').map((i) => i.id)).toEqual(['i5', 'i2', 'i4', 'i3', 'i1']);
    expect(sortPriceItems(items, groups, 'numeric').map((i) => i.name)).toEqual([
      '2号任务',
      '10号任务',
      'Alpha',
      'beta',
      '项目',
    ]);
    expect(sortPriceItems(items, groups, 'alpha').map((i) => i.name)).toEqual(
      [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { sensitivity: 'base' })).map((i) => i.name),
    );

    // display sorting never mutates the source list or stored sort values
    expect(items.map((i) => i.id)).toEqual(before);
    expect(items.map((i) => i.sort)).toEqual([1, 2, 1, 2, 3]);

    // range / free / bundle prices use comparable values
    const range = makePriceItem({ id: 'r', groupId: 'g1', name: '范围', priceType: 'range', price: null, minPrice: 150, maxPrice: 900, sort: 4 });
    const free = makePriceItem({ id: 'f', groupId: 'g1', name: '免费', priceType: 'free', price: null, sort: 5 });
    const bundle = makePriceItem({ id: 'b', groupId: 'g1', name: '组合', autoPrice: 'sum-children', price: 0, sort: 6 });
    const bc = makePriceItem({ id: 'bc', groupId: 'g1', parentId: 'b', name: '子项', price: 180, sort: 1 });
    const mixed = [range, free, bundle, bc];
    expect(sortPriceItems(mixed, groups, 'price').map((i) => i.id)).toEqual(['f', 'r', 'b', 'bc']);

    expect(extractNameSortNumber('12号任务')).toBe(12);
    expect(extractNameSortNumber('四号谷地')).toBe(4);
    expect(extractNameSortNumber('第十关')).toBe(10);
    expect(extractNameSortNumber('项目ABC')).toBeNull();
  });
});
