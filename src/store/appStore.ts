import { create } from 'zustand';
import type {
  AppData,
  Cents,
  GameCategory,
  ID,
  LinkedItemOverride,
  Message,
  Order,
  OrderItem,
  Platform,
  PlatformReaderConfig,
  PriceGroup,
  PriceItem,
  PriceItemTag,
  PriceType,
} from '@/data/types';
import { STORAGE_KEY, loadData, saveData, estimateBytes, SIZE_WARN_BYTES } from '@/data/storage';
import { buildSeed, makeDefaultReader } from '@/data/seed';
import {
  nextSort,
  reorderList,
  isNameTaken,
  syncDerivedPrices,
  createsLinkCycle,
  getLinkedItemIds,
  getMaxLinkDepth,
  MAX_LINK_NEST_DEPTH,
  normalizeLinkedItemChildIds,
  normalizeLinkedItemQuantities,
  normalizeLinkedItemOverrides,
} from '@/domain/priceTree';
import { normalizeOrder, validateOrderDraft } from '@/domain/orderCalc';
import { buildBackup, backupFilename, parseBackupText, serializeBackup, validateAppData, type BackupFile } from '@/domain/backup';
import { uid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import { parseReaderTime, type ReaderNotification } from '@/domain/localReader';
import { APP_TITLE_MAX_LENGTH, DEFAULT_APP_TITLE } from '@/data/appInfo';
import { addDaysIso, DEFAULT_HOSTING_DAYS, isHostingOrder, MAX_HOSTING_DAYS, startOfDayIso } from '@/domain/hosting';
import { MAX_PROOF_IMAGES } from '@/lib/imageProof';
import { expireTimedPriceItems, normalizeItemTags } from '@/domain/priceTags';
import { validateAppearance, type AppearancePatch } from '@/domain/appearance';

export type SaveState = 'saved' | 'error';

export interface PlatformInput {
  name: string;
  url: string;
  openMode: Platform['openMode'];
  enabled: boolean;
  note: string;
  presetKey?: Platform['presetKey'];
  reader?: PlatformReaderConfig;
}

export interface MessageInput {
  platformId: string;
  title?: string;
  content?: string;
  sourceUrl?: string;
  receivedAt?: string;
  sourceType?: 'manual' | 'paste';
  pinned?: boolean;
  note?: string;
}

export interface GameInput {
  name: string;
  enabled?: boolean;
  note?: string;
}

export interface GroupInput {
  gameId: string;
  name: string;
  enabled?: boolean;
  note?: string;
}

export interface ItemInput {
  gameId: string;
  groupId: string;
  parentId?: ID | null;
  autoPrice?: 'sum-children' | null;
  mapId?: ID | null;
  linkedItemId?: ID | null;
  linkedItemIds?: ID[];
  linkedItemQuantities?: Record<ID, number>;
  linkedItemOverrides?: Record<ID, LinkedItemOverride>;
  allowLinkedQuantity?: boolean;
  linkedItemChildIds?: Record<ID, ID[]>;
  allowLinkedChildSelection?: boolean;
  name: string;
  priceType: PriceType;
  price: Cents | null;
  minPrice: Cents | null;
  maxPrice: Cents | null;
  unit: string;
  description: string;
  note: string;
  tags?: PriceItemTag[];
  enabled?: boolean;
}

export interface OrderSaveInput {
  customerName: string;
  orderedAt: string;
  gameId: ID | null;
  status?: Order['status'];
  completedAt?: string | null;
  items: OrderItem[];
  rushFee: Cents;
  discount: Cents;
  total: Cents;
  totalOverridden: boolean;
  note: string;
  hostingDays?: number | null;
  hostingStartAt?: string | null;
  hostingEndAt?: string | null;
  account?: string;
  password?: string;
}

export type ActionResult<T = undefined> = { ok: true; id: T } | { ok: false; error: string };

const emptyData = (): AppData => ({
  platforms: [],
  messages: [],
  games: [],
  groups: [],
  items: [],
  orders: [],
  meta: { schemaVersion: 1, lastBackupAt: null },
    settings: { appTitle: DEFAULT_APP_TITLE, bgColor: '', bgImage: '' },
});

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeReaderInput(input: PlatformReaderConfig | undefined, fallbackUrl: string): PlatformReaderConfig {
  if (!input) return makeDefaultReader(fallbackUrl, false);
  return {
    enabled: !!input.enabled,
    listUrl: (input.listUrl ?? '').trim() || fallbackUrl,
    itemSelector: (input.itemSelector ?? '').trim(),
    titleSelector: (input.titleSelector ?? '').trim(),
    contentSelector: (input.contentSelector ?? '').trim(),
    linkSelector: (input.linkSelector ?? '').trim(),
    timeSelector: (input.timeSelector ?? '').trim(),
  };
}

function validateReaderConfig(reader: PlatformReaderConfig): string | null {
  if (!reader.enabled) return null;
  if (!reader.listUrl || !isValidHttpUrl(reader.listUrl)) return '自动读取的通知页地址需以 http:// 或 https:// 开头';
  return null;
}

function validateMapId(
  items: PriceItem[],
  groups: PriceGroup[],
  mapId: ID | null | undefined,
  gameId: string,
): string | null {
  if (!mapId) return null;
  const map = items.find((i) => i.id === mapId);
  if (!map || map.parentId || map.gameId !== gameId) return '所属地图不存在或不属于当前游戏分类';
  const group = groups.find((g) => g.id === map.groupId);
  if (!group || !group.name.includes('地图')) return '所属地图必须来自「地图收集」分组中的大区项目';
  return null;
}

function normalizeLinkedIds(ids: ID[] | null | undefined): ID[] {
  return Array.from(new Set((ids ?? []).filter(Boolean)));
}

function validateLinkedItems(
  items: PriceItem[],
  targetIds: ID[],
  parentId: ID,
  childId: ID | null,
  gameId: string,
): string | null {
  for (const targetId of targetIds) {
    const target = items.find((i) => i.id === targetId);
    if (!target) return '关联的代肝项目不存在';
    if (target.id === parentId) return '子项不能关联当前组合项自身';
    if (childId && target.id === childId) return '子项不能关联自身';
    if (target.parentId) return '只能关联顶层的代肝项目（不能关联子项）';
    if (target.gameId !== gameId) return '只能关联同一游戏分类下的代肝项目';
    if (target.priceType !== 'fixed' && target.priceType !== 'free') return '只能关联固定价、免费或组合项项目';
    if (childId && getLinkedItemIds(target).includes(childId)) return '被关联的项目不能关联已经关联了这个项目的项目';
    if (createsLinkCycle(items, parentId, targetId, childId)) return '关联会形成循环，请选择其他代肝项目';
  }
  return null;
}

function clearRemovedLinks(item: PriceItem, removedIds: Set<ID>, now: string): PriceItem {
  const ids = getLinkedItemIds(item);
  const kept = ids.filter((id) => !removedIds.has(id));
  const qtyMap = item.linkedItemQuantities ?? {};
  const childMap = item.linkedItemChildIds ?? {};
  const qtyChanged = Object.keys(qtyMap).some((id) => !kept.includes(id));
  const nextQty: Record<ID, number> = {};
  for (const id of kept) {
    if (qtyMap[id] !== undefined) nextQty[id] = qtyMap[id];
  }
  const nextChild: Record<ID, ID[]> = {};
  let childChanged = Object.keys(childMap).some((id) => !kept.includes(id));
  for (const id of kept) {
    if (!Object.prototype.hasOwnProperty.call(childMap, id)) continue;
    const filtered = childMap[id].filter((cid) => !removedIds.has(cid));
    if (filtered.length !== childMap[id].length) childChanged = true;
    nextChild[id] = filtered;
  }
  if (kept.length === ids.length && !item.linkedItemId && !qtyChanged && !childChanged) return item;
  return {
    ...item,
    linkedItemIds: kept,
    linkedItemId: null,
    linkedItemQuantities: nextQty,
    linkedItemChildIds: nextChild,
    updatedAt: now,
  };
}

function pickData(s: AppData): AppData {
  return {
    platforms: s.platforms,
    messages: s.messages,
    games: s.games,
    groups: s.groups,
    items: s.items,
    orders: s.orders,
    meta: s.meta,
    settings: s.settings,
  };
}

function messageTitleFrom(title: string | undefined, content: string): string {
  const t = (title ?? '').trim();
  if (t) return t;
  const first = content.split(/\r?\n/).find((l) => l.trim()) ?? '';
  return first.trim().slice(0, 40) || '（无标题）';
}

export interface AppStore extends AppData {
  initialized: boolean;
  loadIssue: { raw: string; error: string } | null;
  saveState: SaveState;
  lastSavedAt: string | null;
  saveError: string | null;
  quotaWarning: boolean;

  init: () => void;
  resetCorrupt: () => boolean;
  retrySave: () => boolean;
  syncFromStorage: () => void;
  setAppTitle: (title: string) => { ok: true } | { ok: false; error: string };
  /** 修改背景颜色 / 背景图片（传空字符串表示恢复默认） */
  setAppearance: (patch: AppearancePatch) => { ok: true } | { ok: false; error: string };

  addPlatform: (input: PlatformInput) => ActionResult<ID>;
  updatePlatform: (id: ID, patch: Partial<PlatformInput>) => ActionResult;
  togglePlatform: (id: ID, enabled: boolean) => void;
  deletePlatform: (id: ID) => void;
  ingestWebMessages: (
    platformId: ID,
    notifications: ReaderNotification[],
  ) => { ok: true; added: number; skipped: number } | { ok: false; error: string };

  addMessage: (input: MessageInput) => ActionResult<ID>;
  updateMessage: (
    id: ID,
    patch: Partial<Pick<Message, 'platformId' | 'title' | 'content' | 'sourceUrl' | 'receivedAt' | 'note' | 'pinned' | 'sourceType' | 'read' | 'handled'>>,
  ) => ActionResult;
  deleteMessage: (id: ID) => void;
  toggleMessagePin: (id: ID) => void;
  setMessageRead: (id: ID, read: boolean) => void;
  setMessageHandled: (id: ID, handled: boolean) => void;

  addGame: (input: GameInput) => ActionResult<ID>;
  updateGame: (id: ID, patch: Partial<GameInput>) => ActionResult;
  toggleGame: (id: ID, enabled: boolean) => void;
  deleteGame: (id: ID) => void;
  moveGame: (id: ID, dir: -1 | 1) => void;

  addGroup: (input: GroupInput) => ActionResult<ID>;
  updateGroup: (id: ID, patch: Partial<GroupInput>) => ActionResult;
  toggleGroup: (id: ID, enabled: boolean) => void;
  deleteGroup: (id: ID) => void;
  moveGroup: (id: ID, dir: -1 | 1) => void;

  addItem: (input: ItemInput) => ActionResult<ID>;
  updateItem: (id: ID, patch: Partial<ItemInput>) => ActionResult;
  toggleItem: (id: ID, enabled: boolean) => void;
  deleteItem: (id: ID) => void;
  moveItem: (id: ID, dir: -1 | 1) => void;
  expireTimedItems: (now?: number) => number;

  createOrder: (input: OrderSaveInput) => ActionResult<ID>;
  updateOrder: (id: ID, input: OrderSaveInput) => ActionResult;
  completeOrder: (id: ID) => void;
  reopenOrder: (id: ID) => void;
  deleteOrder: (id: ID) => void;
  setOrderItemCompleted: (orderId: ID, itemId: ID, completed: boolean) => void;
  addOrderItemProofImages: (
    orderId: ID,
    itemId: ID,
    dataUrls: string[],
  ) => { ok: true; count: number } | { ok: false; error: string };
  removeOrderItemProofImage: (orderId: ID, itemId: ID, index: number) => void;
  confirmHostingDay: (orderId: ID, date: string, dataUrls?: string[]) => { ok: true } | { ok: false; error: string };
  removeHostingDayConfirmation: (orderId: ID, date: string) => void;
  addHostingDayProofImages: (
    orderId: ID,
    date: string,
    dataUrls: string[],
  ) => { ok: true; count: number } | { ok: false; error: string };
  removeHostingDayProofImage: (orderId: ID, date: string, index: number) => void;

  exportBackup: () => { ok: true; filename: string; text: string; file: BackupFile } | { ok: false; error: string };
  importBackupText: (text: string) => { ok: true } | { ok: false; error: string };
  applySyncedData: (data: AppData, savedAt: string) => { ok: true } | { ok: false; error: string };
}

export const useAppStore = create<AppStore>()((set, get) => {
  const commit = (patch: Partial<AppData>): boolean => {
    const state = get();
    const next: AppData = { ...pickData(state), ...patch };
    if (patch.items) next.items = syncDerivedPrices(next.items);
    next.meta = { ...(patch.meta ?? next.meta), pristine: false };
    const res = saveData(next);
    set({
      ...next,
      saveState: res.ok ? 'saved' : 'error',
      lastSavedAt: res.ok ? (res.savedAt ?? nowIso()) : state.lastSavedAt,
      saveError: res.ok ? null : (res.error ?? '保存失败'),
      quotaWarning: res.ok ? !!res.quotaWarning : state.quotaWarning,
    });
    return res.ok;
  };

  const validateOrderInput = (input: OrderSaveInput): { ok: true; order: Omit<Order, 'id' | 'createdAt' | 'updatedAt'> } | { ok: false; error: string } => {
    const state = get();
    const game = input.gameId ? state.games.find((g) => g.id === input.gameId) : undefined;
    if (!game) return { ok: false, error: '请选择游戏分类' };
    const base = {
      customerName: input.customerName.trim(),
      orderedAt: input.orderedAt,
      gameId: game.id,
      gameName: game.name,
      status: input.status ?? ('pending' as const),
      completedAt: input.completedAt ?? null,
      items: input.items,
      rushFee: input.rushFee,
      discount: input.discount,
      total: input.total,
      totalOverridden: input.totalOverridden,
      note: input.note ?? '',
    };
    const err = validateOrderDraft(base);
    if (err) return { ok: false, error: err };
    // 托管类订单：默认从当天开始、按托管天数自动计算结束时间；也可手动指定开始 / 结束时间
    let hostingDays: number | null = null;
    let hostingStartAt: string | null = null;
    let hostingEndAt: string | null = null;
    if (isHostingOrder({ items: input.items })) {
      const days = input.hostingDays ?? DEFAULT_HOSTING_DAYS;
      if (!Number.isInteger(days) || days < 1 || days > MAX_HOSTING_DAYS) {
        return { ok: false, error: `托管天数需为 1–${MAX_HOSTING_DAYS} 的整数` };
      }
      const startAt = input.hostingStartAt ?? startOfDayIso();
      if (Number.isNaN(new Date(startAt).getTime())) return { ok: false, error: '请选择有效的托管开始时间' };
      const endAt = input.hostingEndAt ?? addDaysIso(startAt, days);
      if (Number.isNaN(new Date(endAt).getTime())) return { ok: false, error: '请选择有效的托管结束时间' };
      if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
        return { ok: false, error: '托管结束时间需晚于开始时间' };
      }
      hostingDays = days;
      hostingStartAt = startAt;
      hostingEndAt = endAt;
    }
    const normalized = normalizeOrder({
      ...base,
      itemsTotal: 0,
      id: 'tmp',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    return {
      ok: true,
      order: {
        customerName: normalized.customerName,
        orderedAt: normalized.orderedAt,
        gameId: normalized.gameId,
        gameName: normalized.gameName,
        status: normalized.status,
        completedAt: normalized.completedAt,
        items: normalized.items,
        itemsTotal: normalized.itemsTotal,
        rushFee: normalized.rushFee,
        discount: normalized.discount,
        total: normalized.total,
        totalOverridden: normalized.totalOverridden,
        note: normalized.note,
        hostingDays,
        hostingStartAt,
        hostingEndAt,
        account: (input.account ?? '').trim(),
        password: input.password ?? '',
      },
    };
  };

  return {
    ...emptyData(),
    initialized: false,
    loadIssue: null,
    saveState: 'saved',
    lastSavedAt: null,
    saveError: null,
    quotaWarning: false,

    init: () => {
      if (get().initialized) return;
      const result = loadData();
      if (result.kind === 'empty') {
        const data = buildSeed();
        const res = saveData(data);
        set({
          ...data,
          initialized: true,
          loadIssue: null,
          saveState: res.ok ? 'saved' : 'error',
          lastSavedAt: res.ok ? (res.savedAt ?? nowIso()) : null,
          saveError: res.ok ? null : (res.error ?? '保存失败'),
          quotaWarning: res.ok ? !!res.quotaWarning : false,
        });
        return;
      }
      if (result.kind === 'ok') {
        set({
          ...result.data,
          initialized: true,
          loadIssue: null,
          saveState: 'saved',
          lastSavedAt: nowIso(),
          saveError: null,
          quotaWarning: estimateBytes(result.data) > SIZE_WARN_BYTES,
        });
        return;
      }
      set({
        ...emptyData(),
        initialized: true,
        loadIssue: { raw: result.raw, error: result.error },
        saveState: 'error',
        saveError: result.error,
      });
    },

    resetCorrupt: () => {
      const data = buildSeed();
      const res = saveData(data);
      if (!res.ok) {
        set({ saveState: 'error', saveError: res.error ?? '保存失败', lastSavedAt: get().lastSavedAt });
        return false;
      }
      set({
        ...data,
        loadIssue: null,
        saveState: 'saved',
        lastSavedAt: res.savedAt ?? nowIso(),
        saveError: null,
        quotaWarning: !!res.quotaWarning,
      });
      return true;
    },

    retrySave: () => {
      const state = get();
      const res = saveData(pickData(state));
      set({
        saveState: res.ok ? 'saved' : 'error',
        lastSavedAt: res.ok ? (res.savedAt ?? nowIso()) : state.lastSavedAt,
        saveError: res.ok ? null : (res.error ?? '保存失败'),
        quotaWarning: res.ok ? !!res.quotaWarning : state.quotaWarning,
      });
      return res.ok;
    },

    syncFromStorage: () => {
      if (get().loadIssue) return;
      const result = loadData();
      if (result.kind === 'ok') {
        set({
          ...result.data,
          saveState: 'saved',
          lastSavedAt: nowIso(),
          saveError: null,
          quotaWarning: estimateBytes(result.data) > SIZE_WARN_BYTES,
        });
      }
    },

    setAppTitle: (title) => {
      const trimmed = title.trim();
      if (!trimmed) return { ok: false, error: '项目标题不能为空' };
      if (trimmed.length > APP_TITLE_MAX_LENGTH) return { ok: false, error: `项目标题不能超过 ${APP_TITLE_MAX_LENGTH} 个字符` };
      const state = get();
      if (state.settings.appTitle === trimmed) return { ok: true };
      commit({ settings: { ...state.settings, appTitle: trimmed } });
      return { ok: true };
    },

    setAppearance: (patch) => {
      const state = get();
      const nextColor = (patch.bgColor !== undefined ? patch.bgColor : state.settings.bgColor ?? '').trim();
      const nextImage = patch.bgImage !== undefined ? patch.bgImage : state.settings.bgImage ?? '';
      const err = validateAppearance({ bgColor: nextColor, bgImage: nextImage });
      if (err) return { ok: false, error: err };
      const bgColor = nextColor ? nextColor.toLowerCase() : '';
      const bgImage = nextImage || '';
      if ((state.settings.bgColor ?? '') === bgColor && (state.settings.bgImage ?? '') === bgImage) return { ok: true };
      commit({ settings: { ...state.settings, bgColor, bgImage } });
      return { ok: true };
    },

    // ---------- Platforms ----------
    addPlatform: (input) => {
      const state = get();
      const name = input.name.trim();
      if (!name) return { ok: false, error: '请填写平台名称' };
      if (isNameTaken(state.platforms, name)) return { ok: false, error: '已存在同名平台' };
      const url = input.url.trim();
      if (input.openMode !== 'manual' && !isValidHttpUrl(url)) return { ok: false, error: '请填写以 http:// 或 https:// 开头的有效网页地址' };
      if (url && !isValidHttpUrl(url)) return { ok: false, error: '网页地址需以 http:// 或 https:// 开头' };
      const reader = normalizeReaderInput(input.reader, url);
      const readerErr = validateReaderConfig(reader);
      if (readerErr) return { ok: false, error: readerErr };
      const now = nowIso();
      const platform: Platform = {
        id: uid(),
        name,
        url,
        openMode: input.openMode,
        enabled: input.enabled,
        note: input.note.trim(),
        presetKey: input.presetKey,
        reader,
        createdAt: now,
        updatedAt: now,
      };
      commit({ platforms: [...state.platforms, platform] });
      return { ok: true, id: platform.id };
    },

    updatePlatform: (id, patch) => {
      const state = get();
      const current = state.platforms.find((p) => p.id === id);
      if (!current) return { ok: false, error: '平台不存在' };
      const next: Platform = {
        ...current,
        ...patch,
        name: patch.name !== undefined ? patch.name.trim() : current.name,
        url: patch.url !== undefined ? patch.url.trim() : current.url,
        note: patch.note !== undefined ? patch.note.trim() : current.note,
        updatedAt: nowIso(),
      };
      if (!next.name) return { ok: false, error: '请填写平台名称' };
      if (isNameTaken(state.platforms, next.name, id)) return { ok: false, error: '已存在同名平台' };
      if (next.openMode !== 'manual' && !isValidHttpUrl(next.url)) return { ok: false, error: '请填写以 http:// 或 https:// 开头的有效网页地址' };
      if (next.url && !isValidHttpUrl(next.url)) return { ok: false, error: '网页地址需以 http:// 或 https:// 开头' };
      next.reader = patch.reader !== undefined ? normalizeReaderInput(patch.reader, next.url) : (current.reader ?? makeDefaultReader(next.url, false));
      const readerErr = validateReaderConfig(next.reader);
      if (readerErr) return { ok: false, error: readerErr };
      commit({ platforms: state.platforms.map((p) => (p.id === id ? next : p)) });
      return { ok: true, id: undefined };
    },

    togglePlatform: (id, enabled) => {
      const state = get();
      commit({
        platforms: state.platforms.map((p) => (p.id === id ? { ...p, enabled, updatedAt: nowIso() } : p)),
      });
    },

    deletePlatform: (id) => {
      const state = get();
      const platform = state.platforms.find((p) => p.id === id);
      if (!platform) return;
      const now = nowIso();
      commit({
        platforms: state.platforms.filter((p) => p.id !== id),
        messages: state.messages.map((m) =>
          m.platformId === id ? { ...m, platformId: null, platformNameSnapshot: platform.name, updatedAt: now } : m,
        ),
      });
    },

    ingestWebMessages: (platformId, notifications) => {
      const state = get();
      const platform = state.platforms.find((p) => p.id === platformId);
      if (!platform) return { ok: false, error: '平台不存在，无法写入网页读取的消息' };
      const keyOf = (sourceUrl: string, title: string, content: string) => `${sourceUrl.trim()}|${title.trim()}|${content.trim()}`;
      const existing = new Set(
        state.messages.filter((m) => m.platformId === platformId).map((m) => keyOf(m.sourceUrl, m.title, m.content)),
      );
      const now = nowIso();
      const added: Message[] = [];
      let skipped = 0;
      for (const n of notifications) {
        let title = (n.title ?? '').trim();
        let content = (n.content ?? '').trim();
        if (!title && !content) continue;
        if (!title) title = messageTitleFrom('', content);
        if (!content) content = title;
        const sourceUrl = (n.sourceUrl ?? '').trim();
        const key = keyOf(sourceUrl, title, content);
        if (existing.has(key)) {
          skipped += 1;
          continue;
        }
        existing.add(key);
        added.push({
          id: uid(),
          platformId: platform.id,
          platformNameSnapshot: platform.name,
          title,
          content,
          sourceUrl,
          receivedAt: parseReaderTime(n.timeText, now),
          read: false,
          handled: false,
          pinned: false,
          sourceType: 'web',
          note: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      if (added.length > 0) commit({ messages: [...state.messages, ...added] });
      return { ok: true, added: added.length, skipped };
    },

    // ---------- Messages ----------
    addMessage: (input) => {
      const state = get();
      const platform = state.platforms.find((p) => p.id === input.platformId);
      if (!platform) return { ok: false, error: '请选择所属平台（如无平台，请先添加平台）' };
      const title = (input.title ?? '').trim();
      const content = (input.content ?? '').trim();
      if (!title && !content) return { ok: false, error: '请填写标题或内容' };
      const receivedAt = input.receivedAt ?? nowIso();
      if (Number.isNaN(new Date(receivedAt).getTime())) return { ok: false, error: '接收时间格式不正确' };
      const now = nowIso();
      const message: Message = {
        id: uid(),
        platformId: platform.id,
        platformNameSnapshot: platform.name,
        title: messageTitleFrom(title, content),
        content,
        sourceUrl: (input.sourceUrl ?? '').trim(),
        receivedAt,
        read: false,
        handled: false,
        pinned: !!input.pinned,
        sourceType: input.sourceType ?? 'manual',
        note: (input.note ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      commit({ messages: [...state.messages, message] });
      return { ok: true, id: message.id };
    },

    updateMessage: (id, patch) => {
      const state = get();
      const current = state.messages.find((m) => m.id === id);
      if (!current) return { ok: false, error: '消息不存在' };
      const next: Message = { ...current, ...patch, updatedAt: nowIso() };
      if (patch.platformId !== undefined) {
        const platform = state.platforms.find((p) => p.id === patch.platformId);
        if (!platform) return { ok: false, error: '所属平台不存在' };
        next.platformId = platform.id;
        next.platformNameSnapshot = platform.name;
      }
      if (patch.title !== undefined) next.title = patch.title.trim();
      if (patch.content !== undefined) next.content = patch.content.trim();
      if (patch.note !== undefined) next.note = patch.note.trim();
      if (patch.sourceUrl !== undefined) next.sourceUrl = patch.sourceUrl.trim();
      if (!next.title && !next.content) return { ok: false, error: '请填写标题或内容' };
      if (!next.title) next.title = messageTitleFrom('', next.content);
      if (patch.receivedAt !== undefined && Number.isNaN(new Date(patch.receivedAt).getTime())) {
        return { ok: false, error: '接收时间格式不正确' };
      }
      commit({ messages: state.messages.map((m) => (m.id === id ? next : m)) });
      return { ok: true, id: undefined };
    },

    deleteMessage: (id) => {
      const state = get();
      commit({ messages: state.messages.filter((m) => m.id !== id) });
    },

    toggleMessagePin: (id) => {
      const state = get();
      commit({
        messages: state.messages.map((m) => (m.id === id ? { ...m, pinned: !m.pinned, updatedAt: nowIso() } : m)),
      });
    },

    setMessageRead: (id, read) => {
      const state = get();
      commit({ messages: state.messages.map((m) => (m.id === id ? { ...m, read, updatedAt: nowIso() } : m)) });
    },

    setMessageHandled: (id, handled) => {
      const state = get();
      commit({ messages: state.messages.map((m) => (m.id === id ? { ...m, handled, updatedAt: nowIso() } : m)) });
    },

    // ---------- Games ----------
    addGame: (input) => {
      const state = get();
      const name = input.name.trim();
      if (!name) return { ok: false, error: '请填写游戏名称' };
      if (isNameTaken(state.games, name)) return { ok: false, error: '已存在同名游戏分类' };
      const now = nowIso();
      const game: GameCategory = {
        id: uid(),
        name,
        sort: nextSort(state.games),
        enabled: input.enabled ?? true,
        note: (input.note ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      commit({ games: [...state.games, game] });
      return { ok: true, id: game.id };
    },

    updateGame: (id, patch) => {
      const state = get();
      const current = state.games.find((g) => g.id === id);
      if (!current) return { ok: false, error: '游戏分类不存在' };
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) return { ok: false, error: '请填写游戏名称' };
      if (patch.name !== undefined && isNameTaken(state.games, name, id)) return { ok: false, error: '已存在同名游戏分类' };
      const next: GameCategory = {
        ...current,
        ...patch,
        name,
        note: patch.note !== undefined ? patch.note.trim() : current.note,
        updatedAt: nowIso(),
      };
      commit({ games: state.games.map((g) => (g.id === id ? next : g)) });
      return { ok: true, id: undefined };
    },

    toggleGame: (id, enabled) => {
      const state = get();
      commit({ games: state.games.map((g) => (g.id === id ? { ...g, enabled, updatedAt: nowIso() } : g)) });
    },

    deleteGame: (id) => {
      const state = get();
      if (!state.games.some((g) => g.id === id)) return;
      const removedItemIds = new Set(state.items.filter((i) => i.gameId === id).map((i) => i.id));
      const now = nowIso();
      commit({
        games: state.games.filter((g) => g.id !== id),
        groups: state.groups.filter((g) => g.gameId !== id),
        items: state.items
          .filter((i) => i.gameId !== id)
          .map((i) => clearRemovedLinks(i, removedItemIds, now)),
        orders: state.orders.map((o) => {
          const items = o.items.map((it) =>
            it.priceItemId && removedItemIds.has(it.priceItemId) ? { ...it, priceItemId: null } : it,
          );
          return o.gameId === id || items.some((it, i) => it !== o.items[i])
            ? { ...o, gameId: o.gameId === id ? null : o.gameId, items, updatedAt: now }
            : o;
        }),
      });
    },

    moveGame: (id, dir) => {
      const state = get();
      const reordered = reorderList(state.games, id, dir);
      const map = new Map(reordered.map((g) => [g.id, g.sort]));
      commit({ games: state.games.map((g) => ({ ...g, sort: map.get(g.id) ?? g.sort })) });
    },

    // ---------- Groups ----------
    addGroup: (input) => {
      const state = get();
      const name = input.name.trim();
      if (!state.games.some((g) => g.id === input.gameId)) return { ok: false, error: '所属游戏分类不存在' };
      if (!name) return { ok: false, error: '请填写分组名称' };
      const siblings = state.groups.filter((g) => g.gameId === input.gameId);
      if (isNameTaken(siblings, name)) return { ok: false, error: '该游戏下已存在同名分组' };
      const now = nowIso();
      const group: PriceGroup = {
        id: uid(),
        gameId: input.gameId,
        name,
        sort: nextSort(siblings),
        enabled: input.enabled ?? true,
        note: (input.note ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      commit({ groups: [...state.groups, group] });
      return { ok: true, id: group.id };
    },

    updateGroup: (id, patch) => {
      const state = get();
      const current = state.groups.find((g) => g.id === id);
      if (!current) return { ok: false, error: '分组不存在' };
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) return { ok: false, error: '请填写分组名称' };
      const siblings = state.groups.filter((g) => g.gameId === current.gameId);
      if (patch.name !== undefined && isNameTaken(siblings, name, id)) return { ok: false, error: '该游戏下已存在同名分组' };
      const next: PriceGroup = {
        ...current,
        ...patch,
        name,
        note: patch.note !== undefined ? patch.note.trim() : current.note,
        updatedAt: nowIso(),
      };
      commit({ groups: state.groups.map((g) => (g.id === id ? next : g)) });
      return { ok: true, id: undefined };
    },

    toggleGroup: (id, enabled) => {
      const state = get();
      commit({ groups: state.groups.map((g) => (g.id === id ? { ...g, enabled, updatedAt: nowIso() } : g)) });
    },

    deleteGroup: (id) => {
      const state = get();
      if (!state.groups.some((g) => g.id === id)) return;
      const removedItemIds = new Set(state.items.filter((i) => i.groupId === id).map((i) => i.id));
      const now = nowIso();
      commit({
        groups: state.groups.filter((g) => g.id !== id),
        items: state.items
          .filter((i) => i.groupId !== id)
          .map((i) => {
            let next = i;
            if (i.mapId && removedItemIds.has(i.mapId)) next = { ...next, mapId: null, updatedAt: now };
            return clearRemovedLinks(next, removedItemIds, now);
          }),
        orders: state.orders.map((o) => {
          let changed = false;
          const items = o.items.map((it) => {
            if (it.priceItemId && removedItemIds.has(it.priceItemId)) {
              changed = true;
              return { ...it, priceItemId: null };
            }
            return it;
          });
          return changed ? { ...o, items, updatedAt: now } : o;
        }),
      });
    },

    moveGroup: (id, dir) => {
      const state = get();
      const current = state.groups.find((g) => g.id === id);
      if (!current) return;
      const siblings = state.groups.filter((g) => g.gameId === current.gameId);
      const reordered = reorderList(siblings, id, dir);
      const map = new Map(reordered.map((g) => [g.id, g.sort]));
      commit({ groups: state.groups.map((g) => (map.has(g.id) ? { ...g, sort: map.get(g.id)! } : g)) });
    },

    // ---------- Items ----------
    addItem: (input) => {
      const state = get();
      const name = input.name.trim();
      if (!name) return { ok: false, error: '请填写项目名称' };
      const group = state.groups.find((g) => g.id === input.groupId);
      if (!group || group.gameId !== input.gameId) return { ok: false, error: '所属分组不存在' };
      if (!state.games.some((g) => g.id === input.gameId)) return { ok: false, error: '所属游戏分类不存在' };
      const parentId = input.parentId ?? null;
      let parent: PriceItem | undefined;
      if (parentId) {
        parent = state.items.find((i) => i.id === parentId);
        if (!parent) return { ok: false, error: '所属组合项不存在' };
        if (parent.parentId) return { ok: false, error: '组合项下不能再添加子项（仅支持一级子项）' };
        if (parent.gameId !== input.gameId || parent.groupId !== input.groupId) return { ok: false, error: '所属组合项必须与子项在同一分组' };
        if (parent.priceType !== 'fixed' && parent.autoPrice !== 'sum-children') return { ok: false, error: '仅固定价 / 组合项可以添加子项' };
      }
      const rawLinkedIds =
        input.linkedItemIds !== undefined
          ? (input.linkedItemIds ?? [])
          : input.linkedItemId
            ? [input.linkedItemId]
            : [];
      const linkedItemIds = normalizeLinkedIds(rawLinkedIds);
      if (linkedItemIds.length > 0) {
        if (getMaxLinkDepth(state.items, { id: '__new__', linkedIds: linkedItemIds }) > MAX_LINK_NEST_DEPTH) {
          return { ok: false, error: '关联嵌套最多支持 3 层' };
        }
        const linkErr = validateLinkedItems(state.items, linkedItemIds, parentId ?? '', null, input.gameId);
        if (linkErr) return { ok: false, error: linkErr };
      }
      const linkedItemQuantities = linkedItemIds.length
        ? normalizeLinkedItemQuantities(linkedItemIds, input.linkedItemQuantities, state.items)
        : {};
      const linkedItemChildIds = linkedItemIds.length
        ? normalizeLinkedItemChildIds(linkedItemIds, input.linkedItemChildIds, state.items)
        : {};
      const linkedItemOverrides = linkedItemIds.length
        ? normalizeLinkedItemOverrides(linkedItemIds, input.linkedItemOverrides)
        : {};
      const siblings = state.items.filter((i) => i.groupId === input.groupId && (i.parentId ?? null) === parentId);
      if (isNameTaken(siblings, name)) return { ok: false, error: '该分组下已存在同名项目' };
      const mapId = input.mapId ?? null;
      const mapErr = validateMapId(state.items, state.groups, mapId, input.gameId);
      if (mapErr) return { ok: false, error: mapErr };
      const autoPrice = !parentId && input.autoPrice === 'sum-children' ? ('sum-children' as const) : null;
      let priceCheck: { ok: true; price: number | null; minPrice: number | null; maxPrice: number | null } | { ok: false; error: string };
      if (autoPrice === 'sum-children') {
        priceCheck = { ok: true, price: 0, minPrice: null, maxPrice: null };
      } else if (linkedItemIds.length > 0) {
        priceCheck = { ok: true, price: 0, minPrice: null, maxPrice: null };
      } else {
        if (parentId && input.priceType === 'range') return { ok: false, error: '子项仅支持固定价或免费，不支持范围价' };
        priceCheck = normalizePriceFields(input);
        if (!priceCheck.ok) return { ok: false, error: priceCheck.error };
      }
      const now = nowIso();
      const item: PriceItem = {
        id: uid(),
        gameId: input.gameId,
        groupId: input.groupId,
        parentId,
        autoPrice,
        mapId,
        linkedItemId: null,
        linkedItemIds,
        linkedItemQuantities,
        linkedItemOverrides,
        allowLinkedQuantity: !parentId && !!input.allowLinkedQuantity,
        linkedItemChildIds,
        allowLinkedChildSelection: !parentId && !!input.allowLinkedChildSelection,
        name,
        priceType: autoPrice === 'sum-children' || linkedItemIds.length > 0 ? 'fixed' : input.priceType,
        price: priceCheck.price,
        minPrice: priceCheck.minPrice,
        maxPrice: priceCheck.maxPrice,
        unit: input.unit.trim(),
        description: input.description.trim(),
        note: input.note.trim(),
        tags: normalizeItemTags(input.tags),
        enabled: input.enabled ?? true,
        sort: nextSort(siblings),
        createdAt: now,
        updatedAt: now,
      };
      let nextItems = [...state.items, item];
      if (parent) {
        nextItems = nextItems.map((i) => (i.id === parentId ? { ...i, autoPrice: 'sum-children' as const, priceType: 'fixed' as const, minPrice: null, maxPrice: null } : i));
      }
      commit({ items: nextItems });
      return { ok: true, id: item.id };
    },

    updateItem: (id, patch) => {
      const state = get();
      const current = state.items.find((i) => i.id === id);
      if (!current) return { ok: false, error: '价目项目不存在' };
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) return { ok: false, error: '请填写项目名称' };
      const groupId = patch.groupId ?? current.groupId;
      const group = state.groups.find((g) => g.id === groupId);
      if (!group) return { ok: false, error: '所属分组不存在' };
      const gameId = patch.gameId ?? group.gameId;
      if (gameId !== group.gameId) return { ok: false, error: '分组不属于所选游戏分类' };
      const children = state.items.filter((i) => i.parentId === id);
      const hasChildren = children.length > 0;
      const currentParentId = current.parentId ?? null;
      const parentId = patch.parentId !== undefined ? patch.parentId : currentParentId;
      if (parentId === id) return { ok: false, error: '项目不能作为自己的子项' };
      if ((hasChildren || currentParentId) && (groupId !== current.groupId || gameId !== current.gameId)) {
        return { ok: false, error: '带有子项或作为子项的项目不能移动到其他分组' };
      }
      let parent: PriceItem | undefined;
      if (parentId) {
        parent = state.items.find((i) => i.id === parentId);
        if (!parent) return { ok: false, error: '所属组合项不存在' };
        if (parent.parentId) return { ok: false, error: '组合项下不能再添加子项（仅支持一级子项）' };
        if (parent.gameId !== gameId || parent.groupId !== groupId) return { ok: false, error: '所属组合项必须与子项在同一分组' };
        if (hasChildren) return { ok: false, error: '组合项本身不能再作为其他项目的子项' };
      }
      let rawLinkedIds: ID[];
      if (patch.linkedItemIds !== undefined) rawLinkedIds = patch.linkedItemIds ?? [];
      else if (patch.linkedItemId !== undefined) rawLinkedIds = patch.linkedItemId ? [patch.linkedItemId] : [];
      else rawLinkedIds = getLinkedItemIds(current);
      const linkedItemIds = normalizeLinkedIds(rawLinkedIds);
      if (linkedItemIds.length > 0) {
        if (getMaxLinkDepth(state.items, { id, linkedIds: linkedItemIds }) > MAX_LINK_NEST_DEPTH) {
          return { ok: false, error: '关联嵌套最多支持 3 层' };
        }
        const linkErr = validateLinkedItems(state.items, linkedItemIds, parentId ?? '', id, gameId);
        if (linkErr) return { ok: false, error: linkErr };
      }
      const rawQuantities = patch.linkedItemQuantities !== undefined ? patch.linkedItemQuantities : (current.linkedItemQuantities ?? {});
      const linkedItemQuantities = linkedItemIds.length
        ? normalizeLinkedItemQuantities(linkedItemIds, rawQuantities, state.items)
        : {};
      const rawChildSelections =
        patch.linkedItemChildIds !== undefined ? patch.linkedItemChildIds : (current.linkedItemChildIds ?? {});
      const linkedItemChildIds = linkedItemIds.length
        ? normalizeLinkedItemChildIds(linkedItemIds, rawChildSelections, state.items)
        : {};
      const rawOverrides =
        patch.linkedItemOverrides !== undefined ? patch.linkedItemOverrides : (current.linkedItemOverrides ?? {});
      const linkedItemOverrides = linkedItemIds.length
        ? normalizeLinkedItemOverrides(linkedItemIds, rawOverrides)
        : {};
      const siblings = state.items.filter((i) => i.groupId === groupId && (i.parentId ?? null) === parentId && i.id !== id);
      if (patch.name !== undefined && isNameTaken(siblings, name)) return { ok: false, error: '该分组下已存在同名项目' };
      const mapId = patch.mapId !== undefined ? patch.mapId : (current.mapId ?? null);
      const mapErr = validateMapId(state.items, state.groups, mapId, gameId);
      if (mapErr) return { ok: false, error: mapErr };
      let autoPrice: 'sum-children' | null =
        patch.autoPrice !== undefined ? patch.autoPrice : hasChildren || current.autoPrice === 'sum-children' ? 'sum-children' : null;
      if (hasChildren && autoPrice !== 'sum-children') {
        return { ok: false, error: '该项目下已有子项，价格需由子项合计，不能关闭子项合计' };
      }
      if (parentId) autoPrice = null;
      const merged = {
        priceType: patch.priceType ?? current.priceType,
        price: patch.price !== undefined ? patch.price : current.price,
        minPrice: patch.minPrice !== undefined ? patch.minPrice : current.minPrice,
        maxPrice: patch.maxPrice !== undefined ? patch.maxPrice : current.maxPrice,
      };
      let priceCheck: { ok: true; price: number | null; minPrice: number | null; maxPrice: number | null } | { ok: false; error: string };
      if (autoPrice === 'sum-children') {
        priceCheck = { ok: true, price: 0, minPrice: null, maxPrice: null };
      } else if (linkedItemIds.length > 0) {
        priceCheck = { ok: true, price: 0, minPrice: null, maxPrice: null };
      } else {
        if (parentId && merged.priceType === 'range') return { ok: false, error: '子项仅支持固定价或免费，不支持范围价' };
        priceCheck = normalizePriceFields(merged);
        if (!priceCheck.ok) return { ok: false, error: priceCheck.error };
      }
      const next: PriceItem = {
        ...current,
        ...patch,
        gameId,
        groupId,
        parentId,
        autoPrice,
        mapId,
        linkedItemId: null,
        linkedItemIds,
        linkedItemQuantities,
        linkedItemOverrides,
        allowLinkedQuantity:
          patch.allowLinkedQuantity !== undefined ? patch.allowLinkedQuantity : (current.allowLinkedQuantity ?? false),
        linkedItemChildIds,
        allowLinkedChildSelection:
          patch.allowLinkedChildSelection !== undefined
            ? patch.allowLinkedChildSelection
            : (current.allowLinkedChildSelection ?? false),
        name,
        priceType: autoPrice === 'sum-children' || linkedItemIds.length > 0 ? 'fixed' : merged.priceType,
        price: priceCheck.price,
        minPrice: priceCheck.minPrice,
        maxPrice: priceCheck.maxPrice,
        unit: patch.unit !== undefined ? patch.unit.trim() : current.unit,
        description: patch.description !== undefined ? patch.description.trim() : current.description,
        note: patch.note !== undefined ? patch.note.trim() : current.note,
        tags: normalizeItemTags(patch.tags !== undefined ? patch.tags : current.tags),
        updatedAt: nowIso(),
      };
      const moved = groupId !== current.groupId || parentId !== currentParentId;
      next.sort = moved ? nextSort(siblings) : current.sort;
      let nextItems = state.items.map((i) => (i.id === id ? next : i));
      if (parent) {
        nextItems = nextItems.map((i) => (i.id === parentId ? { ...i, autoPrice: 'sum-children' as const, priceType: 'fixed' as const, minPrice: null, maxPrice: null } : i));
      }
      const clearQuantity = patch.allowLinkedQuantity === false && current.allowLinkedQuantity;
      const clearChildSelection = patch.allowLinkedChildSelection === false && current.allowLinkedChildSelection;
      if (clearQuantity || clearChildSelection) {
        nextItems = nextItems.map((i) => {
          let changed = false;
          let nextQty = i.linkedItemQuantities;
          let nextChild = i.linkedItemChildIds;
          if (clearQuantity && nextQty && nextQty[id] !== undefined) {
            nextQty = { ...nextQty };
            delete nextQty[id];
            changed = true;
          }
          if (clearChildSelection && nextChild && nextChild[id] !== undefined) {
            nextChild = { ...nextChild };
            delete nextChild[id];
            changed = true;
          }
          return changed ? { ...i, linkedItemQuantities: nextQty, linkedItemChildIds: nextChild, updatedAt: nowIso() } : i;
        });
      }
      commit({ items: nextItems });
      return { ok: true, id: undefined };
    },

    toggleItem: (id, enabled) => {
      const state = get();
      commit({ items: state.items.map((i) => (i.id === id ? { ...i, enabled, updatedAt: nowIso() } : i)) });
    },

    expireTimedItems: (now = Date.now()) => {
      const state = get();
      const res = expireTimedPriceItems(state.items, now);
      if (!res.changed) return 0;
      commit({ items: res.items });
      return res.newlyExpiredIds.length;
    },

    deleteItem: (id) => {
      const state = get();
      if (!state.items.some((i) => i.id === id)) return;
      const removedIds = new Set([id, ...state.items.filter((i) => i.parentId === id).map((i) => i.id)]);
      const now = nowIso();
      commit({
        items: state.items
          .filter((i) => !removedIds.has(i.id))
          .map((i) => {
            let next = i;
            if (i.mapId && removedIds.has(i.mapId)) next = { ...next, mapId: null, updatedAt: now };
            return clearRemovedLinks(next, removedIds, now);
          }),
        orders: state.orders.map((o) => {
          let changed = false;
          const items = o.items.map((it) => {
            if (it.priceItemId && removedIds.has(it.priceItemId)) {
              changed = true;
              return { ...it, priceItemId: null };
            }
            return it;
          });
          return changed ? { ...o, items, updatedAt: now } : o;
        }),
      });
    },

    moveItem: (id, dir) => {
      const state = get();
      const current = state.items.find((i) => i.id === id);
      if (!current) return;
      const siblings = state.items.filter((i) => i.groupId === current.groupId && (i.parentId ?? null) === (current.parentId ?? null));
      const reordered = reorderList(siblings, id, dir);
      const map = new Map(reordered.map((i) => [i.id, i.sort]));
      commit({ items: state.items.map((i) => (map.has(i.id) ? { ...i, sort: map.get(i.id)! } : i)) });
    },

    // ---------- Orders ----------
    createOrder: (input) => {
      const state = get();
      const checked = validateOrderInput(input);
      if (!checked.ok) return { ok: false, error: checked.error };
      const now = nowIso();
      const order: Order = { ...checked.order, id: uid(), createdAt: now, updatedAt: now } as Order;
      commit({ orders: [...state.orders, order] });
      return { ok: true, id: order.id };
    },

    updateOrder: (id, input) => {
      const state = get();
      const current = state.orders.find((o) => o.id === id);
      if (!current) return { ok: false, error: '订单不存在' };
      const checked = validateOrderInput({
        ...input,
        status: input.status ?? current.status,
        completedAt: input.completedAt !== undefined ? input.completedAt : current.completedAt,
      });
      if (!checked.ok) return { ok: false, error: checked.error };
      const next: Order = {
        ...current,
        ...checked.order,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: nowIso(),
      } as Order;
      commit({ orders: state.orders.map((o) => (o.id === id ? next : o)) });
      return { ok: true, id: undefined };
    },

    completeOrder: (id) => {
      const state = get();
      const now = nowIso();
      commit({
        // 订单完成后自动清除已保存的客户账号与密码，避免凭据长期留在本机/备份中
        orders: state.orders.map((o) =>
          o.id === id ? { ...o, status: 'done', completedAt: now, account: '', password: '', updatedAt: now } : o,
        ),
      });
    },

    reopenOrder: (id) => {
      const state = get();
      commit({
        orders: state.orders.map((o) => (o.id === id ? { ...o, status: 'pending', completedAt: null, updatedAt: nowIso() } : o)),
      });
    },

    deleteOrder: (id) => {
      const state = get();
      commit({ orders: state.orders.filter((o) => o.id !== id) });
    },

    setOrderItemCompleted: (orderId, itemId, completed) => {
      const state = get();
      const now = nowIso();
      let found = false;
      const orders = state.orders.map((o) => {
        if (o.id !== orderId) return o;
        const items = o.items.map((it) => {
          if (it.id !== itemId) return it;
          found = true;
          return {
            ...it,
            completed,
            completedAt: completed ? now : null,
            proofImages: it.proofImages ?? [],
          };
        });
        return { ...o, items, updatedAt: now };
      });
      if (!found) return;
      commit({ orders });
    },

    addOrderItemProofImages: (orderId, itemId, dataUrls) => {
      const clean = (dataUrls || []).filter((u) => typeof u === 'string' && u.startsWith('data:image/'));
      if (clean.length === 0) return { ok: false, error: '没有有效的图片凭证' };
      const state = get();
      const order = state.orders.find((o) => o.id === orderId);
      const item = order?.items.find((it) => it.id === itemId);
      if (!order || !item) return { ok: false, error: '订单项目不存在' };
      const existing = item.proofImages ?? [];
      if (existing.length + clean.length > MAX_PROOF_IMAGES) {
        return { ok: false, error: `每个项目最多保存 ${MAX_PROOF_IMAGES} 张完成凭证` };
      }
      const nextImages = [...existing, ...clean];
      const now = nowIso();
      commit({
        orders: state.orders.map((o) =>
          o.id !== orderId
            ? o
            : {
                ...o,
                items: o.items.map((it) => (it.id === itemId ? { ...it, proofImages: nextImages } : it)),
                updatedAt: now,
              },
        ),
      });
      return { ok: true, count: nextImages.length };
    },

    removeOrderItemProofImage: (orderId, itemId, index) => {
      const state = get();
      commit({
        orders: state.orders.map((o) =>
          o.id !== orderId
            ? o
            : {
                ...o,
                items: o.items.map((it) =>
                  it.id === itemId
                    ? { ...it, proofImages: (it.proofImages ?? []).filter((_, i) => i !== index) }
                    : it,
                ),
                updatedAt: nowIso(),
              },
        ),
      });
    },

    confirmHostingDay: (orderId, date, dataUrls = []) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '日期格式无效' };
      const clean = (dataUrls || []).filter((u) => typeof u === 'string' && u.startsWith('data:image/'));
      if (clean.length > MAX_PROOF_IMAGES) return { ok: false, error: `每天最多保存 ${MAX_PROOF_IMAGES} 张完成凭证` };
      const state = get();
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, error: '订单不存在' };
      if (!isHostingOrder(order)) return { ok: false, error: '非托管订单不支持每日托管确认' };
      const logs = order.hostingLogs ?? [];
      if (logs.some((l) => l.date === date)) return { ok: false, error: '当天托管任务已确认完成' };
      const nextLogs = [...logs, { date, confirmedAt: nowIso(), images: clean }].sort((a, b) => a.date.localeCompare(b.date));
      commit({
        orders: state.orders.map((o) => (o.id === orderId ? { ...o, hostingLogs: nextLogs, updatedAt: nowIso() } : o)),
      });
      return { ok: true };
    },

    removeHostingDayConfirmation: (orderId, date) => {
      const state = get();
      commit({
        orders: state.orders.map((o) =>
          o.id === orderId
            ? { ...o, hostingLogs: (o.hostingLogs ?? []).filter((l) => l.date !== date), updatedAt: nowIso() }
            : o,
        ),
      });
    },

    addHostingDayProofImages: (orderId, date, dataUrls) => {
      const clean = (dataUrls || []).filter((u) => typeof u === 'string' && u.startsWith('data:image/'));
      if (clean.length === 0) return { ok: false, error: '没有有效的图片凭证' };
      const state = get();
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, error: '订单不存在' };
      const logs = order.hostingLogs ?? [];
      const log = logs.find((l) => l.date === date);
      if (!log) return { ok: false, error: '请先确认当日托管完成' };
      if (log.images.length + clean.length > MAX_PROOF_IMAGES) {
        return { ok: false, error: `每天最多保存 ${MAX_PROOF_IMAGES} 张完成凭证` };
      }
      const nextImages = [...log.images, ...clean];
      commit({
        orders: state.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                hostingLogs: logs.map((l) => (l.date === date ? { ...l, images: nextImages } : l)),
                updatedAt: nowIso(),
              }
            : o,
        ),
      });
      return { ok: true, count: nextImages.length };
    },

    removeHostingDayProofImage: (orderId, date, index) => {
      const state = get();
      commit({
        orders: state.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                hostingLogs: (o.hostingLogs ?? []).map((l) =>
                  l.date === date ? { ...l, images: l.images.filter((_, i) => i !== index) } : l,
                ),
                updatedAt: nowIso(),
              }
            : o,
        ),
      });
    },

    // ---------- Backup ----------
    exportBackup: () => {
      const state = get();
      try {
        const now = new Date();
        const exportedAt = now.toISOString();
        const file = buildBackup(pickData(state), now);
        const text = serializeBackup(file);
        const filename = backupFilename(now);
        commit({ meta: { ...state.meta, lastBackupAt: exportedAt } });
        return { ok: true, filename, text, file };
      } catch (e) {
        return { ok: false, error: (e as Error).message || '导出失败' };
      }
    },

    importBackupText: (text) => {
      const parsed = parseBackupText(text);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const res = saveData(parsed.data);
      if (!res.ok) {
        set({ saveState: 'error', saveError: res.error ?? '保存失败' });
        return { ok: false, error: `${res.error ?? '写入本地存储失败'}；当前数据未改变` };
      }
      set({
        ...parsed.data,
        meta: { ...parsed.data.meta, pristine: false },
        loadIssue: null,
        saveState: 'saved',
        lastSavedAt: res.savedAt ?? nowIso(),
        saveError: null,
        quotaWarning: !!res.quotaWarning,
      });
      return { ok: true };
    },

    applySyncedData: (data, savedAt) => {
      const validated = validateAppData(data);
      if (!validated.ok) return { ok: false, error: `云端数据校验失败：${validated.error}` };
      const clean: AppData = { ...validated.data, meta: { ...validated.data.meta, pristine: false } };
      const res = saveData(clean, savedAt);
      if (!res.ok) {
        set({ saveState: 'error', saveError: res.error ?? '保存失败' });
        return { ok: false, error: `${res.error ?? '写入本地存储失败'}；当前数据未改变` };
      }
      set({
        ...clean,
        loadIssue: null,
        saveState: 'saved',
        lastSavedAt: res.savedAt ?? savedAt,
        saveError: null,
        quotaWarning: !!res.quotaWarning,
      });
      return { ok: true };
    },
  };
});

function normalizePriceFields(input: {
  priceType: PriceType;
  price: Cents | null;
  minPrice: Cents | null;
  maxPrice: Cents | null;
}): { ok: true; price: Cents | null; minPrice: Cents | null; maxPrice: Cents | null } | { ok: false; error: string } {
  if (input.priceType === 'free') return { ok: true, price: null, minPrice: null, maxPrice: null };
  if (input.priceType === 'fixed') {
    if (input.price === null || !Number.isFinite(input.price) || input.price < 0) return { ok: false, error: '请填写有效的固定价格' };
    return { ok: true, price: Math.round(input.price), minPrice: null, maxPrice: null };
  }
  if (input.minPrice === null || input.maxPrice === null || !Number.isFinite(input.minPrice) || !Number.isFinite(input.maxPrice)) {
    return { ok: false, error: '请填写有效的最低价和最高价' };
  }
  if (input.minPrice < 0 || input.maxPrice < 0) return { ok: false, error: '价格不能为负数' };
  if (input.minPrice > input.maxPrice) return { ok: false, error: '最低价不能高于最高价' };
  return { ok: true, price: null, minPrice: Math.round(input.minPrice), maxPrice: Math.round(input.maxPrice) };
}

export function initAppStore(): void {
  useAppStore.getState().init();
  if (typeof window !== 'undefined') {
    const handler = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        useAppStore.getState().syncFromStorage();
      }
    };
    window.addEventListener('storage', handler);
  }
}
