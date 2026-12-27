import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { GameCategory, OrderItem, PriceGroup, PriceItem } from '@/data/types';
import { Badge, Button, EmptyState, Modal, SearchInput } from '@/components/ui';
import { Icon } from '@/components/icons';
import {
  childPriceCents,
  getChildItems,
  getEffectivePrice,
  getItemMapName,
  getLinkedItemIds,
  linkedTargetNames,
  priceLabelWithItems,
  sortBySort,
} from '@/domain/priceTree';
import { formatCents } from '@/domain/money';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';

const TYPE_LABEL: Record<PriceItem['priceType'], string> = { fixed: '固定价', range: '范围价', free: '免费' };

interface PickerEntry {
  item: PriceItem;
  isBundle: boolean;
  children: PriceItem[];
}

export function ItemPicker({
  open,
  onClose,
  onConfirm,
  game,
  groups,
  items,
  addedIds,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (items: OrderItem[]) => void;
  game: GameCategory | null;
  groups: PriceGroup[];
  items: PriceItem[];
  addedIds: Set<string>;
}) {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setKeyword('');
    setExpandedIds(new Set());
  }, [open, game?.id]);

  const enabledGroups = useMemo(
    () => (game ? sortBySort(groups.filter((g) => g.gameId === game.id && g.enabled)) : []),
    [groups, game],
  );
  const kw = keyword.trim().toLowerCase();

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleMany = (ids: string[]) => {
    if (ids.length === 0) return;
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const matches = (it: PriceItem) => {
    if (!kw) return true;
    if (it.name.toLowerCase().includes(kw)) return true;
    const mapName = getItemMapName(it, items);
    return !!mapName && mapName.toLowerCase().includes(kw);
  };

  const entriesForGroup = (group: PriceGroup): PickerEntry[] => {
    const groupItems = sortBySort(items.filter((it) => it.groupId === group.id));
    const topItems = groupItems.filter((it) => !it.parentId);
    const entries: PickerEntry[] = [];
    for (const top of topItems) {
      if (!top.enabled) continue;
      const allChildren = getChildItems(groupItems, top.id);
      const isBundle = top.autoPrice === 'sum-children' || allChildren.length > 0;
      const parentMatched = matches(top);
      if (isBundle) {
        const children = allChildren.filter((c) => c.enabled && !addedIds.has(c.id) && (parentMatched || matches(c)));
        if (!parentMatched && children.length === 0) continue;
        entries.push({ item: top, isBundle: true, children });
      } else {
        if (addedIds.has(top.id) || !parentMatched) continue;
        entries.push({ item: top, isBundle: false, children: [] });
      }
    }
    return entries;
  };

  const totalAvailable = enabledGroups.reduce(
    (sum, g) => sum + entriesForGroup(g).reduce((s, e) => s + (e.isBundle ? e.children.length : 1), 0),
    0,
  );

  const selectedItems = useMemo(() => items.filter((it) => selected.has(it.id)), [items, selected]);
  const selectedTotal = useMemo(
    () =>
      selectedItems.reduce((sum, it) => {
        if (it.priceType === 'fixed') return sum + getEffectivePrice(it, items);
        return sum; // free / range contribute 0 until actual price is filled in the order form
      }, 0),
    [selectedItems, items],
  );

  const confirm = () => {
    if (!game) return;
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const out: OrderItem[] = [];
    for (const it of items) {
      if (!selected.has(it.id)) continue;
      const group = groupMap.get(it.groupId);
      if (group) out.push(createOrderItemSnapshot(game, group, it, items));
    }
    onConfirm(out);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={game ? `选择代肝项目 · ${game.name}` : '选择代肝项目'}
      size="lg"
      footer={
        <>
          <span className="picker-foot-info" data-testid="picker-foot-info">
            已选 {selected.size} 项 · 合计 <strong className="mono-num">{formatCents(selectedTotal)}</strong>
            {selectedItems.some((it) => it.priceType === 'range') ? '（范围价项目加入订单后填写实际价）' : ''}
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" disabled={selected.size === 0} onClick={confirm}>
            添加所选项目
          </Button>
        </>
      }
    >
      {!game ? (
        <EmptyState icon="price" title="请先选择游戏分类" description="选择游戏分类后，才能从该游戏的价目表中选择项目。" />
      ) : (
        <>
          <SearchInput value={keyword} onChange={setKeyword} placeholder="搜索价目项目名称或地图" ariaLabel="搜索价目项目名称" />
          {totalAvailable === 0 ? (
            <EmptyState
              icon="price"
              title={kw ? '没有匹配的项目' : '该游戏暂无可用价目项目'}
              description={
                kw
                  ? '换个关键词试试，或清空搜索。'
                  : '可能是未创建分组/项目、组合项尚未添加子项、项目或分组已停用，或所有项目都已加入订单。'
              }
              actions={
                !kw ? (
                  <Button
                    onClick={() => {
                      onClose();
                      navigate(`/price?game=${game.id}`);
                    }}
                  >
                    去价目表管理维护
                  </Button>
                ) : (
                  <Button onClick={() => setKeyword('')}>清空搜索</Button>
                )
              }
            />
          ) : (
            <div className="picker-groups">
              {enabledGroups.map((group) => {
                const entries = entriesForGroup(group);
                if (entries.length === 0) return null;
                return (
                  <div key={group.id} className="picker-group">
                    <div className="picker-group-head">
                      <span className="picker-group-name">{group.name}</span>
                      {group.note && <span className="muted">{group.note}</span>}
                    </div>
                    <div className="picker-items">
                      {entries.map(({ item: it, isBundle, children }) =>
                        isBundle ? (
                          <Fragment key={it.id}>
                            <div className={`picker-item picker-item-parent ${selectedCount(children, selected) > 0 ? 'checked' : ''}`}>
                              {children.length > 0 || it.autoPrice === 'sum-children' ? (
                                <button
                                  type="button"
                                  className="picker-expand-btn"
                                  aria-label={`${kw || expandedIds.has(it.id) ? '收起' : '展开'}子项 ${it.name}`}
                                  aria-expanded={!!kw || expandedIds.has(it.id)}
                                  onClick={() => toggleExpanded(it.id)}
                                >
                                  <Icon name={!!kw || expandedIds.has(it.id) ? 'down' : 'chevronRight'} size={14} />
                                </button>
                              ) : (
                                <span className="picker-expand-spacer" aria-hidden="true" />
                              )}
                              <input
                                type="checkbox"
                                aria-label={`全选子项 ${it.name}`}
                                checked={children.length > 0 && selectedCount(children, selected) === children.length}
                                disabled={children.length === 0}
                                ref={(el) => {
                                  if (el) {
                                    const count = selectedCount(children, selected);
                                    el.indeterminate = count > 0 && count < children.length;
                                  }
                                }}
                                onChange={() => toggleMany(children.map((c) => c.id))}
                              />
                              <span className="picker-item-main">
                                <span className="picker-item-name">
                                  {it.name}
                                  <Badge tone="violet">组合项 · 子项合计</Badge>
                                  {children.length > 0 && (
                                    <span className="muted picker-child-count">
                                      已选 {selectedCount(children, selected)}/{children.length} 项
                                    </span>
                                  )}
                                </span>
                                {children.length === 0 ? (
                                  <span className="picker-item-desc">暂无可选子项，请到价目表管理中添加子区域 / 具体任务</span>
                                ) : (
                                  (it.description || it.note) && (
                                    <span className="picker-item-desc">{[it.description, it.note].filter(Boolean).join(' · ')}</span>
                                  )
                                )}
                              </span>
                              <span className="picker-item-price mono-num" data-testid={`picker-bundle-price-${it.id}`}>
                                {selectedCount(children, selected) > 0 ? (
                                  <>
                                    <span className="picker-selected-price">
                                      已选 {formatCents(children.filter((c) => selected.has(c.id)).reduce((s, c) => s + childPriceCents(c, items), 0))}
                                    </span>
                                    <span className="picker-price-sub"> / 全部 {formatCents(children.reduce((s, c) => s + childPriceCents(c, items), 0))}</span>
                                  </>
                                ) : (
                                  <>
                                    全部 {formatCents(children.reduce((s, c) => s + childPriceCents(c, items), 0))}
                                    {it.unit ? ` / ${it.unit}` : ''}
                                  </>
                                )}
                              </span>
                            </div>
                            {children.length > 0 && (!!kw || expandedIds.has(it.id)) && (
                              <div className="picker-children" data-testid={`picker-children-${it.id}`}>
                                {children.map((child) => {
                                  const childChecked = selected.has(child.id);
                                  return (
                                    <label key={child.id} className={`picker-item picker-child ${childChecked ? 'checked' : ''}`}>
                                      <input type="checkbox" checked={childChecked} onChange={() => toggle(child.id)} />
                                      <span className="picker-item-main">
                                        <span className="picker-item-name">
                                          <span className="picker-child-branch">↳</span>
                                          {child.name}
                                          <Badge tone={child.priceType === 'free' ? 'green' : 'blue'}>{TYPE_LABEL[child.priceType]}</Badge>
                                          {getLinkedItemIds(child).length > 0 && (
                                            <Badge tone="violet">关联：{linkedTargetNames(child, items)}</Badge>
                                          )}
                                          {getItemMapName(child, items) && (
                                            <Badge tone="blue">地图：{getItemMapName(child, items)}</Badge>
                                          )}
                                        </span>
                                        {(child.description || child.note) && (
                                          <span className="picker-item-desc">{[child.description, child.note].filter(Boolean).join(' · ')}</span>
                                        )}
                                      </span>
                                      <span className="picker-item-price mono-num">
                                        {priceLabelWithItems(child, items)}
                                        {child.unit ? ` / ${child.unit}` : ''}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </Fragment>
                        ) : (
                          <label key={it.id} className={`picker-item ${selected.has(it.id) ? 'checked' : ''}`}>
                            <input type="checkbox" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
                            <span className="picker-item-main">
                              <span className="picker-item-name">
                                {it.name}
                                <Badge tone={it.priceType === 'free' ? 'green' : it.priceType === 'range' ? 'violet' : 'blue'}>
                                  {TYPE_LABEL[it.priceType]}
                                </Badge>
                              </span>
                              {(it.description || it.note) && (
                                <span className="picker-item-desc">{[it.description, it.note].filter(Boolean).join(' · ')}</span>
                              )}
                            </span>
                            <span className="picker-item-price mono-num">
                              {priceLabelWithItems(it, items)}
                              {it.unit ? ` / ${it.unit}` : ''}
                            </span>
                          </label>
                        ),
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function selectedCount(children: PriceItem[], selected: Set<string>): number {
  return children.reduce((count, c) => count + (selected.has(c.id) ? 1 : 0), 0);
}
