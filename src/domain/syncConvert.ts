import type { AppData, GameCategory, Order, OrderItem, PriceGroup, PriceItem } from '@/data/types';
import type { LinkedItemOverride, PriceItemTag } from '@/data/types';
import { normalizeItemTags } from './priceTags';
import { syncDerivedPrices } from './priceTree';

export const ANDROID_SYNC_FORMAT = 'daigan-mini-sync';

const GAME_DEFS: Array<{ key: string; name: string }> = [
  { key: 'endfield', name: '终末地' },
  { key: 'wuthering', name: '鸣潮' },
  { key: 'starrail', name: '崩铁' },
];

interface AndroidPriceChild {
  id?: string;
  name?: string;
  price?: string | number;
  unit?: string;
  enabled?: boolean;
  tags?: unknown;
}
interface AndroidPriceParent {
  id?: string;
  name?: string;
  kindLabel?: string;
  childLabel?: string;
  childUnit?: string;
  collapsed?: boolean;
  children?: AndroidPriceChild[];
  enabled?: boolean;
  tags?: unknown;
  linkedItemIds?: string[];
  linkedItemQuantities?: Record<string, number>;
  linkedItemChildIds?: Record<string, string[]>;
  linkedItemOverrides?: Record<string, unknown>;
  allowLinkedQuantity?: boolean;
  allowLinkedChildSelection?: boolean;
}
interface AndroidPriceItem {
  id?: string;
  name?: string;
  meta?: string;
  price?: string | number;
  unit?: string;
  unitDefault?: string;
  free?: boolean;
  enabled?: boolean;
  tags?: unknown;
  linkedItemIds?: string[];
  linkedItemQuantities?: Record<string, number>;
  linkedItemChildIds?: Record<string, string[]>;
  linkedItemOverrides?: Record<string, unknown>;
  allowLinkedQuantity?: boolean;
  allowLinkedChildSelection?: boolean;
}
interface AndroidPriceGroup {
  id?: string;
  title?: string;
  collapsed?: boolean;
  kind?: string;
  items?: AndroidPriceItem[];
  parents?: AndroidPriceParent[];
}
interface AndroidOrderItem {
  name?: string;
  groupName?: string;
  qty?: number;
  unit?: string;
  unitPrice?: number;
  amount?: number;
  completed?: boolean;
  completedAt?: string | null;
  proofImages?: string[];
}
interface AndroidHostingLog {
  date?: string;
  confirmedAt?: string;
  images?: string[];
  note?: string;
}
export interface AndroidOrder {
  id?: string;
  customer?: string;
  gameKey?: string;
  gameName?: string;
  status?: string;
  orderedAt?: string;
  completedAt?: string | null;
  items?: AndroidOrderItem[];
  itemsTotal?: number;
  rushFee?: number;
  discount?: number;
  total?: number;
  note?: string;
  hostingDays?: number | null;
  hostingStartAt?: string | null;
  hostingEndAt?: string | null;
  account?: string;
  password?: string;
  hostingLogs?: AndroidHostingLog[];
}

export interface AndroidSyncData {
  username?: string;
  orders?: AndroidOrder[];
  priceData?: Record<string, AndroidPriceGroup[]>;
  [key: string]: unknown;
}

function toCents(value: unknown): number {
  if (value === '' || value === null || value === undefined) return 0;
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

function nonNegInt(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 按游戏名称匹配终末地 / 鸣潮 / 崩铁 对应的安卓游戏 key。 */
export function androidGameKeyOf(name: unknown): string | null {
  const n = String(name || '');
  if (n.includes('终末地')) return 'endfield';
  if (n.includes('鸣潮')) return 'wuthering';
  if (n.includes('崩铁') || n.includes('星穹')) return 'starrail';
  return null;
}

function mapAndroidTags(raw: unknown): PriceItemTag[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tags = normalizeItemTags(raw as PriceItemTag[]);
  return tags.length ? tags : undefined;
}

/** 安卓端价目项目的关联设置 → 浏览器端字段（id 统一映射为 android-i-<game>-<androidId>）。 */
function mapAndroidLinkedFields(
  defKey: string,
  src: {
    linkedItemIds?: string[];
    linkedItemQuantities?: Record<string, number>;
    linkedItemChildIds?: Record<string, string[]>;
    linkedItemOverrides?: Record<string, unknown>;
    allowLinkedQuantity?: boolean;
    allowLinkedChildSelection?: boolean;
  },
): Partial<PriceItem> {
  const ids = Array.isArray(src.linkedItemIds)
    ? src.linkedItemIds.filter((id): id is string => typeof id === 'string' && !!id)
    : [];
  const out: Partial<PriceItem> = {};
  if (src.allowLinkedQuantity) out.allowLinkedQuantity = true;
  if (src.allowLinkedChildSelection) out.allowLinkedChildSelection = true;
  if (ids.length === 0) return out;
  out.linkedItemIds = ids.map((id) => `android-i-${defKey}-${id}`);
  if (src.linkedItemQuantities && typeof src.linkedItemQuantities === 'object') {
    const q: Record<string, number> = {};
    for (const [id, value] of Object.entries(src.linkedItemQuantities)) {
      const n = Math.round(Number(value));
      if (Number.isFinite(n) && n > 1) q[`android-i-${defKey}-${id}`] = Math.min(999, n);
    }
    out.linkedItemQuantities = q;
  }
  if (src.linkedItemChildIds && typeof src.linkedItemChildIds === 'object') {
    const ch: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(src.linkedItemChildIds)) {
      if (Array.isArray(list)) {
        ch[`android-i-${defKey}-${id}`] = list
          .filter((cid): cid is string => typeof cid === 'string' && !!cid)
          .map((cid) => `android-i-${defKey}-${cid}`);
      }
    }
    out.linkedItemChildIds = ch;
  }
  if (src.linkedItemOverrides && typeof src.linkedItemOverrides === 'object') {
    const ov: Record<string, LinkedItemOverride> = {};
    for (const [id, raw] of Object.entries(src.linkedItemOverrides)) {
      if (!ids.includes(id) || !raw || typeof raw !== 'object') continue;
      const o = raw as { priceType?: unknown; price?: unknown; minPrice?: unknown; maxPrice?: unknown; unit?: unknown };
      const item: LinkedItemOverride = {};
      if (o.priceType === 'fixed' || o.priceType === 'range' || o.priceType === 'free') {
        item.priceType = o.priceType;
        if (o.priceType === 'fixed') item.price = toCents(o.price);
        else if (o.priceType === 'range') {
          const min = toCents(o.minPrice);
          item.minPrice = min;
          item.maxPrice = Math.max(min, toCents(o.maxPrice));
        }
      }
      if (typeof o.unit === 'string' && o.unit.trim()) item.unit = o.unit.trim().slice(0, 10);
      if (item.priceType !== undefined || item.unit !== undefined) ov[`android-i-${defKey}-${id}`] = item;
    }
    if (Object.keys(ov).length > 0) out.linkedItemOverrides = ov;
  }
  return out;
}

/**
 * 将安卓端手动同步码（format: daigan-mini-sync）的数据转换为浏览器端 AppData。
 * 保留本机的平台 / 消息兼容字段 / 应用标题等设置，用安卓端的价目表、游戏分类与订单替换业务数据。
 */
export function convertAndroidDataToAppData(
  input: { data?: unknown },
  local: AppData,
): { ok: true; data: AppData } | { ok: false; error: string } {
  const data = (input && input.data) as AndroidSyncData | undefined;
  if (!data || typeof data !== 'object') return { ok: false, error: '安卓端同步码缺少数据内容' };
  const priceData = data.priceData && typeof data.priceData === 'object' ? data.priceData : {};
  const androidOrders = Array.isArray(data.orders) ? data.orders : [];
  const now = new Date().toISOString();

  const games: GameCategory[] = [];
  const groups: PriceGroup[] = [];
  const items: PriceItem[] = [];
  const gameIdByKey: Record<string, string> = {};

  GAME_DEFS.forEach((def, idx) => {
    const gameId = `android-game-${def.key}`;
    gameIdByKey[def.key] = gameId;
    games.push({ id: gameId, name: def.name, sort: idx + 1, enabled: true, note: '', createdAt: now, updatedAt: now });
    const rawGroups = Array.isArray(priceData[def.key]) ? (priceData[def.key] as AndroidPriceGroup[]) : [];
    rawGroups.forEach((g, gi) => {
      const groupId = `android-g-${def.key}-${g.id ?? gi}`;
      groups.push({
        id: groupId,
        gameId,
        name: String(g.title || `分组 ${gi + 1}`),
        sort: gi + 1,
        enabled: true,
        note: '',
        createdAt: now,
        updatedAt: now,
      });
      const kind = g.kind === 'map' || g.kind === 'task' ? g.kind : g.kind === 'bundle' ? 'bundle' : '';
      if (kind && Array.isArray(g.parents)) {
        g.parents.forEach((p, pi) => {
          const parentId = `android-i-${def.key}-${p.id ?? `p${pi}`}`;
          const rawChildren = Array.isArray(p.children) ? p.children : [];
          const childItems: PriceItem[] = rawChildren.map((c, ci) => {
            const free = c.price === '' || c.price === undefined || c.price === null;
            return {
              id: `android-i-${def.key}-${c.id ?? `${p.id ?? pi}-c${ci}`}`,
              gameId,
              groupId,
              parentId,
              autoPrice: null,
              mapId: null,
              name: String(c.name || `子项 ${ci + 1}`),
              priceType: free ? 'free' : 'fixed',
              price: free ? null : toCents(c.price),
              minPrice: null,
              maxPrice: null,
              unit: String(c.unit || ''),
              description: '',
              note: '',
              tags: mapAndroidTags(c.tags),
              enabled: c.enabled !== false,
              sort: ci + 1,
              createdAt: now,
              updatedAt: now,
            };
          });
          items.push({
            id: parentId,
            gameId,
            groupId,
            parentId: null,
            autoPrice: 'sum-children',
            mapId: null,
            name: String(p.name || `组合项 ${pi + 1}`),
            priceType: 'fixed',
            price: childItems.reduce((sum, c) => sum + (c.priceType === 'fixed' ? (c.price ?? 0) : 0), 0),
            minPrice: null,
            maxPrice: null,
            unit: String(p.childUnit || (kind === 'map' ? '张' : '个')),
            description: '',
            note: '',
            tags: mapAndroidTags(p.tags),
            enabled: p.enabled !== false,
            ...mapAndroidLinkedFields(def.key, p),
            sort: pi + 1,
            createdAt: now,
            updatedAt: now,
          });
          items.push(...childItems);
        });
      } else {
        const rawItems = Array.isArray(g.items) ? g.items : [];
        rawItems.forEach((it, ii) => {
          const free = it.free === true || it.price === '' || it.price === undefined || it.price === null;
          items.push({
            id: `android-i-${def.key}-${it.id ?? `${g.id ?? gi}-i${ii}`}`,
            gameId,
            groupId,
            parentId: null,
            autoPrice: null,
            mapId: null,
            name: String(it.name || `项目 ${ii + 1}`),
            priceType: free ? 'free' : 'fixed',
            price: free ? null : toCents(it.price),
            minPrice: null,
            maxPrice: null,
            unit: String(it.unit || ''),
            description: String(it.meta || ''),
            note: '',
            tags: mapAndroidTags(it.tags),
            enabled: it.enabled !== false,
            ...mapAndroidLinkedFields(def.key, it),
            sort: ii + 1,
            createdAt: now,
            updatedAt: now,
          });
        });
      }
    });
  });

  const orders: Order[] = androidOrders.map((o, oi) => {
    const done = o.status === 'done';
    const orderedAt = validIso(o.orderedAt) ?? now;
    const completedAt = done ? (validIso(o.completedAt) ?? orderedAt) : null;
    let key: string | null = null;
    if (typeof o.gameKey === 'string' && gameIdByKey[o.gameKey]) key = o.gameKey;
    if (!key) key = androidGameKeyOf(o.gameName);
    const gameId = key ? gameIdByKey[key] : null;
    const def = GAME_DEFS.find((d) => d.key === key);
    const gameName = String(o.gameName || def?.name || '');
    const orderId = `android-order-${o.id ?? oi}`;
    const orderItems: OrderItem[] = (Array.isArray(o.items) ? o.items : []).map((it, ii) => {
      const quantity = Number(it.qty) > 0 ? Number(it.qty) : 1;
      const unitPrice = nonNegInt(it.unitPrice);
      const subtotal = Number.isFinite(Number(it.amount)) ? Math.max(0, Math.round(Number(it.amount))) : Math.max(0, Math.round(quantity * unitPrice));
      return {
        id: `${orderId}-it-${ii}`,
        priceItemId: null,
        name: String(it.name || '项目'),
        groupName: String(it.groupName || ''),
        gameName,
        quantity,
        unit: String(it.unit || ''),
        referenceType: 'fixed',
        referencePrice: unitPrice,
        referenceMinPrice: null,
        referenceMaxPrice: null,
        actualUnitPrice: unitPrice,
        actualPriceFilled: true,
        subtotal,
        subtotalOverridden: false,
        note: '',
        completed: it.completed === true,
        completedAt: validIso(it.completedAt),
        proofImages: Array.isArray(it.proofImages) ? it.proofImages.filter((s): s is string => typeof s === 'string') : [],
      };
    });
    const hostingDays =
      typeof o.hostingDays === 'number' && Number.isInteger(o.hostingDays) && o.hostingDays >= 1 ? o.hostingDays : null;
    const startAt = validIso(o.hostingStartAt);
    const endAt = validIso(o.hostingEndAt);
    const hasHosting = !!hostingDays && !!startAt && !!endAt;
    const hostingLogs = (Array.isArray(o.hostingLogs) ? o.hostingLogs : [])
      .filter((log) => log && typeof log.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.date))
      .map((log) => ({
        date: String(log.date),
        confirmedAt: validIso(log.confirmedAt) ?? now,
        images: Array.isArray(log.images) ? log.images.filter((s): s is string => typeof s === 'string') : [],
        ...(typeof log.note === 'string' && log.note ? { note: log.note } : {}),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return {
      id: orderId,
      customerName: String(o.customer || '客户'),
      orderedAt,
      gameId,
      gameName,
      status: done ? 'done' : 'pending',
      completedAt,
      items: orderItems,
      itemsTotal: nonNegInt(o.itemsTotal) || orderItems.reduce((s, it) => s + it.subtotal, 0),
      rushFee: nonNegInt(o.rushFee),
      discount: nonNegInt(o.discount),
      total: nonNegInt(o.total) || Math.max(0, orderItems.reduce((s, it) => s + it.subtotal, 0)),
      totalOverridden: false,
      note: String(o.note || ''),
      hostingDays: hasHosting ? hostingDays : null,
      hostingStartAt: hasHosting ? startAt : null,
      hostingEndAt: hasHosting ? endAt : null,
      account: String(o.account || ''),
      password: String(o.password || ''),
      hostingLogs,
      createdAt: orderedAt,
      updatedAt: now,
    };
  });

  const next: AppData = {
    ...local,
    games,
    groups,
    items: syncDerivedPrices(items),
    orders,
    meta: { ...local.meta, pristine: false },
  };
  return { ok: true, data: next };
}
