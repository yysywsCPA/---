import type { PriceGroup, PriceItem } from '@/data/types';
import { formatCents } from './money';

type Sortable = { id: string; sort: number; name: string };

export function sortBySort<T extends Sortable>(list: T[]): T[] {
  return [...list].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id));
}

/** Move an item up (-1) or down (+1) within its sibling list; returns list with re-sequenced sort values. */
export function reorderList<T extends Sortable>(list: T[], id: string, dir: -1 | 1): T[] {
  const sorted = sortBySort(list);
  const index = sorted.findIndex((x) => x.id === id);
  if (index < 0) return sorted.map((x, i) => ({ ...x, sort: i + 1 }));
  const target = index + dir;
  if (target < 0 || target >= sorted.length) return sorted.map((x, i) => ({ ...x, sort: i + 1 }));
  const next = [...sorted];
  [next[index], next[target]] = [next[target], next[index]];
  return next.map((x, i) => ({ ...x, sort: i + 1 }));
}

export function nextSort(list: Array<{ sort: number }>): number {
  return list.reduce((max, x) => Math.max(max, x.sort), 0) + 1;
}

export function isNameTaken(list: Array<{ id: string; name: string }>, name: string, excludeId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  return list.some((x) => x.id !== excludeId && x.name.trim().toLowerCase() === normalized);
}

export function priceLabel(item: Pick<PriceItem, 'priceType' | 'price' | 'minPrice' | 'maxPrice'>): string {
  if (item.priceType === 'free') return '免费';
  if (item.priceType === 'range') {
    return `${formatCents(item.minPrice ?? 0)}–${formatCents(item.maxPrice ?? 0)}`;
  }
  return formatCents(item.price ?? 0);
}

export function getChildItems(items: PriceItem[], parentId: string): PriceItem[] {
  return sortBySort(items.filter((i) => i.parentId === parentId));
}

export function getTopLevelItems(items: PriceItem[]): PriceItem[] {
  return sortBySort(items.filter((i) => !i.parentId));
}

export function isSumBundle(item: Pick<PriceItem, 'autoPrice'>, items?: PriceItem[]): boolean {
  if (item.autoPrice === 'sum-children') return true;
  if (!items) return false;
  const target = item as PriceItem;
  return !!target.id && items.some((i) => i.parentId === target.id);
}

/** Money contributed by a single child item to its parent bundle (range children are not allowed). */
export function childPriceCents(child: PriceItem): number {
  if (child.priceType === 'free') return 0;
  if (child.priceType === 'fixed') return Math.max(0, child.price ?? 0);
  return 0;
}

/** Effective fixed price of an item, taking child sums into account. */
export function getEffectivePrice(item: PriceItem, allItems: PriceItem[] = []): number {
  const children = allItems.filter((c) => c.parentId === item.id);
  if (item.autoPrice === 'sum-children' || children.length > 0) {
    return children.filter((c) => c.enabled).reduce((sum, c) => sum + childPriceCents(c), 0);
  }
  if (item.priceType === 'fixed') return Math.max(0, item.price ?? 0);
  return 0;
}

/** Keep price of sum bundles equal to the sum of their enabled children; used on every item write. */
export function syncDerivedPrices(items: PriceItem[]): PriceItem[] {
  return items.map((item) => {
    const children = items.filter((c) => c.parentId === item.id);
    if (item.autoPrice !== 'sum-children' && children.length === 0) return item;
    const sum = children.filter((c) => c.enabled).reduce((s, c) => s + childPriceCents(c), 0);
    if (item.autoPrice === 'sum-children' && item.priceType === 'fixed' && item.price === sum && item.minPrice === null && item.maxPrice === null) {
      return item;
    }
    return { ...item, autoPrice: 'sum-children' as const, priceType: 'fixed' as const, price: sum, minPrice: null, maxPrice: null };
  });
}

export function priceLabelWithItems(item: PriceItem, allItems: PriceItem[] = []): string {
  if (item.autoPrice === 'sum-children' || allItems.some((c) => c.parentId === item.id)) {
    return formatCents(getEffectivePrice(item, allItems));
  }
  return priceLabel(item);
}

export interface PriceIndex {
  /** 每个分组下的全部项目（已排序） */
  byGroup: Map<string, PriceItem[]>;
  /** 每个分组下的顶层项目（已排序） */
  topByGroup: Map<string, PriceItem[]>;
  /** 每个组合项下的子项（已排序） */
  childrenByParent: Map<string, PriceItem[]>;
  /** 每个项目的展示价格（组合项为启用子项合计） */
  labels: Map<string, string>;
}

/**
 * 一次性建立价目表索引：分组项目、子项与展示价格。
 * 避免价目表页面在渲染时对每个项目反复全量 filter / some（数据量大时为 O(n²)）。
 */
export function buildPriceIndex(allItems: PriceItem[]): PriceIndex {
  const byGroup = new Map<string, PriceItem[]>();
  const childrenByParent = new Map<string, PriceItem[]>();
  for (const item of allItems) {
    const groupList = byGroup.get(item.groupId);
    if (groupList) groupList.push(item);
    else byGroup.set(item.groupId, [item]);
    if (item.parentId) {
      const childList = childrenByParent.get(item.parentId);
      if (childList) childList.push(item);
      else childrenByParent.set(item.parentId, [item]);
    }
  }
  const topByGroup = new Map<string, PriceItem[]>();
  for (const [groupId, list] of byGroup) {
    byGroup.set(groupId, sortBySort(list));
    topByGroup.set(groupId, sortBySort(list.filter((i) => !i.parentId)));
  }
  for (const [parentId, list] of childrenByParent) {
    childrenByParent.set(parentId, sortBySort(list));
  }
  const labels = new Map<string, string>();
  for (const item of allItems) {
    const children = childrenByParent.get(item.id);
    if (item.autoPrice === 'sum-children' || (children && children.length > 0)) {
      const sum = (children ?? []).filter((c) => c.enabled).reduce((s, c) => s + childPriceCents(c), 0);
      labels.set(item.id, formatCents(sum));
    } else {
      labels.set(item.id, priceLabel(item));
    }
  }
  return { byGroup, topByGroup, childrenByParent, labels };
}

/** Map options = top-level items inside groups whose name contains 地图 (e.g. 地图收集 → 四号谷地 / 武陵). */
export function getMapOptions(items: PriceItem[], groups: PriceGroup[]): PriceItem[] {
  const mapGroupIds = new Set(groups.filter((g) => g.name.includes('地图')).map((g) => g.id));
  return sortBySort(items.filter((i) => !i.parentId && mapGroupIds.has(i.groupId)));
}

export function getItemMapName(item: Pick<PriceItem, 'mapId'>, allItems: PriceItem[]): string | null {
  if (!item.mapId) return null;
  return allItems.find((i) => i.id === item.mapId)?.name ?? null;
}

/**
 * 地图 / 任务分组里的项目与子项：编辑后的提示（包含内容说明 / 备注）直接显示在名称旁边；
 * 其他分组（如托管）仍只在「编辑提示」弹窗中查看，不内联展示。
 */
export function showsInlineHint(groupName: string): boolean {
  return groupName.includes('地图') || groupName.includes('任务');
}

export function countItemsInGame(items: PriceItem[], gameId: string): number {
  return items.filter((i) => i.gameId === gameId).length;
}
