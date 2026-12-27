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
  getLinkedContentGroups,
  getLinkedItemIds,
  linkedTargetNames,
  priceLabelWithItems,
  sortBySort,
  type LinkedContentGroup,
} from '@/domain/priceTree';
import { formatCents } from '@/domain/money';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';

const TYPE_LABEL: Record<PriceItem['priceType'], string> = { fixed: '固定价', range: '范围价', free: '免费' };

interface PickerEntry {
  item: PriceItem;
  isBundle: boolean;
  children: PriceItem[];
}

interface LinkedView {
  groups: LinkedContentGroup[];
  leaves: PriceItem[];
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

  const matches = (it: PriceItem) => {
    if (!kw) return true;
    if (it.name.toLowerCase().includes(kw)) return true;
    const mapName = getItemMapName(it, items);
    return !!mapName && mapName.toLowerCase().includes(kw);
  };

  // 关联子项可展开为其关联项目的内容：组合项展示可自由勾选的启用子项，普通项目展示项目自身
  const linkedViews = useMemo(() => {
    const map = new Map<string, LinkedView>();
    for (const it of items) {
      if (!it.parentId || getLinkedItemIds(it).length === 0) continue;
      const parentItem = items.find((p) => p.id === it.parentId);
      const contentGroups = getLinkedContentGroups(it, items, groups);
      const childMatched = !kw || matches(it) || (parentItem ? matches(parentItem) : false);
      const filteredGroups = contentGroups
        .map((g) => {
          const targetMatched = childMatched || matches(g.target) || (!!g.groupName && g.groupName.toLowerCase().includes(kw));
          const leaves = g.items.filter((leaf) => !addedIds.has(leaf.id) && (targetMatched || matches(leaf)));
          return { ...g, items: leaves };
        })
        .filter((g) => g.items.length > 0);
      const seen = new Set<string>();
      const leaves: PriceItem[] = [];
      for (const g of filteredGroups) {
        for (const leaf of g.items) {
          if (seen.has(leaf.id)) continue;
          seen.add(leaf.id);
          leaves.push(leaf);
        }
      }
      map.set(it.id, { groups: filteredGroups, leaves });
    }
    return map;
    // matches depends on kw and items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, groups, addedIds, kw]);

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

  const unitsForChild = (child: PriceItem): PriceItem[] => {
    const view = linkedViews.get(child.id);
    return view ? view.leaves : [child];
  };

  const unitsForChildren = (children: PriceItem[]): PriceItem[] => children.flatMap(unitsForChild);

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
        const children = allChildren.filter((c) => {
          if (!c.enabled) return false;
          const view = linkedViews.get(c.id);
          if (view) return view.leaves.length > 0;
          return !addedIds.has(c.id) && (parentMatched || matches(c));
        });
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
    (sum, g) =>
      sum +
      entriesForGroup(g).reduce((s, e) => s + (e.isBundle ? unitsForChildren(e.children).length : 1), 0),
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

  const renderLeafRow = (leaf: PriceItem, options: { key: string; prefixGroup?: string; nested?: boolean }) => {
    const checked = selected.has(leaf.id);
    return (
      <label
        key={options.key}
        className={`picker-item picker-child picker-linked-leaf ${options.nested ? 'is-nested' : ''} ${checked ? 'checked' : ''}`}
      >
        <input type="checkbox" checked={checked} onChange={() => toggle(leaf.id)} />
        <span className="picker-item-main">
          <span className="picker-item-name">
            <span className="picker-child-branch">↳</span>
            {options.prefixGroup ? `${options.prefixGroup} · ` : ''}
            {leaf.name}
            <Badge tone={leaf.priceType === 'free' ? 'green' : leaf.priceType === 'range' ? 'violet' : 'blue'}>
              {TYPE_LABEL[leaf.priceType]}
            </Badge>
            {getItemMapName(leaf, items) && <Badge tone="blue">地图：{getItemMapName(leaf, items)}</Badge>}
          </span>
          {(leaf.description || leaf.note) && (
            <span className="picker-item-desc">{[leaf.description, leaf.note].filter(Boolean).join(' · ')}</span>
          )}
        </span>
        <span className="picker-item-price mono-num">
          {priceLabelWithItems(leaf, items)}
          {leaf.unit ? ` / ${leaf.unit}` : ''}
        </span>
      </label>
    );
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
                      {entries.map(({ item: it, isBundle, children }) => {
                        if (!isBundle) {
                          return (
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
                          );
                        }
                        const topExpanded = !!kw || expandedIds.has(it.id);
                        const units = unitsForChildren(children);
                        const selectedUnitCount = units.filter((u) => selected.has(u.id)).length;
                        const allUnitsPrice = units.reduce((s, u) => s + childPriceCents(u, items), 0);
                        const selectedUnitsPrice = units
                          .filter((u) => selected.has(u.id))
                          .reduce((s, u) => s + childPriceCents(u, items), 0);
                        return (
                          <Fragment key={it.id}>
                            <div className={`picker-item picker-item-parent ${selectedUnitCount > 0 ? 'checked' : ''}`}>
                              {children.length > 0 || it.autoPrice === 'sum-children' ? (
                                <button
                                  type="button"
                                  className="picker-expand-btn"
                                  aria-label={`${topExpanded ? '收起' : '展开'}子项 ${it.name}`}
                                  aria-expanded={topExpanded}
                                  onClick={() => toggleExpanded(it.id)}
                                >
                                  <Icon name={topExpanded ? 'down' : 'chevronRight'} size={14} />
                                </button>
                              ) : (
                                <span className="picker-expand-spacer" aria-hidden="true" />
                              )}
                              <input
                                type="checkbox"
                                aria-label={`全选子项 ${it.name}`}
                                checked={units.length > 0 && selectedUnitCount === units.length}
                                disabled={units.length === 0}
                                ref={(el) => {
                                  if (el) el.indeterminate = selectedUnitCount > 0 && selectedUnitCount < units.length;
                                }}
                                onChange={() => toggleMany(units.map((u) => u.id))}
                              />
                              <span className="picker-item-main">
                                <span className="picker-item-name">
                                  {it.name}
                                  <Badge tone="violet">组合项 · 子项合计</Badge>
                                  {units.length > 0 && (
                                    <span className="muted picker-child-count">
                                      已选 {selectedUnitCount}/{units.length} 项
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
                                {selectedUnitCount > 0 ? (
                                  <>
                                    <span className="picker-selected-price">已选 {formatCents(selectedUnitsPrice)}</span>
                                    <span className="picker-price-sub"> / 全部 {formatCents(allUnitsPrice)}</span>
                                  </>
                                ) : (
                                  <>
                                    全部 {formatCents(allUnitsPrice)}
                                    {it.unit ? ` / ${it.unit}` : ''}
                                  </>
                                )}
                              </span>
                            </div>
                            {children.length > 0 && topExpanded && (
                              <div className="picker-children" data-testid={`picker-children-${it.id}`}>
                                {children.map((child) => {
                                  const view = linkedViews.get(child.id);
                                  if (!view) {
                                    const childChecked = selected.has(child.id);
                                    return (
                                      <label
                                        key={child.id}
                                        className={`picker-item picker-child ${childChecked ? 'checked' : ''}`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={childChecked}
                                          onChange={() => toggle(child.id)}
                                        />
                                        <span className="picker-item-main">
                                          <span className="picker-item-name">
                                            <span className="picker-child-branch">↳</span>
                                            {child.name}
                                            <Badge tone={child.priceType === 'free' ? 'green' : 'blue'}>
                                              {TYPE_LABEL[child.priceType]}
                                            </Badge>
                                            {getLinkedItemIds(child).length > 0 && (
                                              <Badge tone="violet">关联：{linkedTargetNames(child, items)}</Badge>
                                            )}
                                            {getItemMapName(child, items) && (
                                              <Badge tone="blue">地图：{getItemMapName(child, items)}</Badge>
                                            )}
                                          </span>
                                          {(child.description || child.note) && (
                                            <span className="picker-item-desc">
                                              {[child.description, child.note].filter(Boolean).join(' · ')}
                                            </span>
                                          )}
                                        </span>
                                        <span className="picker-item-price mono-num">
                                          {priceLabelWithItems(child, items)}
                                          {child.unit ? ` / ${child.unit}` : ''}
                                        </span>
                                      </label>
                                    );
                                  }
                                  // 关联子项：可展开，自由勾选其关联项目下的子项内容
                                  const linkedKey = `linked:${child.id}`;
                                  const linkedExpanded = !!kw || expandedIds.has(linkedKey);
                                  const leaves = view.leaves;
                                  const leafSelectedCount = leaves.filter((l) => selected.has(l.id)).length;
                                  const allLeavesPrice = leaves.reduce((s, l) => s + childPriceCents(l, items), 0);
                                  const selectedLeavesPrice = leaves
                                    .filter((l) => selected.has(l.id))
                                    .reduce((s, l) => s + childPriceCents(l, items), 0);
                                  return (
                                    <Fragment key={child.id}>
                                      <div
                                        className={`picker-item picker-child picker-linked-parent ${leafSelectedCount > 0 ? 'checked' : ''}`}
                                        data-testid={`picker-linked-${child.id}`}
                                      >
                                        {leaves.length > 0 ? (
                                          <button
                                            type="button"
                                            className="picker-expand-btn"
                                            aria-label={`${linkedExpanded ? '收起' : '展开'}子项 ${child.name}`}
                                            aria-expanded={linkedExpanded}
                                            onClick={() => toggleExpanded(linkedKey)}
                                          >
                                            <Icon name={linkedExpanded ? 'down' : 'chevronRight'} size={14} />
                                          </button>
                                        ) : (
                                          <span className="picker-expand-spacer" aria-hidden="true" />
                                        )}
                                        <input
                                          type="checkbox"
                                          aria-label={`全选子项 ${child.name}`}
                                          checked={leaves.length > 0 && leafSelectedCount === leaves.length}
                                          disabled={leaves.length === 0}
                                          ref={(el) => {
                                            if (el) el.indeterminate = leafSelectedCount > 0 && leafSelectedCount < leaves.length;
                                          }}
                                          onChange={() => toggleMany(leaves.map((l) => l.id))}
                                        />
                                        <span className="picker-item-main">
                                          <span className="picker-item-name">
                                            <span className="picker-child-branch">↳</span>
                                            {child.name}
                                            <Badge tone="violet">组合关联</Badge>
                                            <Badge tone="violet">关联：{linkedTargetNames(child, items)}</Badge>
                                            <span className="muted picker-child-count">
                                              已选 {leafSelectedCount}/{leaves.length} 项
                                            </span>
                                          </span>
                                          {(child.description || child.note) && (
                                            <span className="picker-item-desc">
                                              {[child.description, child.note].filter(Boolean).join(' · ')}
                                            </span>
                                          )}
                                        </span>
                                        <span className="picker-item-price mono-num">
                                          {leafSelectedCount > 0 ? (
                                            <>
                                              <span className="picker-selected-price">
                                                已选 {formatCents(selectedLeavesPrice)}
                                              </span>
                                              <span className="picker-price-sub">
                                                {' '}
                                                / 全部 {formatCents(allLeavesPrice)}
                                              </span>
                                            </>
                                          ) : (
                                            <>
                                              全部 {formatCents(allLeavesPrice)}
                                              {child.unit ? ` / ${child.unit}` : ''}
                                            </>
                                          )}
                                        </span>
                                      </div>
                                      {leaves.length > 0 && linkedExpanded && (
                                        <div
                                          className="picker-linked-content"
                                          data-testid={`picker-linked-children-${child.id}`}
                                        >
                                          {view.groups.map((g) => {
                                            if (!g.isBundle) {
                                              const leaf = g.items[0];
                                              return renderLeafRow(leaf, {
                                                key: g.target.id,
                                                prefixGroup: g.groupName,
                                              });
                                            }
                                            const targetKey = `lt:${child.id}:${g.target.id}`;
                                            const targetExpanded = !!kw || expandedIds.has(targetKey);
                                            const targetUnits = g.items;
                                            const tSelected = targetUnits.filter((u) => selected.has(u.id));
                                            const tAllPrice = targetUnits.reduce((s, u) => s + childPriceCents(u, items), 0);
                                            const tSelectedPrice = tSelected.reduce((s, u) => s + childPriceCents(u, items), 0);
                                            return (
                                              <Fragment key={g.target.id}>
                                                <div
                                                  className={`picker-item picker-linked-target ${tSelected.length > 0 ? 'checked' : ''}`}
                                                >
                                                  <button
                                                    type="button"
                                                    className="picker-expand-btn"
                                                    aria-label={`${targetExpanded ? '收起' : '展开'}子项 ${g.target.name}`}
                                                    aria-expanded={targetExpanded}
                                                    onClick={() => toggleExpanded(targetKey)}
                                                  >
                                                    <Icon name={targetExpanded ? 'down' : 'chevronRight'} size={14} />
                                                  </button>
                                                  <input
                                                    type="checkbox"
                                                    aria-label={`全选子项 ${g.target.name}`}
                                                    checked={
                                                      targetUnits.length > 0 && tSelected.length === targetUnits.length
                                                    }
                                                    disabled={targetUnits.length === 0}
                                                    ref={(el) => {
                                                      if (el) {
                                                        el.indeterminate =
                                                          tSelected.length > 0 && tSelected.length < targetUnits.length;
                                                      }
                                                    }}
                                                    onChange={() => toggleMany(targetUnits.map((u) => u.id))}
                                                  />
                                                  <span className="picker-item-main">
                                                    <span className="picker-item-name">
                                                      <span className="picker-child-branch">↳</span>
                                                      {g.groupName ? `${g.groupName} · ` : ''}
                                                      {g.target.name}
                                                      <Badge tone="violet">组合项 · 可自由选择子项</Badge>
                                                      <span className="muted picker-child-count">
                                                        已选 {tSelected.length}/{targetUnits.length} 项
                                                      </span>
                                                    </span>
                                                    {(g.target.description || g.target.note) && (
                                                      <span className="picker-item-desc">
                                                        {[g.target.description, g.target.note].filter(Boolean).join(' · ')}
                                                      </span>
                                                    )}
                                                  </span>
                                                  <span className="picker-item-price mono-num">
                                                    {tSelected.length > 0 ? (
                                                      <>
                                                        <span className="picker-selected-price">
                                                          已选 {formatCents(tSelectedPrice)}
                                                        </span>
                                                        <span className="picker-price-sub">
                                                          {' '}
                                                          / 全部 {formatCents(tAllPrice)}
                                                        </span>
                                                      </>
                                                    ) : (
                                                      <>全部 {formatCents(tAllPrice)}</>
                                                    )}
                                                  </span>
                                                </div>
                                                {targetExpanded && (
                                                  <div
                                                    className="picker-children picker-linked-children"
                                                    data-testid={`picker-linked-target-children-${child.id}-${g.target.id}`}
                                                  >
                                                    {targetUnits.map((leaf) =>
                                                      renderLeafRow(leaf, { key: leaf.id, nested: true }),
                                                    )}
                                                  </div>
                                                )}
                                              </Fragment>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </Fragment>
                                  );
                                })}
                              </div>
                            )}
                          </Fragment>
                        );
                      })}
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
