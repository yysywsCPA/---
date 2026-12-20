import type { Cents, GameCategory, Order, OrderItem, PriceGroup, PriceItem } from '@/data/types';
import { formatCents } from './money';
import { formatDateTime } from '@/lib/date';
import { uid } from '@/lib/id';
import { calcSubtotal } from './orderCalc';
import { getEffectivePrice } from './priceTree';

/** Create a frozen snapshot of a price-list item for use in an order. */
export function createOrderItemSnapshot(
  game: GameCategory | { name: string },
  group: PriceGroup | { name: string },
  item: PriceItem,
  allItems: PriceItem[] = [],
): OrderItem {
  let actualUnitPrice: Cents = 0;
  let actualPriceFilled = true;
  if (item.priceType === 'fixed') {
    actualUnitPrice = item.autoPrice === 'sum-children' ? getEffectivePrice(item, allItems) : (item.price ?? 0);
  } else if (item.priceType === 'range') {
    actualUnitPrice = 0;
    actualPriceFilled = false;
  } else {
    actualUnitPrice = 0;
    actualPriceFilled = true;
  }
  return {
    id: uid(),
    priceItemId: item.id,
    name: item.name,
    groupName: group.name,
    gameName: game.name,
    quantity: 1,
    unit: item.unit,
    referenceType: item.priceType,
    referencePrice:
      item.priceType === 'fixed'
        ? item.autoPrice === 'sum-children'
          ? getEffectivePrice(item, allItems)
          : (item.price ?? 0)
        : null,
    referenceMinPrice: item.priceType === 'range' ? item.minPrice : null,
    referenceMaxPrice: item.priceType === 'range' ? item.maxPrice : null,
    actualUnitPrice,
    actualPriceFilled,
    subtotal: calcSubtotal(1, actualUnitPrice),
    subtotalOverridden: false,
    note: '',
    completed: false,
    completedAt: null,
    proofImages: [],
  };
}

export function referencePriceLabel(item: Pick<OrderItem, 'referenceType' | 'referencePrice' | 'referenceMinPrice' | 'referenceMaxPrice'>): string {
  if (item.referenceType === 'free') return '免费';
  if (item.referenceType === 'range') {
    return `${formatCents(item.referenceMinPrice ?? 0)}–${formatCents(item.referenceMaxPrice ?? 0)}`;
  }
  return formatCents(item.referencePrice ?? 0);
}

function formatQty(q: number): string {
  return Number.isInteger(q) ? String(q) : String(Number(q.toFixed(2)));
}

export function buildOrderSummary(order: Order): string {
  const lines: string[] = [];
  lines.push(`【代肝订单】客户：${order.customerName}`);
  lines.push(`游戏：${order.gameName || '—'}`);
  lines.push(`下单时间：${formatDateTime(order.orderedAt)}`);
  lines.push(`状态：${order.status === 'done' ? '已完成' : '待完成'}`);
  lines.push('明细：');
  if (order.items.length === 0) {
    lines.push('（无明细）');
  } else {
    order.items.forEach((it, idx) => {
      const unit = it.unit ? it.unit : '';
      lines.push(
        `${idx + 1}. ${it.groupName ? `${it.groupName}/` : ''}${it.name} ×${formatQty(it.quantity)}${unit}  ${formatCents(it.actualUnitPrice)} = ${formatCents(it.subtotal)}`,
      );
    });
  }
  lines.push(`明细合计：${formatCents(order.itemsTotal)}`);
  lines.push(`加急费：${formatCents(order.rushFee)}`);
  lines.push(`折扣：-${formatCents(order.discount)}`);
  lines.push(`最终总价：${formatCents(order.total)}${order.totalOverridden ? '（手改）' : ''}`);
  if (order.note.trim()) lines.push(`备注：${order.note.trim()}`);
  return lines.join('\n');
}

/** Lookup current price-list item by id; returns null if disabled or missing. */
export function findPurchasableItem(itemId: string, gameId: string, items: PriceItem[], groups: PriceGroup[]): PriceItem | null {
  const item = items.find((i) => i.id === itemId);
  if (!item || !item.enabled || item.gameId !== gameId) return null;
  const group = groups.find((g) => g.id === item.groupId);
  if (!group || !group.enabled) return null;
  return item;
}
