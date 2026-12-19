import type { Cents, Order, OrderItem } from '@/data/types';

export function calcSubtotal(quantity: number, actualUnitPrice: Cents): Cents {
  if (!Number.isFinite(quantity) || !Number.isFinite(actualUnitPrice)) return 0;
  if (quantity <= 0 || actualUnitPrice <= 0) return 0;
  return Math.round(quantity * actualUnitPrice);
}

export function normalizeQuantity(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 1;
  return Math.round(quantity * 100) / 100;
}

export function computeItemsTotal(items: OrderItem[]): Cents {
  return items.reduce((sum, it) => sum + (Number.isFinite(it.subtotal) ? it.subtotal : 0), 0);
}

export interface AutoTotals {
  itemsTotal: Cents;
  autoTotal: Cents;
  discountExcess: boolean;
}

export function computeAutoTotals(items: OrderItem[], rushFee: Cents, discount: Cents): AutoTotals {
  const itemsTotal = computeItemsTotal(items);
  const raw = itemsTotal + Math.max(0, rushFee) - Math.max(0, discount);
  return { itemsTotal, autoTotal: Math.max(0, raw), discountExcess: raw < 0 };
}

export function computeFinalTotal(
  items: OrderItem[],
  rushFee: Cents,
  discount: Cents,
  totalOverridden: boolean,
  manualTotal: Cents,
): Cents {
  const { autoTotal } = computeAutoTotals(items, rushFee, discount);
  if (!totalOverridden) return autoTotal;
  return Math.max(0, Math.round(manualTotal));
}

export type ItemPatch = Partial<
  Pick<OrderItem, 'quantity' | 'actualUnitPrice' | 'actualPriceFilled' | 'subtotal' | 'subtotalOverridden' | 'note'>
>;

/**
 * Apply a user edit to an order item following the pricing rules:
 * - editing quantity or actual unit price recalculates subtotal and clears subtotal override
 * - passing `subtotal` marks the subtotal as manually overridden (unless subtotalOverridden=false is passed)
 * - free items always stay at zero
 */
export function applyItemPatch(item: OrderItem, patch: ItemPatch): OrderItem {
  const next: OrderItem = { ...item, ...patch };
  if (next.referenceType === 'free') {
    next.actualUnitPrice = 0;
    next.actualPriceFilled = true;
    next.subtotal = 0;
    next.subtotalOverridden = false;
    return next;
  }
  const subtotalProvided = Object.prototype.hasOwnProperty.call(patch, 'subtotal') && patch.subtotal !== undefined;
  const pricingChanged =
    Object.prototype.hasOwnProperty.call(patch, 'quantity') ||
    Object.prototype.hasOwnProperty.call(patch, 'actualUnitPrice');
  if (subtotalProvided) {
    next.subtotal = Math.max(0, Math.round(patch.subtotal as number));
    next.subtotalOverridden = patch.subtotalOverridden ?? true;
  } else if (pricingChanged) {
    next.subtotalOverridden = false;
    next.subtotal = calcSubtotal(next.quantity, next.actualUnitPrice);
  }
  return next;
}

export function restoreAutoSubtotal(item: OrderItem): OrderItem {
  const subtotal = calcSubtotal(item.quantity, item.actualUnitPrice);
  return { ...item, subtotal, subtotalOverridden: false };
}

/** Recalculate stored totals and enforce invariants before saving. */
export function normalizeOrder(order: Order): Order {
  const items = order.items.map((it) => {
    if (it.referenceType === 'free') {
      return { ...it, actualUnitPrice: 0, actualPriceFilled: true, subtotal: 0, subtotalOverridden: false };
    }
    if (it.subtotalOverridden) {
      return { ...it, subtotal: Math.max(0, Math.round(it.subtotal)) };
    }
    return { ...it, subtotal: calcSubtotal(it.quantity, it.actualUnitPrice) };
  });
  const rushFee = Math.max(0, Math.round(order.rushFee));
  const discount = Math.max(0, Math.round(order.discount));
  const { itemsTotal, autoTotal } = computeAutoTotals(items, rushFee, discount);
  const total = order.totalOverridden ? Math.max(0, Math.round(order.total)) : autoTotal;
  return { ...order, items, itemsTotal, rushFee, discount, total };
}

export function validateOrderDraft(order: Pick<Order, 'customerName' | 'orderedAt' | 'gameId' | 'items'>): string | null {
  if (!order.customerName || !order.customerName.trim()) return '请填写客户名称';
  if (order.customerName.trim().length > 60) return '客户名称不能超过 60 个字符';
  if (!order.orderedAt || Number.isNaN(new Date(order.orderedAt).getTime())) return '请选择有效的下单时间';
  if (!order.gameId) return '请选择游戏分类';
  if (!order.items.length) return '请至少选择一个代肝项目';
  for (const it of order.items) {
    if (!Number.isFinite(it.quantity) || it.quantity <= 0) return `「${it.name}」的数量必须大于 0`;
    if (!Number.isFinite(it.actualUnitPrice) || it.actualUnitPrice < 0) return `「${it.name}」的实际单价不能为负数`;
    if (!Number.isFinite(it.subtotal) || it.subtotal < 0) return `「${it.name}」的小计不能为负数`;
  }
  return null;
}
