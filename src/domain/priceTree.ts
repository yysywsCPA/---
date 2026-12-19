import type { PriceItem } from '@/data/types';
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

export function countItemsInGame(items: PriceItem[], gameId: string): number {
  return items.filter((i) => i.gameId === gameId).length;
}
