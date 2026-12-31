import { Fragment, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { GameCategory, PriceGroup, PriceItem } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Badge, Button, EmptyState, GlassCard, IconButton, Select, Toggle } from '@/components/ui';
import { Icon } from '@/components/icons';
import {
  buildPriceIndex,
  flattenLinkedGroupLeaves,
  getChildItems,
  getLinkedContentGroups,
  getItemMapName,
  getLinkedItemIds,
  getLinkedOverride,
  getLinkedTargetCents,
  getLinkedTargets,
  getMapOptions,
  linkedOverrideHasPrice,
  linkedTargetNames,
  MAX_LINKED_QUANTITY,
  priceLabelWithItems,
  resolveLinkedQuantity,
  sortBySort,
  sortPriceItems,
  type LinkedContentGroup,
  type PriceSortMode,
} from '@/domain/priceTree';
import { formatCents } from '@/domain/money';
import { formatTagTime, getCategoryTag, getTimedTag, isTimedExpired } from '@/domain/priceTags';
import { GameFormModal, GroupFormModal, HintFormModal, ItemFormModal, LinkedItemSettingsModal, type HintTarget } from './PriceModals';

const PRICE_TYPE_LABEL: Record<PriceItem['priceType'], string> = { fixed: '固定价', range: '范围价', free: '免费' };

function childActionLabel(group: PriceGroup): string {
  if (group.name.includes('地图')) return '添加子区域';
  if (group.name.includes('任务')) return '添加具体任务';
  return '添加子项';
}

export function PricePage() {
  const games = useAppStore((s) => s.games);
  const groups = useAppStore((s) => s.groups);
  const items = useAppStore((s) => s.items);
  const toggleGame = useAppStore((s) => s.toggleGame);
  const deleteGame = useAppStore((s) => s.deleteGame);
  const moveGame = useAppStore((s) => s.moveGame);
  const toggleGroup = useAppStore((s) => s.toggleGroup);
  const deleteGroup = useAppStore((s) => s.deleteGroup);
  const moveGroup = useAppStore((s) => s.moveGroup);
  const toggleItem = useAppStore((s) => s.toggleItem);
  const updateItem = useAppStore((s) => s.updateItem);
  const deleteItem = useAppStore((s) => s.deleteItem);
  const moveItem = useAppStore((s) => s.moveItem);

  const [searchParams, setSearchParams] = useSearchParams();
  const gameParam = searchParams.get('game');
  const focus = searchParams.get('focus');
  const sortedGames = useMemo(() => sortBySort(games), [games]);
  const [selectedId, setSelectedId] = useState<string | null>(gameParam ?? sortedGames[0]?.id ?? null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [childSortModes, setChildSortModes] = useState<Record<string, PriceSortMode>>({});
  const [expiredExpanded, setExpiredExpanded] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // 仅当存在尚未到期的限时标签时才按秒刷新；否则不创建定时器，避免整页每秒重渲染
    const nowMs = Date.now();
    setNow(nowMs);
    const hasPendingTimed = items.some((it) => {
      const tag = getTimedTag(it);
      if (!tag) return false;
      const ms = new Date(tag.expiresAt).getTime();
      return Number.isFinite(ms) && ms > nowMs;
    });
    if (!hasPendingTimed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [items]);

  useEffect(() => {
    if (gameParam && games.some((g) => g.id === gameParam) && gameParam !== selectedId) setSelectedId(gameParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameParam, games]);

  useEffect(() => {
    if (selectedId && !games.some((g) => g.id === selectedId)) {
      setSelectedId(sortedGames[0]?.id ?? null);
    }
  }, [games, selectedId, sortedGames]);

  useEffect(() => {
    if (!focus) return;
    const item = items.find((i) => i.id === focus);
    if (!item) return;
    if (item.gameId !== selectedId) setSelectedId(item.gameId);
    if (item.parentId) {
      const parentId = item.parentId;
      setExpanded((prev) => ({ ...prev, [parentId]: true }));
    }
    setHighlightId(focus);
    const t = setTimeout(() => {
      document.getElementById(`price-item-${focus}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 80);
    const t2 = setTimeout(() => setHighlightId(null), 2600);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const current = games.find((g) => g.id === selectedId) ?? null;
  const currentGroups = useMemo(() => (current ? sortBySort(groups.filter((g) => g.gameId === current.id)) : []), [groups, current]);
  const mapOptions = useMemo(() => getMapOptions(items, groups), [items, groups]);
  // 预计算价目索引：分组项目、子项与展示价格，避免渲染时反复全量扫描
  const priceIndex = useMemo(() => buildPriceIndex(items), [items]);
  const gameCounts = useMemo(() => {
    const counts = new Map<string, { groups: number; items: number }>();
    for (const g of groups) {
      const entry = counts.get(g.gameId) ?? { groups: 0, items: 0 };
      entry.groups += 1;
      counts.set(g.gameId, entry);
    }
    for (const it of items) {
      const entry = counts.get(it.gameId) ?? { groups: 0, items: 0 };
      entry.items += 1;
      counts.set(it.gameId, entry);
    }
    return counts;
  }, [groups, items]);

  const [gameModal, setGameModal] = useState<{ open: boolean; game: GameCategory | null }>({ open: false, game: null });
  const [groupModal, setGroupModal] = useState<{ open: boolean; group: PriceGroup | null }>({ open: false, group: null });
  const [itemModal, setItemModal] = useState<{
    open: boolean;
    groupId: string | null;
    item: PriceItem | null;
    parent: PriceItem | null;
  }>({ open: false, groupId: null, item: null, parent: null });
  const [hintModal, setHintModal] = useState<{ open: boolean; target: HintTarget | null }>({ open: false, target: null });
  const [linkSettingsModal, setLinkSettingsModal] = useState<{ open: boolean; sourceId: string | null; targetId: string | null }>({
    open: false,
    sourceId: null,
    targetId: null,
  });

  const selectGame = (id: string) => {
    setSelectedId(id);
    setSearchParams({ game: id });
  };

  const toggleExpanded = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleDeleteGame = async (game: GameCategory) => {
    const gs = groups.filter((g) => g.gameId === game.id);
    const its = items.filter((i) => i.gameId === game.id);
    const ok = await confirmDialog({
      title: `删除游戏分类「${game.name}」？`,
      message: `将同时删除该游戏下的 ${gs.length} 个分组、${its.length} 个价目项目。\n历史订单已保留价格快照，不受影响。\n删除后无法撤销。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteGame(game.id);
    toast.success(`已删除游戏分类「${game.name}」`);
  };

  const handleDeleteGroup = async (group: PriceGroup) => {
    const count = items.filter((i) => i.groupId === group.id).length;
    const ok = await confirmDialog({
      title: `删除价目分组「${group.name}」？`,
      message: `该分组下的 ${count} 个价目项目会一并删除。\n历史订单已保留价格快照，不受影响。\n删除后无法撤销。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteGroup(group.id);
    toast.success(`已删除分组「${group.name}」`);
  };

  const handleDeleteItem = async (item: PriceItem) => {
    const childCount = items.filter((i) => i.parentId === item.id).length;
    const ok = await confirmDialog({
      title: `删除价目项目「${item.name}」？`,
      message:
        childCount > 0
          ? `该组合项下的 ${childCount} 个子项也会一并删除。\n历史订单已保留价格快照，不受影响。\n删除后无法撤销。`
          : '历史订单已保留价格快照，不受影响。删除后无法撤销。',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteItem(item.id);
    toast.success(`已删除项目「${item.name}」`);
  };

  const toggleLinkedChild = (parent: PriceItem, target: PriceItem, childId: string, allChildren: PriceItem[]) => {
    const currentIds = parent.linkedItemChildIds?.[target.id] ?? allChildren.map((c) => c.id);
    const nextSet = new Set(currentIds);
    if (nextSet.has(childId)) nextSet.delete(childId);
    else nextSet.add(childId);
    const nextIds = allChildren.filter((c) => nextSet.has(c.id)).map((c) => c.id);
    updateItem(parent.id, {
      linkedItemChildIds: { ...(parent.linkedItemChildIds ?? {}), [target.id]: nextIds },
    });
  };

  const updateLinkedTargetQuantity = (parent: PriceItem, target: PriceItem, raw: string) => {
    const num = raw.trim() === '' ? 1 : Number(raw);
    if (!Number.isFinite(num)) return;
    const qty = Math.max(1, Math.min(MAX_LINKED_QUANTITY, Math.round(num)));
    updateItem(parent.id, {
      linkedItemQuantities: { ...(parent.linkedItemQuantities ?? {}), [target.id]: qty },
    });
  };

  const targetContentFor = (target: PriceItem, sortMode: PriceSortMode) => {
    const directChildren = sortPriceItems(
      getChildItems(items, target.id).filter((c) => c.enabled),
      groups,
      sortMode,
      items,
    );
    const sortGroup = (g: LinkedContentGroup): LinkedContentGroup => ({
      ...g,
      items: sortPriceItems(g.items, groups, sortMode, items),
      linkedGroups: g.linkedGroups?.map(sortGroup),
    });
    const linkedGroups = getLinkedContentGroups(target, items, groups, 1).map(sortGroup);
    const seen = new Set<string>();
    const leaves: PriceItem[] = [];
    for (const leaf of [...directChildren, ...flattenLinkedGroupLeaves(linkedGroups)]) {
      if (seen.has(leaf.id)) continue;
      seen.add(leaf.id);
      leaves.push(leaf);
    }
    return { directChildren, linkedGroups, leaves };
  };

  const renderLinkedLeafRow = (
    parent: PriceItem,
    topTarget: PriceItem,
    leaf: PriceItem,
    allLeaves: PriceItem[],
    selectedSet: Set<string>,
    keyPrefix: string,
    nestedDepth: number,
  ) => {
    const childChecked = selectedSet.has(leaf.id);
    return (
      <div
        key={`${keyPrefix}${leaf.id}`}
        data-testid={`price-linked-child-${parent.id}-${topTarget.id}-${keyPrefix}${leaf.id}`}
        className={`price-item-row child-row linked-leaf-row ${nestedDepth > 0 ? 'is-nested' : ''} ${childChecked ? '' : 'is-excluded'}`}
      >
        <span className="child-branch" aria-hidden="true">
          ↳
        </span>
        <input
          type="checkbox"
          className="linked-leaf-check"
          checked={childChecked}
          aria-label={`包含子项目 ${leaf.name}`}
          onChange={() => toggleLinkedChild(parent, topTarget, leaf.id, allLeaves)}
        />
        <div className="price-item-main">
          <div className="row row-wrap">
            <span className="price-item-name">{leaf.name}</span>
            <Badge
              tone={leaf.priceType === 'free' ? 'green' : leaf.priceType === 'range' ? 'violet' : 'blue'}
            >
              {PRICE_TYPE_LABEL[leaf.priceType]}
            </Badge>
            {getItemMapName(leaf, items) && <Badge tone="blue">地图：{getItemMapName(leaf, items)}</Badge>}
            {!leaf.enabled && <Badge tone="amber">已停用</Badge>}
          </div>
          {(leaf.description || leaf.note) && (
            <div className="price-item-desc">{[leaf.description, leaf.note].filter(Boolean).join(' · ')}</div>
          )}
        </div>
        <div className="price-item-price mono-num">
          {priceLabelWithItems(leaf, items)}
          {leaf.unit && <span className="price-unit"> / {leaf.unit}</span>}
        </div>
      </div>
    );
  };

  const renderNestedGroup = (
    parent: PriceItem,
    topTarget: PriceItem,
    g: LinkedContentGroup,
    allLeaves: PriceItem[],
    selectedSet: Set<string>,
    pathKey: string,
    depth: number,
  ) => {
    if (!g.isBundle) {
      return g.items.map((leaf) =>
        renderLinkedLeafRow(parent, topTarget, leaf, allLeaves, selectedSet, `${pathKey}${g.target.id}-`, depth),
      );
    }
    const expandKey = `linked-sub:${parent.id}:${topTarget.id}:${pathKey}:${g.target.id}`;
    const isExpanded = !!expanded[expandKey];
    const groupLeaves = flattenLinkedGroupLeaves([g]);
    const selectedCount = groupLeaves.filter((leaf) => selectedSet.has(leaf.id)).length;
    const groupName = groups.find((gr) => gr.id === g.target.groupId)?.name ?? '';
    const hasStoredSelection = Object.prototype.hasOwnProperty.call(parent.linkedItemChildIds ?? {}, topTarget.id);
    return (
      <Fragment key={`${pathKey}${g.target.id}`}>
        <div
          data-testid={`price-linked-subgroup-${parent.id}-${topTarget.id}-${pathKey}${g.target.id}`}
          className={`price-item-row child-row linked-subgroup-row ${depth > 0 ? 'is-nested' : ''}`}
        >
          <button
            type="button"
            className="child-toggle"
            aria-label={`${isExpanded ? '收起' : '展开'}子项 ${g.target.name}`}
            aria-expanded={isExpanded}
            onClick={() => toggleExpanded(expandKey)}
          >
            <Icon name={isExpanded ? 'down' : 'chevronRight'} size={15} />
          </button>
          <div className="price-item-main">
            <div className="row row-wrap">
              <span className="price-item-name">{g.target.name}</span>
              <Badge tone="violet">关联项目{groupName ? ` · ${groupName}` : ''}</Badge>
              <Badge tone={topTarget.allowLinkedChildSelection || hasStoredSelection ? 'blue' : 'neutral'}>
                {topTarget.allowLinkedChildSelection || hasStoredSelection
                  ? `已选 ${selectedCount}/${groupLeaves.length} 子项`
                  : `全部 ${groupLeaves.length} 个子项`}
              </Badge>
              {g.quantity > 1 && <Badge tone="amber">数量 ×{g.quantity}</Badge>}
              {!g.target.enabled && <Badge tone="amber">已停用</Badge>}
            </div>
            {(g.target.description || g.target.note) && (
              <div className="price-item-desc">{[g.target.description, g.target.note].filter(Boolean).join(' · ')}</div>
            )}
          </div>
        </div>
        {isExpanded && (
          <div
            className="price-linked-subgroup-children"
            data-testid={`price-linked-subgroup-children-${parent.id}-${topTarget.id}-${pathKey}${g.target.id}`}
          >
            {g.items.map((leaf) =>
              renderLinkedLeafRow(parent, topTarget, leaf, allLeaves, selectedSet, `${pathKey}${g.target.id}-`, depth + 1),
            )}
            {(g.linkedGroups ?? []).map((sub) =>
              renderNestedGroup(parent, topTarget, sub, allLeaves, selectedSet, `${pathKey}${g.target.id}-`, depth + 1),
            )}
          </div>
        )}
      </Fragment>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2 className="page-title">价目表管理</h2>
          <p className="page-desc">
            按游戏分类维护独立价目表。组合项（大区 / 任务分类等）支持下拉 / 展开子项，价格自动等于启用子项合计；修改只影响之后新加入订单的项目，历史订单保留保存时的价格快照。
          </p>
        </div>
        <div className="page-head-actions">
          <Button variant="primary" icon="plus" onClick={() => setGameModal({ open: true, game: null })}>
            新建游戏分类
          </Button>
        </div>
      </div>

      <div className="price-layout">
        <GlassCard className="game-list-card">
          <div className="section-head">
            <h3 className="section-title">游戏分类</h3>
            <span className="muted">{games.length} 个</span>
          </div>
          {sortedGames.length === 0 ? (
            <EmptyState
              icon="price"
              title="还没有游戏分类"
              description="新建游戏分类后，可为它添加独立的分组和价目项目。"
              actions={
                <Button variant="primary" icon="plus" onClick={() => setGameModal({ open: true, game: null })}>
                  新建游戏分类
                </Button>
              }
            />
          ) : (
            <div className="game-list">
              {sortedGames.map((g, idx) => {
                const stat = gameCounts.get(g.id) ?? { groups: 0, items: 0 };
                const groupCount = stat.groups;
                const itemCount = stat.items;
                return (
                  <div key={g.id} className={`game-item ${selectedId === g.id ? 'active' : ''} ${g.enabled ? '' : 'is-disabled'}`}>
                    <button type="button" className="game-item-select" onClick={() => selectGame(g.id)} aria-current={selectedId === g.id}>
                      <span className="game-item-name">
                        {g.name}
                        {!g.enabled && <Badge tone="amber">已停用</Badge>}
                      </span>
                      <span className="game-item-meta">
                        {groupCount} 个分组 · {itemCount} 个项目
                      </span>
                    </button>
                    <div className="game-item-controls">
                      <Toggle checked={g.enabled} onChange={(v) => toggleGame(g.id, v)} label={`启用游戏分类 ${g.name}`} />
                      <IconButton icon="up" label="上移" disabled={idx === 0} onClick={() => moveGame(g.id, -1)} />
                      <IconButton icon="down" label="下移" disabled={idx === sortedGames.length - 1} onClick={() => moveGame(g.id, 1)} />
                      <IconButton icon="edit" label="编辑游戏分类" onClick={() => setGameModal({ open: true, game: g })} />
                      <IconButton icon="trash" label="删除游戏分类" tone="danger" onClick={() => handleDeleteGame(g)} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>

        <div className="price-detail stack">
          {!current ? (
            <GlassCard>
              <EmptyState icon="price" title="请选择或新建一个游戏分类" description="每个游戏分类拥有独立价目分组和价目项目。" />
            </GlassCard>
          ) : (
            <>
              <GlassCard className="price-game-head">
                <div className="grow">
                  <div className="row row-wrap">
                    <h3 className="section-title">{current.name}</h3>
                    {current.enabled ? <Badge tone="green">启用中</Badge> : <Badge tone="amber">已停用</Badge>}
                  </div>
                  <div className="price-game-note-row">
                    {current.note && <p className="page-desc">{current.note}</p>}
                    <button
                      type="button"
                      className="link-btn hint-edit-link"
                      aria-label={`编辑游戏提示 ${current.name}`}
                      onClick={() => setHintModal({ open: true, target: { kind: 'game', game: current } })}
                    >
                      {current.note ? '编辑提示' : '添加提示'}
                    </button>
                  </div>
                </div>
                <Button variant="primary" icon="plus" onClick={() => setGroupModal({ open: true, group: null })}>
                  新建分组
                </Button>
              </GlassCard>

              {currentGroups.length === 0 ? (
                <GlassCard>
                  <EmptyState
                    icon="price"
                    title="该游戏还没有价目分组"
                    description="先新建分组（如“托管”“任务”），再在分组下添加价目项目。"
                    actions={
                      <Button variant="primary" icon="plus" onClick={() => setGroupModal({ open: true, group: null })}>
                        新建分组
                      </Button>
                    }
                  />
                </GlassCard>
              ) : (
                currentGroups.map((group, gi) => {
                  const groupItems = priceIndex.byGroup.get(group.id) ?? [];
                  const topItems = priceIndex.topByGroup.get(group.id) ?? [];
                  const activeTopItems = topItems.filter((item) => !isTimedExpired(item, now));
                  const expiredTopItems = topItems.filter((item) => isTimedExpired(item, now));
                  const isExpiredExpanded = !!expiredExpanded[group.id];
                  const visibleTopItems = isExpiredExpanded ? [...activeTopItems, ...expiredTopItems] : activeTopItems;
                  const addChildLabel = childActionLabel(group);
                  return (
                    <GlassCard key={group.id} className={`group-card ${group.enabled ? '' : 'is-disabled'}`}>
                      <div className="group-head">
                        <div className="grow">
                          <div className="row row-wrap">
                            <h4 className="group-title">{group.name}</h4>
                            {!group.enabled && <Badge tone="amber">已停用</Badge>}
                            <span className="muted group-count">{groupItems.length} 个项目</span>
                          </div>
                          <div className="group-note-row">
                            {group.note && <div className="group-note">{group.note}</div>}
                            <button
                              type="button"
                              className="link-btn hint-edit-link"
                              aria-label={`编辑分组提示 ${group.name}`}
                              onClick={() => setHintModal({ open: true, target: { kind: 'group', group } })}
                            >
                              {group.note ? '编辑提示' : '添加提示'}
                            </button>
                          </div>
                        </div>
                        <div className="group-controls">
                          <Toggle checked={group.enabled} onChange={(v) => toggleGroup(group.id, v)} label={`启用分组 ${group.name}`} />
                          <IconButton icon="up" label="分组上移" disabled={gi === 0} onClick={() => moveGroup(group.id, -1)} />
                          <IconButton icon="down" label="分组下移" disabled={gi === currentGroups.length - 1} onClick={() => moveGroup(group.id, 1)} />
                          <IconButton icon="edit" label="编辑分组" onClick={() => setGroupModal({ open: true, group })} />
                          <IconButton icon="trash" label="删除分组" tone="danger" onClick={() => handleDeleteGroup(group)} />
                          <Button
                            size="sm"
                            icon="plus"
                            onClick={() => setItemModal({ open: true, groupId: group.id, item: null, parent: null })}
                          >
                            添加项目
                          </Button>
                        </div>
                      </div>

                      {topItems.length === 0 ? (
                        <div className="group-empty">该分组暂无价目项目，点击「添加项目」新建。</div>
                      ) : (
                        <>
                          {expiredTopItems.length > 0 && (
                            <div className="expired-items-bar">
                              <button
                                type="button"
                                className="link-btn expired-items-toggle"
                                aria-label={`${isExpiredExpanded ? '收起' : '展开'}已到期项目 ${group.name}`}
                                aria-expanded={isExpiredExpanded}
                                onClick={() =>
                                  setExpiredExpanded((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                                }
                              >
                                <Icon name={isExpiredExpanded ? 'down' : 'chevronRight'} size={14} />
                                {isExpiredExpanded ? '收起' : '展开'}已到期项目（{expiredTopItems.length}）
                              </button>
                            </div>
                          )}
                          <div className="price-items">
                          {visibleTopItems.map((item, ii) => {
                            const children = priceIndex.childrenByParent.get(item.id) ?? [];
                            const timedTag = getTimedTag(item);
                            const categoryTag = getCategoryTag(item);
                            const expiredTimed = isTimedExpired(item, now);
                            const isBundle = item.autoPrice === 'sum-children' || children.length > 0;
                            const linkedTargets = getLinkedTargets(item, items);
                            const hasLinkedTargets = linkedTargets.length > 0;
                            const hasDropdown = children.length > 0 || hasLinkedTargets;
                            const isExpanded = !!expanded[item.id];
                            const childSortMode = childSortModes[item.id] ?? 'original';
                            const sortedChildren = sortPriceItems(children, groups, childSortMode, items);
                            const sortedLinkedTargets = sortPriceItems(linkedTargets, groups, childSortMode, items);
                            return (
                              <Fragment key={item.id}>
                                <div
                                  id={`price-item-${item.id}`}
                                  className={`price-item-row ${item.enabled ? '' : 'is-disabled'} ${highlightId === item.id ? 'highlight' : ''}`}
                                >
                                  {hasDropdown ? (
                                    <button
                                      type="button"
                                      className="child-toggle"
                                      aria-label={`${isExpanded ? '收起' : '展开'}子项 ${item.name}`}
                                      aria-expanded={isExpanded}
                                      onClick={() => toggleExpanded(item.id)}
                                    >
                                      <Icon name={isExpanded ? 'down' : 'chevronRight'} size={15} />
                                    </button>
                                  ) : (
                                    <span className="child-toggle-spacer" aria-hidden="true" />
                                  )}
                                  <div className="price-item-main">
                                    <div className="row row-wrap">
                                      <span className="price-item-name">{item.name}</span>
                                      {timedTag && (
                                        <Badge tone={expiredTimed ? 'amber' : 'violet'}>
                                          限时：{formatTagTime(timedTag.expiresAt)}
                                          {expiredTimed ? '（已到期）' : ''}
                                        </Badge>
                                      )}
                                      {categoryTag && <Badge tone="green">类型：{categoryTag.label}</Badge>}
                                      {!hasLinkedTargets &&
                                        (isBundle ? (
                                          <Badge tone="violet">组合项 · 子项合计</Badge>
                                        ) : (
                                          <Badge tone={item.priceType === 'free' ? 'green' : item.priceType === 'range' ? 'violet' : 'blue'}>
                                            {PRICE_TYPE_LABEL[item.priceType]}
                                          </Badge>
                                        ))}
                                      {!hasLinkedTargets && getLinkedItemIds(item).length > 0 && (
                                        <Badge tone="violet">关联：{linkedTargetNames(item, items)}</Badge>
                                      )}
                                      {!hasLinkedTargets && item.allowLinkedQuantity && <Badge tone="amber">关联可设数量</Badge>}
                                      {!hasLinkedTargets && item.allowLinkedChildSelection && (
                                        <Badge tone="amber">关联可选子项</Badge>
                                      )}
                                      {!item.enabled && <Badge tone="amber">已停用</Badge>}
                                      {!hasLinkedTargets && isBundle && (
                                        <span className="muted child-count">
                                          {children.length > 0 ? `${children.length} 个子项` : '暂无子项'}
                                        </span>
                                      )}
                                    </div>
                                    {(item.description || item.note) && (
                                      <div className="price-item-desc" data-testid={`price-item-desc-${item.id}`}>
                                        {[item.description, item.note].filter(Boolean).join(' · ')}
                                      </div>
                                    )}
                                  </div>
                                  <div className="price-item-price mono-num">
                                    {priceIndex.labels.get(item.id) ?? ''}
                                    {item.unit && <span className="price-unit"> / {item.unit}</span>}
                                  </div>
                                  <div className="price-item-controls">
                                    <Toggle checked={item.enabled} onChange={(v) => toggleItem(item.id, v)} label={`启用项目 ${item.name}`} />
                                    <IconButton icon="up" label="项目上移" disabled={ii === 0} onClick={() => moveItem(item.id, -1)} />
                                    <IconButton icon="down" label="项目下移" disabled={ii === visibleTopItems.length - 1} onClick={() => moveItem(item.id, 1)} />
                                    <Button
                                      size="sm"
                                      icon="plus"
                                      onClick={() => setItemModal({ open: true, groupId: group.id, item: null, parent: item })}
                                    >
                                      {addChildLabel}
                                    </Button>
                                    <Button
                                      size="sm"
                                      icon="note"
                                      aria-label={`编辑提示 ${item.name}`}
                                      onClick={() => setHintModal({ open: true, target: { kind: 'item', item } })}
                                    >
                                      编辑提示
                                    </Button>
                                    <IconButton
                                      icon="edit"
                                      label="编辑项目"
                                      onClick={() => setItemModal({ open: true, groupId: group.id, item, parent: null })}
                                    />
                                    <IconButton icon="trash" label="删除项目" tone="danger" onClick={() => handleDeleteItem(item)} />
                                  </div>
                                </div>
                                {hasDropdown && isExpanded && (
                                  <div className="price-children" data-testid={`price-children-${item.id}`}>
                                    <div className="price-children-toolbar">
                                      <label className="muted" htmlFor={`child-sort-${item.id}`}>
                                        子项排序
                                      </label>
                                      <Select
                                        id={`child-sort-${item.id}`}
                                        aria-label={`子项排序 ${item.name}`}
                                        value={childSortMode}
                                        onChange={(e) =>
                                          setChildSortModes((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value as PriceSortMode,
                                          }))
                                        }
                                      >
                                        <option value="original">原顺序</option>
                                        <option value="group">按分组</option>
                                        <option value="price">按价格</option>
                                        <option value="alpha">按字母</option>
                                        <option value="numeric">按数字序号</option>
                                      </Select>
                                    </div>
                                    {sortedChildren.map((child, ci) => (
                                        <div
                                          key={child.id}
                                          id={`price-item-${child.id}`}
                                          data-testid={`price-child-${child.id}`}
                                          className={`price-item-row child-row ${child.enabled ? '' : 'is-disabled'} ${highlightId === child.id ? 'highlight' : ''}`}
                                        >
                                          <span className="child-branch" aria-hidden="true">
                                            ↳
                                          </span>
                                          <input
                                            type="checkbox"
                                            className="linked-leaf-check child-check"
                                            checked={child.enabled}
                                            aria-label={`勾选子项 ${child.name}`}
                                            onChange={(e) => toggleItem(child.id, e.target.checked)}
                                          />
                                          <div className="price-item-main">
                                            <div className="row row-wrap">
                                              <span className="price-item-name">{child.name}</span>
                                              {getCategoryTag(child) && (
                                                <Badge tone="green">类型：{getCategoryTag(child)!.label}</Badge>
                                              )}
                                              <Badge tone={child.priceType === 'free' ? 'green' : 'blue'}>{PRICE_TYPE_LABEL[child.priceType]}</Badge>
                                              {getLinkedItemIds(child).length > 0 && (
                                                <Badge tone="violet">
                                                  关联：{linkedTargetNames(child, items)}
                                                </Badge>
                                              )}
                                              {getItemMapName(child, items) && (
                                                <Badge tone="blue">地图：{getItemMapName(child, items)}</Badge>
                                              )}
                                              {!child.enabled && <Badge tone="amber">已停用</Badge>}
                                            </div>
                                            {(child.description || child.note) && (
                                              <div className="price-item-desc" data-testid={`price-item-desc-${child.id}`}>
                                                {[child.description, child.note].filter(Boolean).join(' · ')}
                                              </div>
                                            )}
                                          </div>
                                          <div className="price-item-price mono-num">
                                            {priceIndex.labels.get(child.id) ?? ''}
                                            {child.unit && <span className="price-unit"> / {child.unit}</span>}
                                          </div>
                                          <div className="price-item-controls">
                                            <Toggle
                                              checked={child.enabled}
                                              onChange={(v) => toggleItem(child.id, v)}
                                              label={`启用项目 ${child.name}`}
                                            />
                                            <IconButton icon="up" label="项目上移" disabled={ci === 0} onClick={() => moveItem(child.id, -1)} />
                                            <IconButton
                                              icon="down"
                                              label="项目下移"
                                              disabled={ci === children.length - 1}
                                              onClick={() => moveItem(child.id, 1)}
                                            />
                                            <Button
                                              size="sm"
                                              icon="note"
                                              aria-label={`编辑提示 ${child.name}`}
                                              onClick={() => setHintModal({ open: true, target: { kind: 'item', item: child } })}
                                            >
                                              编辑提示
                                            </Button>
                                            <IconButton
                                              icon="edit"
                                              label="编辑项目"
                                              onClick={() => setItemModal({ open: true, groupId: group.id, item: child, parent: item })}
                                            />
                                            <IconButton icon="trash" label="删除项目" tone="danger" onClick={() => handleDeleteItem(child)} />
                                          </div>
                                        </div>
                                    ))}
                                    {sortedLinkedTargets.map((target) => {
                                      const content = targetContentFor(target, childSortMode);
                                      const linkOverride = getLinkedOverride(item, target.id);
                                      const overrideHasPrice = linkedOverrideHasPrice(linkOverride);
                                      const targetIsBundle =
                                        !overrideHasPrice &&
                                        (content.directChildren.length > 0 || content.linkedGroups.length > 0);
                                      const linkedKey = `linked:${item.id}:${target.id}`;
                                      const targetExpanded = !!expanded[linkedKey];
                                      const hasStoredSelection = Object.prototype.hasOwnProperty.call(
                                        item.linkedItemChildIds ?? {},
                                        target.id,
                                      );
                                      const selectedChildIds =
                                        item.linkedItemChildIds?.[target.id] ?? content.leaves.map((c) => c.id);
                                      const selectedSet = new Set(selectedChildIds);
                                      const selectedCount = content.leaves.filter((c) => selectedSet.has(c.id)).length;
                                      const qty = resolveLinkedQuantity(target, item.linkedItemQuantities);
                                      const targetTotal = getLinkedTargetCents(item, target, items);
                                      const targetGroupName = groups.find((g) => g.id === target.groupId)?.name ?? '';
                                      const displayUnit =
                                        linkOverride?.unit !== undefined ? linkOverride.unit : target.unit;
                                      const priceText = overrideHasPrice
                                        ? linkOverride!.priceType === 'free'
                                          ? '免费'
                                          : linkOverride!.priceType === 'range'
                                            ? `${formatCents(linkOverride!.minPrice ?? 0)}–${formatCents(linkOverride!.maxPrice ?? 0)}`
                                            : formatCents(targetTotal)
                                        : formatCents(targetTotal);
                                      return (
                                        <Fragment key={`linked-${target.id}`}>
                                          <div
                                            data-testid={`price-linked-target-${item.id}-${target.id}`}
                                            className={`price-item-row child-row price-linked-target-row ${target.enabled ? '' : 'is-disabled'}`}
                                          >
                                            {targetIsBundle ? (
                                              <button
                                                type="button"
                                                className="child-toggle"
                                                aria-label={`${targetExpanded ? '收起' : '展开'}子项 ${target.name}`}
                                                aria-expanded={targetExpanded}
                                                onClick={() => toggleExpanded(linkedKey)}
                                              >
                                                <Icon name={targetExpanded ? 'down' : 'chevronRight'} size={15} />
                                              </button>
                                            ) : (
                                              <span className="child-toggle-spacer" aria-hidden="true" />
                                            )}
                                            <div className="price-item-main">
                                              <div className="row row-wrap">
                                                <span className="price-item-name">{target.name}</span>
                                                <Badge tone="violet">
                                                  关联项目{targetGroupName ? ` · ${targetGroupName}` : ''}
                                                </Badge>
                                                {targetIsBundle && (
                                                  <Badge tone={target.allowLinkedChildSelection || hasStoredSelection ? 'blue' : 'neutral'}>
                                                    {target.allowLinkedChildSelection || hasStoredSelection
                                                      ? `已选 ${selectedCount}/${content.leaves.length} 子项`
                                                      : `全部 ${content.leaves.length} 个子项`}
                                                  </Badge>
                                                )}
                                                {qty > 1 && <Badge tone="amber">数量 ×{qty}</Badge>}
                                                {overrideHasPrice && <Badge tone="amber">自定义价格</Badge>}
                                                {linkOverride?.unit !== undefined && (
                                                  <Badge tone="blue">自定义单位：{linkOverride.unit}</Badge>
                                                )}
                                                {!target.enabled && <Badge tone="amber">已停用</Badge>}
                                              </div>
                                              {(target.description || target.note) && (
                                                <div className="price-item-desc">
                                                  {[target.description, target.note].filter(Boolean).join(' · ')}
                                                </div>
                                              )}
                                            </div>
                                            <div className="price-item-price mono-num">
                                              {priceText}
                                              {displayUnit && qty <= 1 && <span className="price-unit"> / {displayUnit}</span>}
                                            </div>
                                            <div className="price-item-controls">
                                              {target.allowLinkedQuantity && (
                                                <label className="linked-target-qty">
                                                  <span>数量</span>
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={MAX_LINKED_QUANTITY}
                                                    step={1}
                                                    value={qty}
                                                    aria-label={`关联 ${target.name} 数量`}
                                                    onChange={(e) =>
                                                      updateLinkedTargetQuantity(item, target, e.target.value)
                                                    }
                                                  />
                                                </label>
                                              )}
                                              <IconButton
                                                icon="edit"
                                                label="关联设置"
                                                onClick={() =>
                                                  setLinkSettingsModal({ open: true, sourceId: item.id, targetId: target.id })
                                                }
                                              />
                                            </div>
                                          </div>
                                          {targetIsBundle && targetExpanded && (
                                            <div
                                              className="price-linked-target-children"
                                              data-testid={`price-linked-children-${item.id}-${target.id}`}
                                            >
                                              {content.directChildren.map((child) =>
                                                renderLinkedLeafRow(
                                                  item,
                                                  target,
                                                  child,
                                                  content.leaves,
                                                  selectedSet,
                                                  '',
                                                  0,
                                                ),
                                              )}
                                              {content.linkedGroups.map((g) =>
                                                renderNestedGroup(
                                                  item,
                                                  target,
                                                  g,
                                                  content.leaves,
                                                  selectedSet,
                                                  '',
                                                  0,
                                                ),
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
                        </>
                      )}
                    </GlassCard>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>

      <GameFormModal open={gameModal.open} game={gameModal.game} onClose={() => setGameModal({ open: false, game: null })} />
      {current && (
        <>
          <GroupFormModal
            open={groupModal.open}
            group={groupModal.group}
            gameId={current.id}
            onClose={() => setGroupModal({ open: false, group: null })}
          />
          <ItemFormModal
            open={itemModal.open}
            item={itemModal.item}
            parent={itemModal.parent}
            defaultGroupId={itemModal.groupId}
            gameId={current.id}
            groups={groups}
            items={items}
            mapOptions={mapOptions}
            onClose={() => setItemModal({ open: false, groupId: null, item: null, parent: null })}
          />
        </>
      )}
      <HintFormModal
        open={hintModal.open}
        target={hintModal.target}
        onClose={() => setHintModal({ open: false, target: null })}
      />
      <LinkedItemSettingsModal
        open={linkSettingsModal.open}
        source={linkSettingsModal.sourceId ? items.find((i) => i.id === linkSettingsModal.sourceId) ?? null : null}
        target={linkSettingsModal.targetId ? items.find((i) => i.id === linkSettingsModal.targetId) ?? null : null}
        onClose={() => setLinkSettingsModal({ open: false, sourceId: null, targetId: null })}
      />
    </>
  );
}
