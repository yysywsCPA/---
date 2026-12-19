import type { AppData, ID, Message, MessageSource, Order, OrderStatus } from '@/data/types';
import { dateEndMs, dateStartMs } from '@/lib/date';

export interface MessageFilter {
  keyword?: string;
  platform?: string; // 'all' | platformId | '__none__'
  read?: 'all' | 'unread' | 'read';
  handled?: 'all' | 'pending' | 'done';
  pinned?: 'all' | 'pinned';
  source?: 'all' | MessageSource;
}

export const EMPTY_MESSAGE_FILTER: MessageFilter = {
  keyword: '',
  platform: 'all',
  read: 'all',
  handled: 'all',
  pinned: 'all',
  source: 'all',
};

function byTimeDesc(a: { receivedAt: string }, b: { receivedAt: string }): number {
  return new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime();
}

export function filterMessages(messages: Message[], filter: MessageFilter): Message[] {
  const kw = (filter.keyword ?? '').trim().toLowerCase();
  const platform = filter.platform ?? 'all';
  const read = filter.read ?? 'all';
  const handled = filter.handled ?? 'all';
  const pinned = filter.pinned ?? 'all';
  const source = filter.source ?? 'all';
  return messages
    .filter((m) => {
      if (platform === '__none__' && m.platformId !== null) return false;
      if (platform !== 'all' && platform !== '__none__' && m.platformId !== platform) return false;
      if (read === 'unread' && m.read) return false;
      if (read === 'read' && !m.read) return false;
      if (handled === 'pending' && m.handled) return false;
      if (handled === 'done' && !m.handled) return false;
      if (pinned === 'pinned' && !m.pinned) return false;
      if (source !== 'all' && m.sourceType !== source) return false;
      if (kw) {
        const hay = `${m.title} ${m.content} ${m.note} ${m.platformNameSnapshot}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || byTimeDesc(a, b) || a.id.localeCompare(b.id));
}

export function getHomeMessages(messages: Message[]): Message[] {
  return messages
    .filter((m) => !m.read || !m.handled)
    .sort((a, b) => byTimeDesc(a, b) || a.id.localeCompare(b.id));
}

export interface OrderFilter {
  q?: string;
  status?: 'all' | OrderStatus;
  gameId?: string; // 'all' | gameId
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
}

export const EMPTY_ORDER_FILTER: OrderFilter = { q: '', status: 'all', gameId: 'all', from: '', to: '' };

export function filterOrders(orders: Order[], filter: OrderFilter): Order[] {
  const q = (filter.q ?? '').trim().toLowerCase();
  const status = filter.status ?? 'all';
  const gameId = filter.gameId ?? 'all';
  const from = dateStartMs(filter.from ?? '');
  const to = dateEndMs(filter.to ?? '');
  return orders
    .filter((o) => {
      if (q && !o.customerName.toLowerCase().includes(q)) return false;
      if (status !== 'all' && o.status !== status) return false;
      if (gameId === '__none__') {
        if (o.gameId !== null) return false;
      } else if (gameId !== 'all' && o.gameId !== gameId) {
        return false;
      }
      const t = new Date(o.orderedAt).getTime();
      if (from !== null && t < from) return false;
      if (to !== null && t > to) return false;
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime() ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
        a.id.localeCompare(b.id),
    );
}

export function getPendingOrders(orders: Order[]): Order[] {
  return orders
    .filter((o) => o.status === 'pending')
    .sort(
      (a, b) =>
        new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime() ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
}

export function countOrdersByStatus(orders: Order[], status: OrderStatus): number {
  return orders.filter((o) => o.status === status).length;
}

export function findMessage(messages: Message[], id: ID | null | undefined): Message | undefined {
  return id ? messages.find((m) => m.id === id) : undefined;
}

export interface DataStats {
  messages: number;
  orders: number;
  games: number;
  items: number;
  platforms: number;
  groups: number;
  pendingOrders: number;
  doneOrders: number;
}

export function getDataStats(data: AppData): DataStats {
  return {
    messages: data.messages.length,
    orders: data.orders.length,
    games: data.games.length,
    items: data.items.length,
    platforms: data.platforms.length,
    groups: data.groups.length,
    pendingOrders: data.orders.filter((o) => o.status === 'pending').length,
    doneOrders: data.orders.filter((o) => o.status === 'done').length,
  };
}

export function ordersExcerpt(order: Order, max = 2): string {
  if (order.items.length === 0) return '无明细';
  const parts = order.items.slice(0, max).map((it) => `${it.name}×${Number(Number(it.quantity).toFixed(2))}${it.unit}`);
  return parts.join('、') + (order.items.length > max ? ` 等 ${order.items.length} 项` : '');
}

export function messageExcerpt(message: Message, max = 120): string {
  const text = message.content || message.title || '';
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}

export function messageTitle(message: Message): string {
  if (message.title.trim()) return message.title.trim();
  const first = (message.content || '').split(/\r?\n/).find((l) => l.trim()) ?? '';
  return first.trim().slice(0, 40) || '（无标题）';
}
