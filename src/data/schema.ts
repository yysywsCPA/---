import { z } from 'zod';
import type { AppData, PriceItem } from './types';
import { DEFAULT_APP_TITLE } from './appInfo';

export const centsSchema = z.number().int().min(0);
const iso = z.string().min(1);

export const readerConfigSchema = z.object({
  enabled: z.boolean().default(true),
  listUrl: z.string().default(''),
  itemSelector: z.string().default(''),
  titleSelector: z.string().default(''),
  contentSelector: z.string().default(''),
  linkSelector: z.string().default(''),
  timeSelector: z.string().default(''),
});

export const platformSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.string(),
  openMode: z.enum(['embed', 'external', 'manual']),
  enabled: z.boolean(),
  note: z.string(),
  presetKey: z.enum(['bilibili', 'xianyu', 'xiaoheihe', 'custom']).optional(),
  reader: readerConfigSchema.optional(),
  createdAt: iso,
  updatedAt: iso,
});

export const messageSchema = z.object({
  id: z.string().min(1),
  platformId: z.string().min(1).nullable(),
  platformNameSnapshot: z.string(),
  title: z.string(),
  content: z.string(),
  sourceUrl: z.string(),
  receivedAt: iso,
  read: z.boolean(),
  handled: z.boolean(),
  pinned: z.boolean(),
  sourceType: z.enum(['web', 'manual', 'paste']),
  note: z.string(),
  createdAt: iso,
  updatedAt: iso,
});

export const gameSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sort: z.number(),
  enabled: z.boolean(),
  note: z.string(),
  createdAt: iso,
  updatedAt: iso,
});

export const groupSchema = z.object({
  id: z.string().min(1),
  gameId: z.string().min(1),
  name: z.string().min(1),
  sort: z.number(),
  enabled: z.boolean(),
  note: z.string(),
  createdAt: iso,
  updatedAt: iso,
});

export const priceItemSchema = z.object({
  id: z.string().min(1),
  gameId: z.string().min(1),
  groupId: z.string().min(1),
  parentId: z.string().min(1).nullable().optional(),
  autoPrice: z.literal('sum-children').nullable().optional(),
  mapId: z.string().min(1).nullable().optional(),
  linkedItemIds: z.array(z.string().min(1)).optional(),
  linkedItemId: z.string().min(1).nullable().optional(),
  linkedItemQuantities: z.record(z.string(), z.number().int().min(1).max(999)).optional(),
  linkedItemOverrides: z
    .record(
      z.string(),
      z.object({
        priceType: z.enum(['fixed', 'range', 'free']).optional(),
        price: centsSchema.nullable().optional(),
        minPrice: centsSchema.nullable().optional(),
        maxPrice: centsSchema.nullable().optional(),
        unit: z.string().max(10).optional(),
      }),
    )
    .optional(),
  allowLinkedQuantity: z.boolean().optional(),
  linkedItemChildIds: z.record(z.string(), z.array(z.string().min(1))).optional(),
  allowLinkedChildSelection: z.boolean().optional(),
  name: z.string().min(1),
  priceType: z.enum(['fixed', 'range', 'free']),
  price: centsSchema.nullable(),
  minPrice: centsSchema.nullable(),
  maxPrice: centsSchema.nullable(),
  unit: z.string(),
  description: z.string(),
  note: z.string(),
  tags: z
    .array(
      z.union([
        z.object({
          type: z.literal('timed'),
          expiresAt: iso,
        }),
        z.object({
          type: z.literal('category'),
          label: z.string().min(1).max(20),
        }),
      ]),
    )
    .optional(),
  enabled: z.boolean(),
  sort: z.number(),
  createdAt: iso,
  updatedAt: iso,
});

export const orderItemSchema = z.object({
  id: z.string().min(1),
  priceItemId: z.string().min(1).nullable(),
  name: z.string().min(1),
  groupName: z.string(),
  gameName: z.string(),
  quantity: z.number().positive(),
  unit: z.string(),
  referenceType: z.enum(['fixed', 'range', 'free']),
  referencePrice: centsSchema.nullable(),
  referenceMinPrice: centsSchema.nullable(),
  referenceMaxPrice: centsSchema.nullable(),
  actualUnitPrice: centsSchema,
  actualPriceFilled: z.boolean(),
  subtotal: centsSchema,
  subtotalOverridden: z.boolean(),
  note: z.string(),
  completed: z.boolean().default(false),
  completedAt: z.string().min(1).nullable().default(null),
  proofImages: z.array(z.string()).default([]),
});

export const hostingDailyLogSchema = z.object({
  date: z.string().min(1),
  confirmedAt: iso,
  images: z.array(z.string()).default([]),
  note: z.string().optional(),
});

export const orderSchema = z.object({
  id: z.string().min(1),
  customerName: z.string().min(1),
  orderedAt: iso,
  gameId: z.string().min(1).nullable(),
  gameName: z.string(),
  status: z.enum(['pending', 'done']),
  completedAt: iso.nullable(),
  items: z.array(orderItemSchema),
  itemsTotal: centsSchema,
  rushFee: centsSchema,
  discount: centsSchema,
  total: centsSchema,
  totalOverridden: z.boolean(),
  note: z.string(),
  hostingDays: z.number().int().min(1).nullable().default(null),
  hostingStartAt: z.string().min(1).nullable().default(null),
  hostingEndAt: z.string().min(1).nullable().default(null),
  account: z.string().default(''),
  password: z.string().default(''),
  hostingLogs: z.array(hostingDailyLogSchema).default([]),
  createdAt: iso,
  updatedAt: iso,
});

export const metaSchema = z.object({
  schemaVersion: z.literal(1),
  lastBackupAt: iso.nullable(),
  pristine: z.boolean().optional(),
});

export const settingsSchema = z.object({
  appTitle: z.string().min(1).max(30).default(DEFAULT_APP_TITLE),
  bgColor: z
    .string()
    .regex(/^(#[0-9a-fA-F]{6})?$/, '背景颜色格式不正确')
    .optional()
    .default(''),
  bgImage: z
    .string()
    .max(3_000_000)
    .refine((v) => v === '' || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v), '背景图片格式不正确')
    .optional()
    .default(''),
});

export const appDataSchema = z.object({
  platforms: z.array(platformSchema),
  messages: z.array(messageSchema),
  games: z.array(gameSchema),
  groups: z.array(groupSchema),
  items: z.array(priceItemSchema),
  orders: z.array(orderSchema),
  meta: metaSchema,
  settings: settingsSchema.default({ appTitle: DEFAULT_APP_TITLE, bgColor: '', bgImage: '' }),
});

export const backupFileSchema = z.object({
  app: z.literal('work-life-app'),
  schemaVersion: z.literal(1),
  exportedAt: iso,
  data: appDataSchema,
});

export function issueSummary(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return '数据格式不正确';
  const path = issue.path.length ? issue.path.join('.') : '根';
  return `${path}：${issue.message}`;
}

/** Integrity check beyond shape: unique ids and referential consistency. */
export function checkIntegrity(data: AppData): string | null {
  const unique = (ids: string[], label: string): string | null => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) return `${label}存在重复 ID：${id}`;
      seen.add(id);
    }
    return null;
  };
  for (const [list, label] of [
    [data.platforms, '平台'],
    [data.messages, '消息'],
    [data.games, '游戏分类'],
    [data.groups, '价目分组'],
    [data.items, '价目项目'],
    [data.orders, '订单'],
  ] as const) {
    const err = unique((list as Array<{ id: string }>).map((x) => x.id), label);
    if (err) return err;
  }
  const platformIds = new Set(data.platforms.map((p) => p.id));
  for (const m of data.messages) {
    if (m.platformId !== null && !platformIds.has(m.platformId)) return `消息「${m.title}」引用了不存在的平台`;
  }
  const gameIds = new Set(data.games.map((g) => g.id));
  const groupById = new Map(data.groups.map((g) => [g.id, g]));
  for (const g of data.groups) {
    if (!gameIds.has(g.gameId)) return `价目分组「${g.name}」引用了不存在的游戏分类`;
  }
  const itemIds = new Set(data.items.map((i) => i.id));
  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const linkedIdsOf = (item: PriceItem): string[] =>
    item.linkedItemIds && item.linkedItemIds.length
      ? item.linkedItemIds
      : item.linkedItemId
        ? [item.linkedItemId]
        : [];
  const isContentLeafOf = (targetId: string, childId: string, depth = 0, seen = new Set<string>()): boolean => {
    if (seen.has(targetId) || depth > 3) return false;
    seen.add(targetId);
    const child = itemById.get(childId);
    if (!child) return false;
    if (child.parentId === targetId) return true;
    if (childId === targetId && !child.parentId) return true;
    const target = itemById.get(targetId);
    if (!target) return false;
    for (const linkedId of linkedIdsOf(target)) {
      if (isContentLeafOf(linkedId, childId, depth + 1, new Set(seen))) return true;
    }
    return false;
  };
  for (const it of data.items) {
    const group = groupById.get(it.groupId);
    if (!group) return `价目项目「${it.name}」引用了不存在的分组`;
    if (group.gameId !== it.gameId) return `价目项目「${it.name}」的游戏分类与分组不一致`;
    if (it.parentId && !itemIds.has(it.parentId)) return `价目项目「${it.name}」引用了不存在的组合项`;
    if (it.mapId && !itemIds.has(it.mapId)) return `价目项目「${it.name}」引用了不存在的地图`;
    const linkedIds = it.linkedItemIds && it.linkedItemIds.length ? it.linkedItemIds : it.linkedItemId ? [it.linkedItemId] : [];
    const seenLinked = new Set<string>();
    for (const linkedId of linkedIds) {
      if (seenLinked.has(linkedId)) return `价目项目「${it.name}」重复关联了同一个代肝项目`;
      seenLinked.add(linkedId);
      const target = itemById.get(linkedId);
      if (!target) return `价目项目「${it.name}」关联了不存在的代肝项目`;
      if (target.id === it.id) return `价目项目「${it.name}」不能关联自身`;
      if (target.parentId) return `价目项目「${it.name}」关联的代肝项目必须为顶层项目`;
      if (target.gameId !== it.gameId) return `价目项目「${it.name}」关联的代肝项目必须属于同一游戏分类`;
    }
    for (const [qtyItemId, qty] of Object.entries(it.linkedItemQuantities ?? {})) {
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) return `价目项目「${it.name}」的关联数量需为 1–999 的整数`;
      if (!linkedIds.includes(qtyItemId)) return `价目项目「${it.name}」为未关联的项目设置了数量`;
    }
    for (const overrideItemId of Object.keys(it.linkedItemOverrides ?? {})) {
      if (!linkedIds.includes(overrideItemId)) return `价目项目「${it.name}」为未关联的项目设置了自定义价格或单位`;
    }
    for (const [targetId, childIds] of Object.entries(it.linkedItemChildIds ?? {})) {
      if (!linkedIds.includes(targetId)) return `价目项目「${it.name}」为未关联的项目选择了子项目`;
      for (const childId of childIds) {
        if (!isContentLeafOf(targetId, childId)) return `价目项目「${it.name}」选择的子项目不属于关联项目`;
      }
    }
    if (it.tags && it.tags.filter((tag) => tag.type === 'timed').length > 1) {
      return `价目项目「${it.name}」的限时标签重复`;
    }
    if (it.tags && it.tags.filter((tag) => tag.type === 'category').length > 1) {
      return `价目项目「${it.name}」的类型标签重复`;
    }
  }
  for (const o of data.orders) {
    if (o.gameId !== null && !gameIds.has(o.gameId)) return `订单「${o.customerName}」引用了不存在的游戏分类`;
    for (const it of o.items) {
      if (it.priceItemId !== null && !itemIds.has(it.priceItemId)) return `订单「${o.customerName}」的明细引用了不存在的价目项目`;
    }
    if (o.status === 'done' && !o.completedAt) return `订单「${o.customerName}」已完成但缺少完成时间`;
    if (o.status === 'pending' && o.completedAt) return `订单「${o.customerName}」待完成但存在完成时间`;
  }
  return null;
}
