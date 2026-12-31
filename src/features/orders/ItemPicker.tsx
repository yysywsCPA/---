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
import { calcSubtotal } from '@/domain/orderCalc';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';
import { getCategoryTag } from '@/domain/priceTags';

const TYPE_LABEL: Record<PriceItem['priceType'], string> = { fixed: '固定价', range: '范围价', free: '免费' };

interface PickerEntry {
  item: PriceItem;
  isBundle: boolean;
  children: PriceItem[];
}

/** One selectable unit in the picker: underlying price item plus the linked quantity to apply. */
interface SelectableUnit {
  key: string;
  item: PriceItem;
  quantity: number;
}

interface LinkedGroupView {
  group: LinkedContentGroup;
  quantity: number;
  directUnits: SelectableUnit[];
  nested: LinkedGroupView[];
  units: SelectableUnit[];
}

interface LinkedView {
  groups: LinkedGroupView[];
  units: SelectableUnit[];
}

function unitPriceCents(unit: SelectableUnit, items: PriceItem[]): number {
  return childPriceCents(unit.item, items) * unit.quantity;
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
  const [selected, setSelected] = useState<Record<string, SelectableUnit>>({});
  const [keyword, setKeyword] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSelected({});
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
    if (mapName && mapName.toLowerCase().includes(kw)) return true;
    const category = getCategoryTag(it);
    return !!category && category.label.toLowerCase().includes(kw);
  };

  // 关联子项可展开为其关联项目的内容：组合项展示可自由勾选的启用子项，普通项目展示项目自身
  const linkedViews = useMemo(() => {
    const map = new Map<string, LinkedView>();
    // 选择器关闭时不计算关联子项展开内容，避免新建/编辑订单输入时做无用的递归计算
    if (!open) return map;
    for (const it of items) {
      if (getLinkedItemIds(it).length === 0) continue;
      const parentItem = items.find((p) => p.id === it.parentId);
      const contentGroups = getLinkedContentGroups(it, items, groups);
      const childMatched = !kw || matches(it) || (parentItem ? matches(parentItem) : false);
      const filterGroup = (g: LinkedContentGroup): LinkedContentGroup | null => {
        const targetMatched =
          childMatched || matches(g.target) || (!!g.groupName && g.groupName.toLowerCase().includes(kw));
        const leaves = g.items.filter((leaf) => !addedIds.has(leaf.id) && (targetMatched || matches(leaf)));
        const nested = (g.linkedGroups ?? [])
          .map(filterGroup)
          .filter((x): x is LinkedContentGroup => !!x);
        if (leaves.length === 0 && nested.length === 0) return null;
        return { ...g, items: leaves, linkedGroups: nested.length > 0 ? nested : undefined };
      };
      const filteredGroups = contentGroups.map(filterGroup).filter((x): x is LinkedContentGroup => !!x);
      const buildView = (g: LinkedContentGroup, parentMultiplier: number, path: string): LinkedGroupView => {
        const quantity = g.quantity * parentMultiplier;
        const directUnits: SelectableUnit[] = g.items.map((leaf) => ({
          key: `link:${it.id}:${path}${g.target.id}:${leaf.id}`,
          item: leaf,
          quantity,
        }));
        const nested = (g.linkedGroups ?? []).map((sub) => buildView(sub, quantity, `${path}${g.target.id}:`));
        const units = [...directUnits, ...nested.flatMap((nv) => nv.units)];
        return { group: g, quantity, directUnits, nested, units };
      };
      const groupViews = filteredGroups
        .map((g) => buildView(g, 1, ''))
        .filter((gv) => gv.units.length > 0);
      map.set(it.id, { groups: groupViews, units: groupViews.flatMap((gv) => gv.units) });
    }
    return map;
    // matches depends on kw and items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, items, groups, addedIds, kw]);

  const isSelected = (key: string) => Object.prototype.hasOwnProperty.call(selected, key);

  const toggleUnit = (unit: SelectableUnit) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[unit.key]) delete next[unit.key];
      else next[unit.key] = unit;
      return next;
    });
  };

  const toggleMany = (units: SelectableUnit[]) => {
    if (units.length === 0) return;
    setSelected((prev) => {
      const next = { ...prev };
      const allSelected = units.every((u) => !!next[u.key]);
      for (const u of units) {
        if (allSelected) delete next[u.key];
        else next[u.key] = u;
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

  const unitsForChild = (child: PriceItem): SelectableUnit[] => {
    const view = linkedViews.get(child.id);
    return view ? view.units : [{ key: child.id, item: child, quantity: 1 }];
  };

  const unitsForChildren = (children: PriceItem[]): SelectableUnit[] => children.flatMap(unitsForChild);

  const entriesForGroup = (group: PriceGroup): PickerEntry[] => {
    const groupItems = sortBySort(items.filter((it) => it.groupId === group.id));
    const topItems = groupItems.filter((it) => !it.parentId);
    const entries: PickerEntry[] = [];
    for (const top of topItems) {
      if (!top.enabled) continue;
      const allChildren = getChildItems(groupItems, top.id);
      const topLinkedView = getLinkedItemIds(top).length > 0 ? linkedViews.get(top.id) : undefined;
      const isBundle = top.autoPrice === 'sum-children' || allChildren.length > 0 || !!topLinkedView;
      const parentMatched = matches(top);
      if (isBundle) {
        const children = allChildren.filter((c) => {
          if (!c.enabled) return false;
          const view = linkedViews.get(c.id);
          if (view) return view.units.length > 0;
          return !addedIds.has(c.id) && (parentMatched || matches(c));
        });
        const linkedMatched = !!topLinkedView && topLinkedView.units.length > 0;
        if (!parentMatched && children.length === 0 && !linkedMatched) continue;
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
      entriesForGroup(g).reduce((s, e) => {
        if (!e.isBundle) return s + 1;
        const linkedView = getLinkedItemIds(e.item).length > 0 ? linkedViews.get(e.item.id) : undefined;
        return s + unitsForChildren(e.children).length + (linkedView?.units.length ?? 0);
      }, 0),
    0,
  );

  const selectedUnits = useMemo(() => Object.values(selected), [selected]);
  const selectedTotal = useMemo(
    () =>
      selectedUnits.reduce((sum, u) => {
        if (u.item.priceType === 'fixed') return sum + getEffectivePrice(u.item, items) * u.quantity;
        return sum; // free / range contribute 0 until actual price is filled in the order form
      }, 0),
    [selectedUnits, items],
  );

  const confirm = () => {
    if (!game) return;
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const orderIndex = new Map(items.map((it, idx) => [it.id, idx]));
    const ordered = [...selectedUnits].sort(
      (a, b) => (orderIndex.get(a.item.id) ?? 0) - (orderIndex.get(b.item.id) ?? 0),
    );
    const out: OrderItem[] = [];
    for (const unit of ordered) {
      const group = groupMap.get(unit.item.groupId);
      if (!group) continue;
      const snap = createOrderItemSnapshot(game, group, unit.item, items);
      if (unit.quantity !== 1) {
        out.push({
          ...snap,
          quantity: unit.quantity,
          subtotal: calcSubtotal(unit.quantity, snap.actualUnitPrice),
        });
      } else {
        out.push(snap);
      }
    }
    onConfirm(out);
    onClose();
  };

  const renderLeafRow = (unit: SelectableUnit, options: { key: string; prefixGroup?: string; nested?: boolean }) => {
    const leaf = unit.item;
    const checked = isSelected(unit.key);
    return (
      <label
        key={options.key}
        className={`picker-item picker-child picker-linked-leaf ${options.nested ? 'is-nested' : ''} ${checked ? 'checked' : ''}`}
      >
        <input type="checkbox" checked={checked} onChange={() => toggleUnit(unit)} />
        <span className="picker-item-main">
          <span className="picker-item-name">
            <span className="picker-child-branch">↳</span>
            {options.prefixGroup ? `${options.prefixGroup} · ` : ''}
            {leaf.name}
            {getCategoryTag(leaf) && <Badge tone="green">类型：{getCategoryTag(leaf)!.label}</Badge>}
            <Badge tone={leaf.priceType === 'free' ? 'green' : leaf.priceType === 'range' ? 'violet' : 'blue'}>
              {TYPE_LABEL[leaf.priceType]}
            </Badge>
            {unit.quantity > 1 && <Badge tone="amber">数量 ×{unit.quantity}</Badge>}
            {getItemMapName(leaf, items) && <Badge tone="blue">地图：{getItemMapName(leaf, items)}</Badge>}
          </span>
          {(leaf.description || leaf.note) && (
            <span className="picker-item-desc">{[leaf.description, leaf.note].filter(Boolean).join(' · ')}</span>
          )}
        </span>
        <span className="picker-item-price mono-num">
          {unit.quantity > 1 ? (
            // 设置数量后展示总价（数量已包含在总价中），不再在总价后附加单位
            formatCents(unitPriceCents(unit, items))
          ) : (
            <>
              {priceLabelWithItems(leaf, items)}
              {leaf.unit ? ` / ${leaf.unit}` : ''}
            </>
          )}
        </span>
      </label>
    );
  };

  const renderGroupView = (gv: LinkedGroupView, ownerId: string, pathKey: string, depth: number) => {
        const g = gv.group;
        if (!g.isBundle) {
          const leafUnit = gv.directUnits[0] ?? gv.units[0];
          if (!leafUnit) return null;
          return renderLeafRow(leafUnit, {
            key: `${ownerId}-${pathKey}`,
            prefixGroup: g.groupName,
          });
        }
        const targetKey = `lt:${ownerId}:${pathKey}`;
        const targetExpanded = !!kw || expandedIds.has(targetKey);
        const targetUnits = gv.units;
        const tSelected = targetUnits.filter((u) => isSelected(u.key));
        const tAllPrice = targetUnits.reduce((s, u) => s + unitPriceCents(u, items), 0);
        const tSelectedPrice = tSelected.reduce((s, u) => s + unitPriceCents(u, items), 0);
        return (
          <Fragment key={`${ownerId}-${pathKey}`}>
            <div
              className={`picker-item picker-linked-target ${depth > 0 ? 'is-subgroup' : ''} ${tSelected.length > 0 ? 'checked' : ''}`}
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
                checked={targetUnits.length > 0 && tSelected.length === targetUnits.length}
                disabled={targetUnits.length === 0}
                ref={(el) => {
                  if (el) {
                    el.indeterminate = tSelected.length > 0 && tSelected.length < targetUnits.length;
                  }
                }}
                onChange={() => toggleMany(targetUnits)}
              />
              <span className="picker-item-main">
                <span className="picker-item-name">
                  <span className="picker-child-branch">↳</span>
                  {g.groupName ? `${g.groupName} · ` : ''}
                  {g.target.name}
                  {getCategoryTag(g.target) && <Badge tone="green">类型：{getCategoryTag(g.target)!.label}</Badge>}
                  <Badge tone="violet">组合项 · 可自由选择子项</Badge>
                  {gv.quantity > 1 && <Badge tone="amber">数量 ×{gv.quantity}</Badge>}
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
                    <span className="picker-selected-price">已选 {formatCents(tSelectedPrice)}</span>
                    <span className="picker-price-sub"> / 全部 {formatCents(tAllPrice)}</span>
                  </>
                ) : (
                  <>全部 {formatCents(tAllPrice)}</>
                )}
              </span>
            </div>
            {targetExpanded && (
              <div
                className="picker-children picker-linked-children"
                data-testid={`picker-linked-target-children-${ownerId}-${pathKey}`}
              >
                {gv.directUnits.map((leafUnit, idx) =>
                  renderLeafRow(leafUnit, {
                    key: `${leafUnit.item.id}-${idx}`,
                    nested: true,
                  }),
                )}
                {gv.nested.map((nv, idx) =>
                  renderGroupView(nv, ownerId, `${pathKey}-${nv.group.target.id}-${idx}`, depth + 1),
                )}
              </div>
            )}
          </Fragment>
        );
  };

  const renderLinkedGroups = (ownerId: string, view: LinkedView) => (
    <>
      {view.groups.map((gv, idx) =>
        renderGroupView(gv, ownerId, `${gv.group.target.id}-${idx}`, 0),
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={game ? `选择代肝项目 · ${game.name}` : '选择代肝项目'}
      size="lg"
      footer={
        <>
          <span className="picker-foot-info" data-testid="picker-foot-info">
            已选 {selectedUnits.length} 项 · 合计 <strong className="mono-num">{formatCents(selectedTotal)}</strong>
            {selectedUnits.some((u) => u.item.priceType === 'range') ? '（范围价项目加入订单后填写实际价）' : ''}
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" disabled={selectedUnits.length === 0} onClick={confirm}>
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
                          const unit: SelectableUnit = { key: it.id, item: it, quantity: 1 };
                          return (
                            <label key={it.id} className={`picker-item ${isSelected(it.id) ? 'checked' : ''}`}>
                              <input type="checkbox" checked={isSelected(it.id)} onChange={() => toggleUnit(unit)} />
                              <span className="picker-item-main">
                                <span className="picker-item-name">
                                  {it.name}
                                  {getCategoryTag(it) && <Badge tone="green">类型：{getCategoryTag(it)!.label}</Badge>}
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
                        const topLinkedView = getLinkedItemIds(it).length > 0 ? linkedViews.get(it.id) : undefined;
                        const units = [...unitsForChildren(children), ...(topLinkedView?.units ?? [])];
                        const selectedUnitCount = units.filter((u) => isSelected(u.key)).length;
                        const allUnitsPrice = units.reduce((s, u) => s + unitPriceCents(u, items), 0);
                        const selectedUnitsPrice = units
                          .filter((u) => isSelected(u.key))
                          .reduce((s, u) => s + unitPriceCents(u, items), 0);
                        return (
                          <Fragment key={it.id}>
                            <div className={`picker-item picker-item-parent ${selectedUnitCount > 0 ? 'checked' : ''}`}>
                              {children.length > 0 || it.autoPrice === 'sum-children' || !!topLinkedView ? (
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
                                onChange={() => toggleMany(units)}
                              />
                              <span className="picker-item-main">
                                <span className="picker-item-name">
                                  {it.name}
                                  {getCategoryTag(it) && <Badge tone="green">类型：{getCategoryTag(it)!.label}</Badge>}
                                  <Badge tone="violet">组合项 · 子项合计</Badge>
                                  {topLinkedView && (
                                    <Badge tone="violet">关联：{linkedTargetNames(it, items)}</Badge>
                                  )}
                                  {units.length > 0 && (
                                    <span className="muted picker-child-count">
                                      已选 {selectedUnitCount}/{units.length} 项
                                    </span>
                                  )}
                                </span>
                                {children.length === 0 && !topLinkedView ? (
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
                            {(children.length > 0 || (topLinkedView && topLinkedView.groups.length > 0)) && topExpanded && (
                              <div className="picker-children" data-testid={`picker-children-${it.id}`}>
                                {children.map((child) => {
                                  const view = linkedViews.get(child.id);
                                  if (!view) {
                                    const childUnit: SelectableUnit = { key: child.id, item: child, quantity: 1 };
                                    const childChecked = isSelected(child.id);
                                    return (
                                      <label
                                        key={child.id}
                                        className={`picker-item picker-child ${childChecked ? 'checked' : ''}`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={childChecked}
                                          onChange={() => toggleUnit(childUnit)}
                                        />
                                        <span className="picker-item-main">
                                          <span className="picker-item-name">
                                            <span className="picker-child-branch">↳</span>
                                            {child.name}
                                            {getCategoryTag(child) && <Badge tone="green">类型：{getCategoryTag(child)!.label}</Badge>}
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
                                  // 关联子项（兼容历史数据）：可展开，自由勾选其关联项目下的子项内容
                                  const linkedKey = `linked:${child.id}`;
                                  const linkedExpanded = !!kw || expandedIds.has(linkedKey);
                                  const leaves = view.units;
                                  const leafSelectedCount = leaves.filter((u) => isSelected(u.key)).length;
                                  const allLeavesPrice = leaves.reduce((s, u) => s + unitPriceCents(u, items), 0);
                                  const selectedLeavesPrice = leaves
                                    .filter((u) => isSelected(u.key))
                                    .reduce((s, u) => s + unitPriceCents(u, items), 0);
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
                                          onChange={() => toggleMany(leaves)}
                                        />
                                        <span className="picker-item-main">
                                          <span className="picker-item-name">
                                            <span className="picker-child-branch">↳</span>
                                            {child.name}
                                            {getCategoryTag(child) && <Badge tone="green">类型：{getCategoryTag(child)!.label}</Badge>}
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
                                          {renderLinkedGroups(child.id, view)}
                                        </div>
                                      )}
                                    </Fragment>
                                  );
                                })}
                                {topLinkedView && topLinkedView.groups.length > 0 && (
                                  <div
                                    className="picker-linked-content"
                                    data-testid={`picker-linked-children-${it.id}`}
                                  >
                                    {renderLinkedGroups(it.id, topLinkedView)}
                                  </div>
                                )}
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
