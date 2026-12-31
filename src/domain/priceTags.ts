import type { CategoryPriceItemTag, PriceItem, PriceItemTag, TimedPriceItemTag } from '@/data/types';

export const CATEGORY_TAG_MAX_LENGTH = 20;

/** 标签规范化：仅保留当前支持的标签类型，并去重 / 规范时间格式与类型名称。 */
export function normalizeItemTags(tags: PriceItemTag[] | null | undefined): PriceItemTag[] {
  if (!Array.isArray(tags)) return [];
  const out: PriceItemTag[] = [];
  let hasTimed = false;
  let hasCategory = false;
  for (const tag of tags) {
    if (!tag || typeof tag !== 'object') continue;
    if (tag.type === 'timed') {
      if (hasTimed) continue;
      const ms = typeof tag.expiresAt === 'string' ? new Date(tag.expiresAt).getTime() : NaN;
      if (!Number.isFinite(ms)) continue;
      hasTimed = true;
      out.push({ type: 'timed', expiresAt: new Date(ms).toISOString() });
    } else if (tag.type === 'category') {
      if (hasCategory) continue;
      const label = typeof tag.label === 'string' ? tag.label.trim().slice(0, CATEGORY_TAG_MAX_LENGTH) : '';
      if (!label) continue;
      hasCategory = true;
      out.push({ type: 'category', label });
    }
  }
  return out;
}

export function getTimedTag(item: Pick<PriceItem, 'tags'> | null | undefined): TimedPriceItemTag | undefined {
  return item?.tags?.find((t): t is TimedPriceItemTag => t.type === 'timed');
}

/** 读取项目的类型标签（自由填写的任务类型名称）。 */
export function getCategoryTag(item: Pick<PriceItem, 'tags'> | null | undefined): CategoryPriceItemTag | undefined {
  return item?.tags?.find((t): t is CategoryPriceItemTag => t.type === 'category');
}

/**
 * 最近的未来限时到期时间戳（毫秒）；没有未到期的限时标签时返回 null。
 * 用于按到期时间精确调度，替代每秒全量轮询。
 */
export function getNextTimedExpiry(items: Array<Pick<PriceItem, 'tags'>>, now: number = Date.now()): number | null {
  let next: number | null = null;
  for (const it of items) {
    const tag = getTimedTag(it);
    if (!tag) continue;
    const ms = new Date(tag.expiresAt).getTime();
    if (!Number.isFinite(ms) || ms <= now) continue;
    if (next === null || ms < next) next = ms;
  }
  return next;
}

export function isTimedExpired(item: Pick<PriceItem, 'tags'> | null | undefined, now: number = Date.now()): boolean {
  const tag = getTimedTag(item);
  if (!tag) return false;
  const ms = new Date(tag.expiresAt).getTime();
  return Number.isFinite(ms) && ms <= now;
}

/** Convert an ISO timestamp to a local datetime-local input value (YYYY-MM-DDTHH:mm:ss). */
export function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Convert a datetime-local input value to an ISO timestamp, or null when invalid. */
export function fromLocalDateTimeInput(value: string): string | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function formatTagTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Expire timed-tag items:
 * - disable enabled expired items
 * - move expired items to the end of their sibling list (within the same group/parent)
 * Returns the updated items and whether anything changed.
 */
export function expireTimedPriceItems(
  items: PriceItem[],
  now: number = Date.now(),
): { items: PriceItem[]; changed: boolean; newlyExpiredIds: string[] } {
  const expiredIds = new Set(items.filter((it) => isTimedExpired(it, now)).map((it) => it.id));
  if (expiredIds.size === 0) return { items, changed: false, newlyExpiredIds: [] };

  const newlyExpiredIds: string[] = [];
  let next = items.map((it) => {
    if (expiredIds.has(it.id) && it.enabled) {
      newlyExpiredIds.push(it.id);
      return { ...it, enabled: false, updatedAt: new Date(now).toISOString() };
    }
    return it;
  });

  const scopes = new Map<string, PriceItem[]>();
  for (const it of next) {
    const key = `${it.gameId}\u0000${it.groupId}\u0000${it.parentId ?? ''}`;
    const list = scopes.get(key) ?? [];
    list.push(it);
    scopes.set(key, list);
  }
  const sortUpdates = new Map<string, number>();
  let orderChanged = false;
  for (const siblings of scopes.values()) {
    if (!siblings.some((s) => expiredIds.has(s.id))) continue;
    const ordered = [...siblings].sort(
      (a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id),
    );
    const normal = ordered.filter((s) => !expiredIds.has(s.id));
    const expired = ordered.filter((s) => expiredIds.has(s.id));
    const desired = [...normal, ...expired];
    if (desired.some((s, idx) => s.id !== ordered[idx].id)) orderChanged = true;
    desired.forEach((s, idx) => sortUpdates.set(s.id, idx + 1));
  }
  if (orderChanged) {
    next = next.map((it) => {
      const sort = sortUpdates.get(it.id);
      if (sort === undefined || sort === it.sort) return it;
      return { ...it, sort, updatedAt: new Date(now).toISOString() };
    });
  }
  return {
    items: next,
    changed: newlyExpiredIds.length > 0 || orderChanged,
    newlyExpiredIds,
  };
}
