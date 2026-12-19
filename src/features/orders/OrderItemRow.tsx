import type { OrderItem } from '@/data/types';
import { applyItemPatch, restoreAutoSubtotal, type ItemPatch } from '@/domain/orderCalc';
import { referencePriceLabel } from '@/domain/orderSnapshot';
import { Badge, IconButton, MoneyInput, QuantityInput, TextInput } from '@/components/ui';

export function OrderItemRow({
  item,
  index,
  onChange,
  onRemove,
}: {
  item: OrderItem;
  index: number;
  onChange: (next: OrderItem) => void;
  onRemove: () => void;
}) {
  const patch = (p: ItemPatch) => onChange(applyItemPatch(item, p));
  const isFree = item.referenceType === 'free';
  const isRange = item.referenceType === 'range';
  const rangeUnfilled = isRange && !item.actualPriceFilled;

  return (
    <div className={`order-item-row ${rangeUnfilled ? 'has-warning' : ''}`} data-testid={`order-item-${index}`}>
      <div className="oi-main">
        <div className="oi-name-row">
          <span className="oi-index">{index + 1}</span>
          <span className="oi-name">{item.name}</span>
          {item.subtotalOverridden && <Badge tone="amber">小计手改</Badge>}
          {isFree && <Badge tone="green">免费</Badge>}
        </div>
        <div className="oi-ref">
          {item.groupName} · 参考价 {referencePriceLabel(item)}
          {item.unit ? ` / ${item.unit}` : ''}
        </div>
        <TextInput
          className="oi-note"
          placeholder="本项备注（可选）"
          aria-label={`${item.name} 备注`}
          value={item.note}
          onChange={(e) => onChange({ ...item, note: e.target.value })}
        />
      </div>
      <div className="oi-cell">
        <span className="oi-label">数量</span>
        <QuantityInput
          value={item.quantity}
          onChange={(quantity) => patch({ quantity })}
          ariaLabel={`${item.name} 数量`}
        />
        {item.unit && <span className="oi-unit">{item.unit}</span>}
      </div>
      <div className="oi-cell">
        <span className="oi-label">实际单价</span>
        {isFree ? (
          <div className="oi-free-amount mono-num">¥0.00</div>
        ) : (
          <MoneyInput
            ariaLabel={`${item.name} 实际单价`}
            value={isRange && !item.actualPriceFilled ? null : item.actualUnitPrice}
            placeholder={isRange ? `参考 ${referencePriceLabel(item)}` : '0.00'}
            allowEmpty={isRange}
            onChange={(cents) =>
              patch({
                actualUnitPrice: cents ?? 0,
                actualPriceFilled: isRange ? cents !== null : true,
              })
            }
          />
        )}
        {rangeUnfilled && <span className="oi-warning">未填实际价，按 ¥0.00 计</span>}
      </div>
      <div className="oi-cell">
        <span className="oi-label">
          小计
          {item.subtotalOverridden && (
            <button type="button" className="link-btn" onClick={() => onChange(restoreAutoSubtotal(item))}>
              恢复自动
            </button>
          )}
        </span>
        {isFree ? (
          <div className="oi-free-amount mono-num">¥0.00</div>
        ) : (
          <MoneyInput
            ariaLabel={`${item.name} 小计`}
            value={item.subtotal}
            allowEmpty={false}
            onChange={(cents) => patch({ subtotal: cents ?? 0, subtotalOverridden: true })}
          />
        )}
      </div>
      <div className="oi-actions">
        <IconButton icon="trash" label={`移除 ${item.name}`} tone="danger" onClick={onRemove} />
      </div>
    </div>
  );
}
