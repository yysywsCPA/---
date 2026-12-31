import type { LinkedItemOverride, PriceGroup, PriceItem } from '@/data/types';
import { formatCents } from './money';

type Sortable = { id: string; sort: number; name: string };

export function sortBySort<T extends Sortable>(list: T[]): T[] {
  return [...list].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id));
}

export type PriceSortMode = 'original' | 'group' | 'price' | 'alpha' | 'numeric';

function parseChineseNumber(text: string): number | null {
  const digits: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  let section = 0;
  let current = 0;
  let saw = false;
  for (const ch of text) {
    if (digits[ch] !== undefined) {
      current = digits[ch];
      saw = true;
    } else if (ch === '十') {
      if (current === 0) current = 1;
      section += current * 10;
      current = 0;
      saw = true;
    } else if (ch === '百') {
      if (current === 0) current = 1;
      section += current * 100;
      current = 0;
      saw = true;
    } else {
      return null;
    }
  }
  return saw ? section + current : null;
}

/** Extract a leading numeric sequence from a project name for 数字序号 sorting. */
export function extractNameSortNumber(name: string): number | null {
  const arabic = name.match(/\d+(?:\.\d+)?/);
  if (arabic) return Number(arabic[0]);
  const chinese = name.match(/[零〇一二两三四五六七八九十百]+/);
  if (chinese) return parseChineseNumber(chinese[0]);
  return null;
}

function priceSortValue(item: PriceItem, allItems: PriceItem[]): number {
  if (item.priceType === 'free') return 0;
  if (item.priceType === 'range') return item.minPrice ?? 0;
  return getEffectivePrice(item, allItems);
}

/**
 * Display-only sorting for linked target lists and project sub-items.
 * Never mutates the stored sort values; ties keep the original relative order.
 */
export function sortPriceItems(
  items: PriceItem[],
  groups: PriceGroup[],
  mode: PriceSortMode,
  allItems: PriceItem[] = items,
): PriceItem[] {
  if (mode === 'original') return [...items];
  const groupOrder = new Map(sortBySort(groups).map((g, idx) => [g.id, idx]));
  const decorated = items.map((item, index) => ({ item, index }));
  decorated.sort((a, b) => {
    let diff = 0;
    if (mode === 'group') {
      diff = (groupOrder.get(a.item.groupId) ?? Number.MAX_SAFE_INTEGER) - (groupOrder.get(b.item.groupId) ?? Number.MAX_SAFE_INTEGER);
    } else if (mode === 'price') {
      diff = priceSortValue(a.item, allItems) - priceSortValue(b.item, allItems);
    } else if (mode === 'alpha') {
      diff = a.item.name.localeCompare(b.item.name, 'zh-CN', { sensitivity: 'base' });
      if (diff === 0) diff = a.item.name.localeCompare(b.item.name, 'zh-CN');
    } else if (mode === 'numeric') {
      const an = extractNameSortNumber(a.item.name);
      const bn = extractNameSortNumber(b.item.name);
      if (an === null && bn !== null) diff = 1;
      else if (an !== null && bn === null) diff = -1;
      else if (an !== null && bn !== null) diff = an - bn;
    }
    return diff || a.index - b.index;
  });
  return decorated.map((d) => d.item);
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

export const MAX_LINKED_QUANTITY = 999;
/** 关联嵌套最多支持 3 层（链式关联边数） */
export const MAX_LINK_NEST_DEPTH = 3;

/** Longest link chain length (edges) in the price list, with an optional override for the item being saved. */
export function getMaxLinkDepth(items: PriceItem[], override?: { id: string; linkedIds: string[] }): number {
  const map = new Map<string, string[]>();
  for (const it of items) map.set(it.id, getLinkedItemIds(it));
  if (override) map.set(override.id, override.linkedIds);
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const dfs = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const targets = map.get(id) ?? [];
    let depth = 0;
    for (const t of targets) {
      depth = Math.max(depth, 1 + dfs(t));
    }
    visiting.delete(id);
    memo.set(id, depth);
    return depth;
  };
  let max = 0;
  for (const id of map.keys()) max = Math.max(max, dfs(id));
  return max;
}

/** Normalized list of linked project ids (supports legacy single linkedItemId data). */
export function getLinkedItemIds(item: Pick<PriceItem, 'linkedItemIds' | 'linkedItemId'>): string[] {
  const ids = item.linkedItemIds && item.linkedItemIds.length ? item.linkedItemIds : item.linkedItemId ? [item.linkedItemId] : [];
  return Array.from(new Set(ids.filter(Boolean)));
}

/**
 * 已保存的子项选择（数组）；未保存过子项选择时返回 null（表示包含全部启用子项）。
 * 只要用户在关联项目里显式勾选过子项，无论被关联项目是否开启“关联时允许选择子项目”，都按保存的选择计算。
 */
export function getLinkedChildSelectionIds(
  source: Pick<PriceItem, 'linkedItemChildIds'>,
  target: Pick<PriceItem, 'id' | 'allowLinkedChildSelection'>,
): string[] | null {
  const ids = source.linkedItemChildIds?.[target.id];
  if (!Array.isArray(ids)) return null;
  return Array.from(new Set(ids));
}

/** Effective linked quantity of a target project: depends on the target's allowLinkedQuantity switch. */
export function resolveLinkedQuantity(
  target: Pick<PriceItem, 'id' | 'allowLinkedQuantity'>,
  quantities: Record<string, number> | null | undefined,
): number {
  if (!target.allowLinkedQuantity) return 1;
  const raw = quantities?.[target.id];
  const num = Number(raw);
  if (raw === undefined || raw === null || !Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(MAX_LINKED_QUANTITY, Math.round(num)));
}

/** Linked quantity of a target for a specific sub-item. */
export function getLinkedQuantity(
  item: Pick<PriceItem, 'linkedItemQuantities'>,
  target: Pick<PriceItem, 'id' | 'allowLinkedQuantity'>,
): number {
  return resolveLinkedQuantity(target, item.linkedItemQuantities);
}

/** Normalize a linked quantity map: only selected ids, only targets allowing quantity, only values > 1 kept. */
export function normalizeLinkedItemQuantities(
  ids: string[],
  quantities: Record<string, number> | null | undefined,
  allItems: PriceItem[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) {
    const target = allItems.find((i) => i.id === id);
    if (!target) continue;
    const qty = resolveLinkedQuantity(target, quantities);
    if (qty > 1) out[id] = qty;
  }
  return out;
}

/** Normalize a linked child-subitem selection map: only selected targets allowing sub-item choice. */
export function normalizeLinkedItemChildIds(
  ids: string[],
  selections: Record<string, string[]> | null | undefined,
  allItems: PriceItem[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const id of ids) {
    const target = allItems.find((i) => i.id === id);
    if (!target) continue;
    if (!targetHasSelectableContent(target, allItems)) continue;
    const validIds = new Set(getLinkedContentLeafIds(target, allItems));
    const hasRaw = !!selections && Object.prototype.hasOwnProperty.call(selections, id);
    // 未显式选择时：开启“关联时允许选择子项目”的项目默认全选；未开启的项目不保存选择（按全部启用子项计算）
    if (!hasRaw && !target.allowLinkedChildSelection) continue;
    const raw = hasRaw ? (selections?.[id] ?? []) : Array.from(validIds);
    out[id] = Array.from(new Set(raw.filter((cid) => validIds.has(cid))));
  }
  return out;
}

/** 关联项目在当前项目内的独立设置（自定义价格 / 单位）；只影响当前关联。 */
export function getLinkedOverride(
  source: Pick<PriceItem, 'linkedItemOverrides'> | null | undefined,
  targetId: string,
): LinkedItemOverride | undefined {
  const o = source?.linkedItemOverrides?.[targetId];
  return o && typeof o === 'object' ? o : undefined;
}

export function linkedOverrideHasPrice(o: LinkedItemOverride | undefined): boolean {
  return !!o && o.priceType !== undefined;
}

export function linkedOverridePriceCents(o: LinkedItemOverride): number {
  if (o.priceType === 'free') return 0;
  if (o.priceType === 'range') return Math.max(0, o.minPrice ?? 0);
  return Math.max(0, o.price ?? 0);
}

/** 规范化关联项目的独立设置：只保留当前关联的项目，过滤无效值，空设置直接移除。 */
export function normalizeLinkedItemOverrides(
  ids: string[],
  overrides: Record<string, LinkedItemOverride> | null | undefined,
): Record<string, LinkedItemOverride> {
  const out: Record<string, LinkedItemOverride> = {};
  for (const id of ids) {
    const raw = overrides?.[id];
    if (!raw || typeof raw !== 'object') continue;
    const o: LinkedItemOverride = {};
    if (raw.priceType === 'fixed' || raw.priceType === 'range' || raw.priceType === 'free') {
      o.priceType = raw.priceType;
      if (raw.priceType === 'range') {
        const min = Math.max(0, Math.round(Number(raw.minPrice) || 0));
        const max = Math.max(min, Math.round(Number(raw.maxPrice) || 0));
        o.minPrice = min;
        o.maxPrice = max;
      } else if (raw.priceType === 'fixed') {
        o.price = Math.max(0, Math.round(Number(raw.price) || 0));
      }
    }
    if (typeof raw.unit === 'string') {
      // 保留空字符串：表示这次关联明确不显示单位（与未设置 = 跟随被关联项目单位区分）
      o.unit = raw.unit.trim().slice(0, 10);
    }
    if (o.priceType !== undefined || o.unit !== undefined) out[id] = o;
  }
  return out;
}

/** Whether a linked target exposes selectable content (direct sub-items or nested linked content). */
export function targetHasSelectableContent(target: PriceItem, allItems: PriceItem[]): boolean {
  const direct = getChildItems(allItems, target.id).some((c) => c.enabled);
  if (direct) return true;
  return getLinkedTargets(target, allItems).some((t) => t.enabled);
}

/** All selectable leaf item ids of a target project's content (direct sub-items + nested linked content). */
export function getLinkedContentLeafIds(
  target: PriceItem,
  allItems: PriceItem[],
  depth = 0,
  visited: Set<string> = new Set(),
): string[] {
  if (visited.has(target.id)) return [];
  const nextVisited = new Set(visited);
  nextVisited.add(target.id);
  const ids: string[] = [];
  for (const child of getChildItems(allItems, target.id).filter((c) => c.enabled)) ids.push(child.id);
  if (depth < MAX_LINK_NEST_DEPTH) {
    for (const nested of getLinkedTargets(target, allItems)) {
      if (!nested.enabled || nextVisited.has(nested.id)) continue;
      for (const lid of getLinkedContentLeafIds(nested, allItems, depth + 1, nextVisited)) ids.push(lid);
    }
  }
  if (ids.length === 0) ids.push(target.id);
  return Array.from(new Set(ids));
}

/** Whether a price item is a sub-item linked to one or more price items. */
export function isLinkedChild(item: Pick<PriceItem, 'linkedItemIds' | 'linkedItemId'>): boolean {
  return getLinkedItemIds(item).length > 0;
}

/** Find all price items referenced by a linked sub-item. */
export function getLinkedTargets(item: Pick<PriceItem, 'linkedItemIds' | 'linkedItemId'>, allItems: PriceItem[]): PriceItem[] {
  const out: PriceItem[] = [];
  for (const id of getLinkedItemIds(item)) {
    const target = allItems.find((i) => i.id === id);
    if (target) out.push(target);
  }
  return out;
}

/** Legacy single-target lookup: first linked project referenced by the sub-item. */
export function getLinkedTarget(item: Pick<PriceItem, 'linkedItemIds' | 'linkedItemId'>, allItems: PriceItem[]): PriceItem | undefined {
  return getLinkedTargets(item, allItems)[0];
}

/** Display names of linked projects joined by 、 (invalid ids are shown as 已失效). */
export function linkedTargetNames(item: Pick<PriceItem, 'linkedItemIds' | 'linkedItemId'>, allItems: PriceItem[]): string {
  return getLinkedItemIds(item)
    .map((id) => {
      const target = allItems.find((i) => i.id === id);
      if (!target) return '已失效';
      const qty = getLinkedQuantity(item as Pick<PriceItem, 'linkedItemQuantities'>, target);
      let label = qty > 1 ? `${target.name} ×${qty}` : target.name;
      const selectedChildIds = getLinkedChildSelectionIds(
        item as Pick<PriceItem, 'linkedItemChildIds'>,
        target,
      );
      const enabledChildren = getChildItems(allItems, target.id).filter((c) => c.enabled);
      if (selectedChildIds && enabledChildren.length > 0) {
        const selectedSet = new Set(selectedChildIds);
        const selectedCount = enabledChildren.filter((c) => selectedSet.has(c.id)).length;
        label += `（已选 ${selectedCount}/${enabledChildren.length} 子项）`;
      }
      return label;
    })
    .join('、');
}

export interface LinkedContentGroup {
  target: PriceItem;
  groupName: string;
  /** 被关联目标本身是组合项时，可自由勾选其下启用的子项 */
  isBundle: boolean;
  /** 可自由勾选的内容：组合项为启用子项，普通项目为项目自身；嵌套项目在 linkedGroups 中展开 */
  items: PriceItem[];
  /** 被关联目标自身还关联了其他项目时的嵌套内容 */
  linkedGroups?: LinkedContentGroup[];
  /** 相对上一层的关联数量 */
  quantity: number;
}

function filterGroupsBySelection(groups: LinkedContentGroup[], selected: Set<string>): LinkedContentGroup[] {
  const out: LinkedContentGroup[] = [];
  for (const g of groups) {
    const items = g.items.filter((it) => selected.has(it.id));
    const nested = g.linkedGroups ? filterGroupsBySelection(g.linkedGroups, selected) : undefined;
    if (items.length === 0 && (!nested || nested.length === 0)) continue;
    out.push({ ...g, items, linkedGroups: nested && nested.length > 0 ? nested : undefined });
  }
  return out;
}

/** Flatten all leaf items of nested linked content groups. */
export function flattenLinkedGroupLeaves(groups: LinkedContentGroup[]): PriceItem[] {
  const out: PriceItem[] = [];
  const seen = new Set<string>();
  const walk = (list: LinkedContentGroup[]) => {
    for (const g of list) {
      for (const it of g.items) {
        if (seen.has(it.id)) continue;
        seen.add(it.id);
        out.push(it);
      }
      if (g.linkedGroups) walk(g.linkedGroups);
    }
  };
  walk(groups);
  return out;
}

/** Expand a linked sub-item into its linked target projects and their selectable child contents. */
export function getLinkedContentGroups(
  child: Pick<
    PriceItem,
    'linkedItemIds' | 'linkedItemId' | 'linkedItemChildIds' | 'linkedItemQuantities' | 'linkedItemOverrides'
  >,
  allItems: PriceItem[],
  groups: PriceGroup[],
  depth = 0,
  visited: Set<string> = new Set(),
): LinkedContentGroup[] {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const out: LinkedContentGroup[] = [];
  for (const target of getLinkedTargets(child, allItems)) {
    if (!target.enabled || visited.has(target.id)) continue;
    const nextVisited = new Set(visited);
    nextVisited.add(target.id);
    const targetDepth = depth + 1;
    const override = getLinkedOverride(child, target.id);
    if (linkedOverrideHasPrice(override)) {
      // 关联项目在当前项目内设置了自定义价格：按单个可选项目处理，不再展开其子项
      const synthetic: PriceItem = {
        ...target,
        priceType: override!.priceType!,
        price: override!.priceType === 'fixed' ? override!.price ?? 0 : null,
        minPrice: override!.priceType === 'range' ? override!.minPrice ?? 0 : null,
        maxPrice: override!.priceType === 'range' ? override!.maxPrice ?? 0 : null,
        unit: override!.unit !== undefined ? override!.unit : target.unit,
        autoPrice: null,
        linkedItemIds: [],
        linkedItemId: null,
        linkedItemChildIds: undefined,
        linkedItemOverrides: undefined,
      };
      out.push({
        target,
        groupName: groupById.get(target.groupId)?.name ?? '',
        isBundle: false,
        items: [synthetic],
        quantity: resolveLinkedQuantity(target, child.linkedItemQuantities),
      });
      continue;
    }
    if (override && override.unit !== undefined) {
      // 仅自定义单位：若被关联项目本身没有子项 / 嵌套关联，则按单个项目应用自定义单位
      const hasStructure =
        getChildItems(allItems, target.id).filter((c) => c.enabled).length > 0 ||
        getLinkedItemIds(target).length > 0;
      if (!hasStructure) {
        out.push({
          target,
          groupName: groupById.get(target.groupId)?.name ?? '',
          isBundle: false,
          items: [{ ...target, unit: override.unit }],
          quantity: resolveLinkedQuantity(target, child.linkedItemQuantities),
        });
        continue;
      }
    }
    const children = getChildItems(allItems, target.id).filter((c) => c.enabled);
    const selectedChildIds = getLinkedChildSelectionIds(child, target);
    const selectedSet = selectedChildIds ? new Set(selectedChildIds) : null;
    const visibleChildren = selectedSet ? children.filter((c) => selectedSet.has(c.id)) : children;
    let linkedGroups: LinkedContentGroup[] = [];
    if (getLinkedItemIds(target).length > 0 && targetDepth < MAX_LINK_NEST_DEPTH) {
      linkedGroups = getLinkedContentGroups(target, allItems, groups, targetDepth, nextVisited);
      if (selectedSet && linkedGroups.length > 0) {
        linkedGroups = filterGroupsBySelection(linkedGroups, selectedSet);
      }
    }
    const hasDirect = children.length > 0;
    const isBundle = hasDirect || linkedGroups.length > 0;
    out.push({
      target,
      groupName: groupById.get(target.groupId)?.name ?? '',
      isBundle,
      items: hasDirect ? visibleChildren : linkedGroups.length > 0 ? [] : [target],
      linkedGroups: linkedGroups.length > 0 ? linkedGroups : undefined,
      quantity: resolveLinkedQuantity(target, child.linkedItemQuantities),
    });
  }
  return out;
}

interface ContentLeafUnit {
  item: PriceItem;
  multiplier: number;
}

function contentTargetLeaves(
  target: PriceItem,
  allItems: PriceItem[],
  visited: Set<string>,
  depth: number,
  selectedIds: string[] | null,
): ContentLeafUnit[] {
  if (visited.has(target.id)) return [];
  const nextVisited = new Set(visited);
  nextVisited.add(target.id);
  const raw: ContentLeafUnit[] = [];
  for (const child of getChildItems(allItems, target.id).filter((c) => c.enabled)) {
    raw.push({ item: child, multiplier: 1 });
  }
  if (getLinkedItemIds(target).length > 0 && depth < MAX_LINK_NEST_DEPTH) {
    for (const nested of getLinkedTargets(target, allItems)) {
      if (!nested.enabled || nextVisited.has(nested.id)) continue;
      const nestedQty = resolveLinkedQuantity(nested, target.linkedItemQuantities);
      const nestedSelected = getLinkedChildSelectionIds(target, nested);
      const sub = contentTargetLeaves(nested, allItems, nextVisited, depth + 1, nestedSelected);
      for (const leaf of sub) raw.push({ item: leaf.item, multiplier: leaf.multiplier * nestedQty });
    }
  }
  if (raw.length === 0) raw.push({ item: target, multiplier: 1 });
  if (selectedIds !== null) {
    const set = new Set(selectedIds);
    return raw.filter((l) => set.has(l.item.id));
  }
  return raw;
}

export function getLinkedTargetCents(
  source: Pick<PriceItem, 'linkedItemQuantities' | 'linkedItemChildIds' | 'linkedItemOverrides'>,
  target: PriceItem,
  allItems: PriceItem[],
  visited: Set<string> = new Set(),
): number {
  if (visited.has(target.id)) return 0;
  const qty = resolveLinkedQuantity(target, source.linkedItemQuantities);
  const override = getLinkedOverride(source, target.id);
  if (linkedOverrideHasPrice(override)) {
    // 当前关联内自定义价格：只影响本项目，不修改被关联项目在所属分组的设置
    return linkedOverridePriceCents(override!) * qty;
  }
  const selectedIds = getLinkedChildSelectionIds(source, target);
  const leaves = contentTargetLeaves(target, allItems, new Set(visited), 1, selectedIds);
  const nextVisited = new Set(visited);
  nextVisited.add(target.id);
  const base = leaves.reduce(
    (sum, leaf) => {
      const evalVisited = new Set(nextVisited);
      if (leaf.item.id === target.id) evalVisited.delete(target.id);
      return sum + getEffectivePrice(leaf.item, allItems, evalVisited) * leaf.multiplier;
    },
    0,
  );
  return base * qty;
}

function linkedIdsPrice(
  source: Pick<PriceItem, 'linkedItemQuantities' | 'linkedItemChildIds'>,
  ids: string[],
  allItems: PriceItem[],
  visited: Set<string>,
): number {
  let sum = 0;
  for (const id of ids) {
    if (visited.has(id)) continue;
    const target = allItems.find((i) => i.id === id);
    if (!target) continue;
    sum += getLinkedTargetCents(source, target, allItems, new Set(visited));
  }
  return sum;
}

/**
 * Money contributed by a single child item to its parent bundle (range children are not allowed).
 * A linked child contributes the resolved effective price of the project it references.
 */
export function childPriceCents(child: PriceItem, allItems: PriceItem[] = [], visited: Set<string> = new Set()): number {
  const linkedIds = getLinkedItemIds(child);
  if (linkedIds.length > 0) {
    const nextVisited = new Set(visited);
    nextVisited.add(child.id);
    return linkedIdsPrice(child, linkedIds, allItems, nextVisited);
  }
  if (child.priceType === 'free') return 0;
  if (child.priceType === 'fixed') return Math.max(0, child.price ?? 0);
  return 0;
}

/** Effective fixed price of an item, taking child sums and linked projects into account. */
export function getEffectivePrice(item: PriceItem, allItems: PriceItem[] = [], visited: Set<string> = new Set()): number {
  if (visited.has(item.id)) return 0;
  const nextVisited = new Set(visited);
  nextVisited.add(item.id);
  const linkedIds = getLinkedItemIds(item);
  if (linkedIds.length > 0) {
    const linkedSum = linkedIdsPrice(item, linkedIds, allItems, nextVisited);
    const children = allItems.filter((c) => c.parentId === item.id);
    const ownSum = children
      .filter((c) => c.enabled)
      .reduce((sum, c) => sum + childPriceCents(c, allItems, nextVisited), 0);
    return linkedSum + ownSum;
  }
  const children = allItems.filter((c) => c.parentId === item.id);
  if (item.autoPrice === 'sum-children' || children.length > 0) {
    return children.filter((c) => c.enabled).reduce((sum, c) => sum + childPriceCents(c, allItems, nextVisited), 0);
  }
  if (item.priceType === 'fixed') return Math.max(0, item.price ?? 0);
  return 0;
}

/** Keep price of sum bundles equal to the sum of their enabled children; used on every item write. */
export function syncDerivedPrices(items: PriceItem[]): PriceItem[] {
  return items.map((item) => {
    const linkedIds = getLinkedItemIds(item);
    if (linkedIds.length > 0) {
      const children = items.filter((c) => c.parentId === item.id);
      const ownSum = children
        .filter((c) => c.enabled)
        .reduce((sum, c) => sum + childPriceCents(c, items), 0);
      const resolved = linkedIdsPrice(item, linkedIds, items, new Set([item.id])) + ownSum;
      if (item.priceType === 'fixed' && item.price === resolved && item.minPrice === null && item.maxPrice === null) {
        return item;
      }
      return {
        ...item,
        autoPrice: children.length > 0 ? ('sum-children' as const) : (item.autoPrice ?? null),
        priceType: 'fixed' as const,
        price: resolved,
        minPrice: null,
        maxPrice: null,
      };
    }
    const children = items.filter((c) => c.parentId === item.id);
    if (item.autoPrice !== 'sum-children' && children.length === 0) return item;
    const sum = children.filter((c) => c.enabled).reduce((s, c) => s + childPriceCents(c, items), 0);
    if (item.autoPrice === 'sum-children' && item.priceType === 'fixed' && item.price === sum && item.minPrice === null && item.maxPrice === null) {
      return item;
    }
    return { ...item, autoPrice: 'sum-children' as const, priceType: 'fixed' as const, price: sum, minPrice: null, maxPrice: null };
  });
}

export function priceLabelWithItems(item: PriceItem, allItems: PriceItem[] = []): string {
  if (isLinkedChild(item) || item.autoPrice === 'sum-children' || allItems.some((c) => c.parentId === item.id)) {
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
    if (isLinkedChild(item)) {
      labels.set(item.id, formatCents(getEffectivePrice(item, allItems)));
    } else if (item.autoPrice === 'sum-children' || (children && children.length > 0)) {
      const sum = (children ?? []).filter((c) => c.enabled).reduce((s, c) => s + childPriceCents(c, allItems), 0);
      labels.set(item.id, formatCents(sum));
    } else {
      labels.set(item.id, priceLabel(item));
    }
  }
  return { byGroup, topByGroup, childrenByParent, labels };
}

/** Eligible targets a sub-item may link to: top-level fixed-price / bundle items of the same game. */
export function getLinkTargetOptions(
  items: PriceItem[],
  groups: PriceGroup[],
  gameId: string,
  excludeParentId: string | null,
  excludeItemId?: string | null,
): Array<{ item: PriceItem; groupName: string }> {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  return sortBySort(
    items.filter(
      (i) =>
        i.gameId === gameId &&
        !i.parentId &&
        (i.priceType === 'fixed' || i.priceType === 'free') &&
        !(excludeItemId && getLinkedItemIds(i).includes(excludeItemId)) &&
        i.id !== excludeParentId &&
        i.id !== excludeItemId,
    ),
  ).map((item) => ({ item, groupName: groupById.get(item.groupId)?.name ?? '' }));
}

/** Ids whose prices the given item's effective price depends on (children + linked targets, transitively). */
export function collectPriceDependencies(items: PriceItem[], startId: string, visited: Set<string> = new Set()): Set<string> {
  const deps = new Set<string>();
  if (visited.has(startId)) return deps;
  visited.add(startId);
  const start = items.find((i) => i.id === startId);
  if (start) {
    for (const linkedId of getLinkedItemIds(start)) {
      deps.add(linkedId);
      for (const d of collectPriceDependencies(items, linkedId, visited)) deps.add(d);
    }
  }
  for (const child of items.filter((c) => c.parentId === startId)) {
    deps.add(child.id);
    for (const linkedId of getLinkedItemIds(child)) {
      deps.add(linkedId);
      for (const d of collectPriceDependencies(items, linkedId, visited)) deps.add(d);
    }
    for (const d of collectPriceDependencies(items, child.id, visited)) deps.add(d);
  }
  return deps;
}

/** True when linking a sub-item of parentId to any targetId would create a circular price dependency. */
export function createsLinkCycle(
  items: PriceItem[],
  parentId: string,
  targetIds: string | string[],
  childId?: string | null,
): boolean {
  const ids = Array.isArray(targetIds) ? targetIds : [targetIds];
  for (const targetId of ids) {
    if (targetId === parentId) return true;
    if (childId && targetId === childId) return true;
    const deps = collectPriceDependencies(items, targetId);
    if (deps.has(parentId) || (!!childId && deps.has(childId))) return true;
  }
  return false;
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
