import { useLayoutEffect, useMemo, useState, type FormEvent } from 'react';
import type { GameCategory, LinkedItemOverride, PriceGroup, PriceItem, PriceType } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import {
  CATEGORY_TAG_MAX_LENGTH,
  fromLocalDateTimeInput,
  getCategoryTag,
  getTimedTag,
  normalizeItemTags,
  toLocalDateTimeInput,
} from '@/domain/priceTags';
import { toast } from '@/store/uiStore';
import { Badge, Button, Field, Modal, MoneyInput, SearchInput, SegmentedControl, Select, TextArea, TextInput, Toggle } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { Cents } from '@/data/types';
import {
  getChildItems,
  flattenLinkedGroupLeaves,
  getLinkedContentLeafIds,
  getLinkedContentGroups,
  getLinkedOverride,
  getItemMapName,
  getLinkedItemIds,
  getLinkedTargetCents,
  getLinkTargetOptions,
  linkedOverrideHasPrice,
  MAX_LINKED_QUANTITY,
  priceLabelWithItems,
  resolveLinkedQuantity,
  sortPriceItems,
  targetHasSelectableContent,
  type LinkedContentGroup,
  type PriceSortMode,
} from '@/domain/priceTree';
import { formatCents } from '@/domain/money';

const UNIT_SUGGESTIONS = ['月', '个', '进程', '图', '次', '套', '份', '小时'];
const CATEGORY_TAG_SUGGESTIONS = ['主线', '支线', '角色', '日常', '周常', '活动', '探索', '收集', '其他'];

// ---------- Game ----------
export function GameFormModal({
  open,
  onClose,
  game,
}: {
  open: boolean;
  onClose: () => void;
  game: GameCategory | null;
}) {
  const addGame = useAppStore((s) => s.addGame);
  const updateGame = useAppStore((s) => s.updateGame);
  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    setName(game?.name ?? '');
    setEnabled(game?.enabled ?? true);
    setNote(game?.note ?? '');
    setError(null);
  }, [open, game]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const res = game ? updateGame(game.id, { name, enabled, note }) : addGame({ name, enabled, note });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(game ? '游戏分类已更新' : '游戏分类已新建');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={game ? '编辑游戏分类' : '新建游戏分类'}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="game-form">
            保存
          </Button>
        </>
      }
    >
      <form id="game-form" className="stack" onSubmit={submit}>
        <Field label="游戏名称" required error={error} htmlFor="game-name">
          <TextInput
            id="game-name"
            data-autofocus
            value={name}
            maxLength={40}
            placeholder="例如：终末地"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label="备注">
          <TextArea value={note} rows={2} placeholder="可选" onChange={(e) => setNote(e.target.value)} />
        </Field>
        <label className="row toggle-row">
          <Toggle checked={enabled} onChange={setEnabled} label="启用游戏分类" />
          <span>启用（停用后不会出现在新建订单中）</span>
        </label>
      </form>
    </Modal>
  );
}

// ---------- Group ----------
export function GroupFormModal({
  open,
  onClose,
  gameId,
  group,
}: {
  open: boolean;
  onClose: () => void;
  gameId: string;
  group: PriceGroup | null;
}) {
  const addGroup = useAppStore((s) => s.addGroup);
  const updateGroup = useAppStore((s) => s.updateGroup);
  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    setName(group?.name ?? '');
    setEnabled(group?.enabled ?? true);
    setNote(group?.note ?? '');
    setError(null);
  }, [open, group]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const res = group ? updateGroup(group.id, { name, enabled, note }) : addGroup({ gameId, name, enabled, note });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(group ? '价目分组已更新' : '价目分组已新建');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={group ? '编辑价目分组' : '新建价目分组'}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="group-form">
            保存
          </Button>
        </>
      }
    >
      <form id="group-form" className="stack" onSubmit={submit}>
        <Field label="分组名称" required error={error} htmlFor="group-name">
          <TextInput
            id="group-name"
            data-autofocus
            value={name}
            maxLength={40}
            placeholder="例如：托管"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label="备注">
          <TextArea value={note} rows={2} placeholder="可选" onChange={(e) => setNote(e.target.value)} />
        </Field>
        <label className="row toggle-row">
          <Toggle checked={enabled} onChange={setEnabled} label="启用分组" />
          <span>启用（停用后不会出现在新建订单中）</span>
        </label>
      </form>
    </Modal>
  );
}

// ---------- Item ----------
export function ItemFormModal({
  open,
  onClose,
  gameId,
  defaultGroupId,
  item,
  groups,
  items = [],
  parent = null,
  mapOptions = [],
}: {
  open: boolean;
  onClose: () => void;
  gameId: string;
  defaultGroupId: string | null;
  item: PriceItem | null;
  groups: PriceGroup[];
  items?: PriceItem[];
  parent?: PriceItem | null;
  mapOptions?: PriceItem[];
}) {
  const addItem = useAppStore((s) => s.addItem);
  const updateItem = useAppStore((s) => s.updateItem);
  const gameGroups = groups.filter((g) => g.gameId === gameId);
  const parentGroup = parent ? gameGroups.find((g) => g.id === parent.groupId) : null;
  // 所有分组的子项都支持选择所属地图 / 类别，便于灵活归类与检索
  const showMapField = !!parent;

  const [groupId, setGroupId] = useState('');
  const [name, setName] = useState('');
  const [priceType, setPriceType] = useState<PriceType>('fixed');
  const [price, setPrice] = useState<Cents | null>(null);
  const [minPrice, setMinPrice] = useState<Cents | null>(null);
  const [maxPrice, setMaxPrice] = useState<Cents | null>(null);
  const [unit, setUnit] = useState('');
  const [bundle, setBundle] = useState(false);
  const [mapId, setMapId] = useState('');
  const [linkedItemIds, setLinkedItemIds] = useState<string[]>([]);
  const [linkedQuantities, setLinkedQuantities] = useState<Record<string, number>>({});
  const [linkedChildSelections, setLinkedChildSelections] = useState<Record<string, string[]>>({});
  const [collapsedChildTargets, setCollapsedChildTargets] = useState<Record<string, boolean>>({});
  const [linkSortMode, setLinkSortMode] = useState<PriceSortMode>('group');
  const [linkKeyword, setLinkKeyword] = useState('');
  const [allowLinkedQuantity, setAllowLinkedQuantity] = useState(false);
  const [allowLinkedChildSelection, setAllowLinkedChildSelection] = useState(false);
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [timedTagEnabled, setTimedTagEnabled] = useState(false);
  const [timedExpiresAt, setTimedExpiresAt] = useState('');
  const [categoryTag, setCategoryTag] = useState('');
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    setGroupId(parent?.groupId ?? item?.groupId ?? defaultGroupId ?? gameGroups[0]?.id ?? '');
    setName(item?.name ?? '');
    setPriceType(item?.priceType ?? 'fixed');
    setPrice(item?.price ?? null);
    setMinPrice(item?.minPrice ?? null);
    setMaxPrice(item?.maxPrice ?? null);
    setUnit(item?.unit ?? parent?.unit ?? '');
    setBundle(!parent && item?.autoPrice === 'sum-children');
    setMapId(item?.mapId ?? '');
    setLinkedItemIds(item ? getLinkedItemIds(item) : []);
    setLinkedQuantities(item?.linkedItemQuantities ?? {});
    setLinkedChildSelections(item?.linkedItemChildIds ?? {});
    setCollapsedChildTargets({});
    setLinkSortMode('group');
    setLinkKeyword('');
    setAllowLinkedQuantity(item?.allowLinkedQuantity ?? false);
    setAllowLinkedChildSelection(item?.allowLinkedChildSelection ?? false);
    setDescription(item?.description ?? '');
    setNote(item?.note ?? '');
    setEnabled(item?.enabled ?? true);
    const timedTag = getTimedTag(item);
    setTimedTagEnabled(!!timedTag);
    setTimedExpiresAt(toLocalDateTimeInput(timedTag?.expiresAt));
    setCategoryTag(getCategoryTag(item)?.label ?? '');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item, defaultGroupId, parent]);

  const linkOptions = useMemo(
    () => getLinkTargetOptions(items, groups, gameId, parent?.id ?? '', item?.id ?? null),
    [parent, items, groups, gameId, item],
  );
  const linkedTargets = useMemo(() => {
    const idSet = new Set(linkedItemIds);
    return items.filter((i) => idSet.has(i.id));
  }, [items, linkedItemIds]);
  const orderedLinkOptions = useMemo(() => {
    const byId = new Map(linkOptions.map((o) => [o.item.id, o]));
    return sortPriceItems(
      linkOptions.map((o) => o.item),
      groups,
      linkSortMode,
      items,
    ).map((item) => byId.get(item.id)!);
  }, [linkOptions, groups, linkSortMode, items]);
  const sortGroupTree = (g: LinkedContentGroup): LinkedContentGroup => ({
    ...g,
    items: sortPriceItems(g.items, groups, linkSortMode, items),
    linkedGroups: g.linkedGroups?.map(sortGroupTree),
  });
  const contentForTarget = (target: PriceItem) => {
    const directChildren = sortPriceItems(
      getChildItems(items, target.id).filter((c) => c.enabled),
      groups,
      linkSortMode,
      items,
    );
    const linkedGroups = getLinkedContentGroups(target, items, groups, 1).map(sortGroupTree);
    const seen = new Set<string>();
    const leaves: PriceItem[] = [];
    for (const leaf of [...directChildren, ...flattenLinkedGroupLeaves(linkedGroups)]) {
      if (seen.has(leaf.id)) continue;
      seen.add(leaf.id);
      leaves.push(leaf);
    }
    return { directChildren, linkedGroups, leaves };
  };
  // 缓存每个可选关联项目的子项内容：搜索 / 勾选 / 排序时避免重复递归计算
  const linkContents = useMemo(() => {
    const map = new Map<string, ReturnType<typeof contentForTarget>>();
    for (const { item: target } of orderedLinkOptions) map.set(target.id, contentForTarget(target));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderedLinkOptions, items, groups, linkSortMode]);
  const linkKeywordTrimmed = linkKeyword.trim().toLowerCase();
  const visibleLinkOptions = useMemo(() => {
    if (!linkKeywordTrimmed) return orderedLinkOptions;
    return orderedLinkOptions.filter(({ item: target, groupName }) => {
      if (target.name.toLowerCase().includes(linkKeywordTrimmed)) return true;
      if (groupName.toLowerCase().includes(linkKeywordTrimmed)) return true;
      const content = linkContents.get(target.id);
      return !!content && content.leaves.some((leaf) => leaf.name.toLowerCase().includes(linkKeywordTrimmed));
    });
  }, [orderedLinkOptions, linkKeywordTrimmed, linkContents]);
  const linkedSource = { linkedItemQuantities: linkedQuantities, linkedItemChildIds: linkedChildSelections };
  const linkedTotal = linkedTargets.reduce((sum, target) => sum + getLinkedTargetCents(linkedSource, target, items), 0);
  const linkedSummary = linkedTargets
    .map((target) => {
      const groupName = groups.find((g) => g.id === target.groupId)?.name ?? '';
      const qty = resolveLinkedQuantity(target, linkedQuantities);
      let label = groupName ? `${groupName} / ${target.name}` : target.name;
      if (qty > 1) label += ` ×${qty}`;
      const leafIds = getLinkedContentLeafIds(target, items);
      const hasExplicitSelection = Object.prototype.hasOwnProperty.call(linkedChildSelections, target.id);
      if ((target.allowLinkedChildSelection || hasExplicitSelection) && targetHasSelectableContent(target, items) && leafIds.length > 0) {
        const chosen = linkedChildSelections[target.id] ?? leafIds;
        const chosenSet = new Set(chosen);
        const count = leafIds.filter((id) => chosenSet.has(id)).length;
        label += `（已选 ${count}/${leafIds.length} 子项）`;
      }
      return label;
    })
    .join('、');
  const isLinked = linkedItemIds.length > 0;

  const toggleLinked = (target: PriceItem) => {
    const has = linkedItemIds.includes(target.id);
    if (has) {
      setLinkedItemIds(linkedItemIds.filter((id) => id !== target.id));
      setLinkedQuantities((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setLinkedChildSelections((prev) => {
        if (!Object.prototype.hasOwnProperty.call(prev, target.id)) return prev;
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    } else {
      setLinkedItemIds([...linkedItemIds, target.id]);
      setLinkedQuantities((prev) => ({ ...prev, [target.id]: resolveLinkedQuantity(target, prev) }));
      if (target.allowLinkedChildSelection) {
        setLinkedChildSelections((prev) => ({
          ...prev,
          [target.id]: contentForTarget(target).leaves.map((c) => c.id),
        }));
      }
    }
    setError(null);
    if (!has) {
      if (!name.trim()) setName(target.name);
      if (!unit.trim()) setUnit(target.unit);
    }
  };

  /** 勾选子项时如该项目尚未关联，则自动勾选关联它（默认名称 / 单位沿用原逻辑）。 */
  const linkTargetIfNeeded = (target: PriceItem) => {
    if (linkedItemIds.includes(target.id)) return;
    setLinkedItemIds((prev) => (prev.includes(target.id) ? prev : [...prev, target.id]));
    setLinkedQuantities((prev) => ({ ...prev, [target.id]: resolveLinkedQuantity(target, prev) }));
    if (!name.trim()) setName(target.name);
    if (!unit.trim()) setUnit(target.unit);
  };

  const updateLinkedQuantity = (targetId: string, raw: string) => {
    const num = raw.trim() === '' ? 1 : Number(raw);
    if (!Number.isFinite(num)) return;
    const qty = Math.max(1, Math.min(MAX_LINKED_QUANTITY, Math.round(num)));
    setLinkedQuantities((prev) => ({ ...prev, [targetId]: qty }));
  };

  const toggleLinkedChild = (target: PriceItem, childId: string) => {
    if (!linkedItemIds.includes(target.id)) {
      // 未勾选关联项目时直接勾选子项：自动关联该项目，并且只包含刚勾选的子项
      linkTargetIfNeeded(target);
      setLinkedChildSelections((prev) => ({ ...prev, [target.id]: [childId] }));
      setError(null);
      return;
    }
    const allLeaves = contentForTarget(target).leaves.map((c) => c.id);
    setLinkedChildSelections((prev) => {
      // 未显式选择过子项时默认包含全部启用子项，再在全部基础上勾选 / 取消
      const current = Object.prototype.hasOwnProperty.call(prev, target.id) ? prev[target.id] : allLeaves;
      const has = current.includes(childId);
      return { ...prev, [target.id]: has ? current.filter((id) => id !== childId) : [...current, childId] };
    });
    setError(null);
  };

  const toggleChildTargetCollapsed = (targetId: string) => {
    setCollapsedChildTargets((prev) => ({ ...prev, [targetId]: !prev[targetId] }));
  };

  const renderTargetChildren = (
    target: PriceItem,
    content: { directChildren: PriceItem[]; linkedGroups: LinkedContentGroup[]; leaves: PriceItem[] },
    selectedChildIds: string[],
    interactive: boolean,
    includedAll: boolean,
  ) => {
    const renderChildOption = (child: PriceItem, prefixGroup: string | undefined, keyPrefix: string) => (
      <label key={`${keyPrefix}${child.id}`} className="item-link-child-option">
        <input
          type="checkbox"
          checked={interactive ? selectedChildIds.includes(child.id) : includedAll}
          aria-label={`关联子项目 ${child.name}`}
          onChange={() => toggleLinkedChild(target, child.id)}
        />
        <span className="item-link-child-name">
          {prefixGroup ? `${prefixGroup} · ` : ''}
          {child.name}
          {getItemMapName(child, items) && <Badge tone="blue">地图：{getItemMapName(child, items)}</Badge>}
        </span>
        <span className="item-link-option-price mono-num">{priceLabelWithItems(child, items)}</span>
      </label>
    );
    const renderGroup = (g: LinkedContentGroup, depth: number, keyPrefix: string) => {
      if (!g.isBundle) {
        return g.items.map((leaf) => renderChildOption(leaf, g.groupName, `${keyPrefix}${g.target.id}-`));
      }
      return (
        <div
          key={`${keyPrefix}${g.target.id}`}
          className={`item-link-subgroup depth-${depth}`}
          data-testid={`item-link-nested-group-${target.id}-${g.target.id}`}
        >
          <div className="item-link-children-head">
            <span>
              {g.groupName ? `${g.groupName} · ` : ''}
              {g.target.name}
            </span>
            {g.quantity > 1 && <span className="item-link-qty-flag">数量 ×{g.quantity}</span>}
          </div>
          {g.items.map((child) => renderChildOption(child, undefined, `${keyPrefix}${g.target.id}-`))}
          {(g.linkedGroups ?? []).map((sub) => renderGroup(sub, depth + 1, `${keyPrefix}${g.target.id}-`))}
        </div>
      );
    };
    return (
      <>
        {content.directChildren.map((child) => renderChildOption(child, undefined, ''))}
        {content.linkedGroups.map((g) => renderGroup(g, 0, ''))}
        {interactive && selectedChildIds.length === 0 && <div className="muted">未选择子项目时按 ¥0.00 计算</div>}
      </>
    );
  };

  const buildPayload = () => {
    const isBundle = !parent && bundle;
    const linkedItemQuantities: Record<string, number> = {};
    if (isLinked) {
      for (const id of linkedItemIds) {
        const target = items.find((i) => i.id === id);
        if (!target) continue;
        const qty = resolveLinkedQuantity(target, linkedQuantities);
        if (qty > 1) linkedItemQuantities[id] = qty;
      }
    }
    const linkedItemChildIds: Record<string, string[]> = {};
    if (isLinked) {
      for (const id of linkedItemIds) {
        const target = items.find((i) => i.id === id);
        if (!target) continue;
        if (!targetHasSelectableContent(target, items)) continue;
        const leaves = contentForTarget(target).leaves;
        if (leaves.length === 0) continue;
        const hasRaw = Object.prototype.hasOwnProperty.call(linkedChildSelections, id);
        // 显式勾选过子项（即使被关联项目未开启“关联时允许选择子项目”）也保存选择；否则仅开启该开关的项目默认全选
        if (!hasRaw && !target.allowLinkedChildSelection) continue;
        const raw = linkedChildSelections[id];
        linkedItemChildIds[id] = raw ?? leaves.map((c) => c.id);
      }
    }
    return {
      gameId,
      groupId: parent ? parent.groupId : groupId,
      parentId: parent ? parent.id : null,
      autoPrice: isBundle ? ('sum-children' as const) : null,
      mapId: mapId || null,
      linkedItemId: null,
      linkedItemIds: isLinked ? linkedItemIds : [],
      linkedItemQuantities,
      allowLinkedQuantity: parent ? false : allowLinkedQuantity,
      linkedItemChildIds,
      allowLinkedChildSelection: parent ? false : allowLinkedChildSelection,
      name,
      priceType: isBundle || isLinked ? ('fixed' as const) : priceType,
      price: isBundle || isLinked ? 0 : priceType === 'fixed' ? price : null,
      minPrice: !isBundle && !isLinked && priceType === 'range' ? minPrice : null,
      maxPrice: !isBundle && !isLinked && priceType === 'range' ? maxPrice : null,
      unit,
      description,
      note,
      tags: normalizeItemTags([
        ...(categoryTag.trim() ? [{ type: 'category' as const, label: categoryTag.trim() }] : []),
        ...(!parent && timedTagEnabled
          ? [{ type: 'timed' as const, expiresAt: fromLocalDateTimeInput(timedExpiresAt) ?? '' }]
          : []),
      ]),
      enabled,
    };
  };

  const save = (): boolean => {
    if (!parent && timedTagEnabled && !fromLocalDateTimeInput(timedExpiresAt)) {
      setError('请选择限时到期时间');
      return false;
    }
    const payload = buildPayload();
    const res = item ? updateItem(item.id, payload) : addItem(payload);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    toast.success(item ? '价目项目已更新' : '价目项目已新建');
    return true;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!save()) return;
    onClose();
  };

  // 新建项目 / 子项后不关闭弹窗，重置输入继续创建下一个
  const submitContinue = () => {
    if (item) return;
    if (!parent && timedTagEnabled && !fromLocalDateTimeInput(timedExpiresAt)) {
      setError('请选择限时到期时间');
      return;
    }
    const payload = buildPayload();
    const res = addItem(payload);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const kindLabel = parent ? (parentGroup?.name.includes('地图') ? '子区域' : parentGroup?.name.includes('任务') ? '具体任务' : '子项') : '项目';
    toast.success(`已保存${parent ? kindLabel : '价目项目'}「${name.trim()}」，可继续添加下一个`);
    setName('');
    setPrice(null);
    setMinPrice(null);
    setMaxPrice(null);
    setDescription('');
    setNote('');
    setLinkedItemIds([]);
    setLinkedQuantities({});
    setLinkedChildSelections({});
    setCollapsedChildTargets({});
    setLinkSortMode('group');
    setTimedTagEnabled(false);
    setTimedExpiresAt('');
    if (!parent) {
      setBundle(false);
      setMapId('');
      setAllowLinkedQuantity(false);
      setAllowLinkedChildSelection(false);
    }
    setPriceType('fixed');
    setError(null);
    setTimeout(() => {
      const el = document.getElementById('item-name') as HTMLInputElement | null;
      el?.focus();
    }, 0);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? '编辑价目项目' : '新建价目项目'}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          {!item && (
            <Button data-testid="item-save-continue" onClick={submitContinue}>
              继续添加下一个
            </Button>
          )}
          <Button variant="primary" type="submit" form="item-form">
            保存
          </Button>
        </>
      }
    >
      <form id="item-form" className="stack" onSubmit={submit}>
        <div className="form-grid-2">
          {parent ? (
            <Field label="所属组合项" required>
              <div className="static-field">
                {parent.name}
                <span className="muted">（{gameGroups.find((g) => g.id === parent.groupId)?.name ?? '当前分组'}）</span>
              </div>
            </Field>
          ) : (
            <Field label="所属分组" required htmlFor="item-group">
              <Select id="item-group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                {gameGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.enabled ? '' : '（已停用）'}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="项目名称" required htmlFor="item-name">
            <TextInput
              id="item-name"
              data-autofocus
              value={name}
              maxLength={60}
              placeholder="例如：普托"
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </Field>
        </div>
        {parent && (
          <div className="hint-box">
            子项价格会自动计入组合项「{parent.name}」的合计价格；停用子项后不再计入。
          </div>
        )}
        {!parent && (
          <Field
            label="关联其他代肝项目（可多选）"
            hint="仅分组下的顶层项目可设置关联：可同时勾选同一游戏任意分组中的多个固定价 / 组合项代肝项目；关联后项目价格自动等于所有已关联项目当前价格之和（开启“关联时允许设置数量”的项目可按数量倍乘，开启“关联时允许选择子项目”的组合项可自由勾选要包含的子项目），并随目标改价自动同步。不勾选则手动填写价格或作为组合项自行添加子项。"
          >
            <div className="item-link-sort-row">
              <label className="muted" htmlFor="item-link-sort">
                关联项目排序
              </label>
              <Select
                id="item-link-sort"
                aria-label="关联项目排序"
                value={linkSortMode}
                onChange={(e) => setLinkSortMode(e.target.value as PriceSortMode)}
              >
                <option value="group">按分组</option>
                <option value="price">按价格</option>
                <option value="alpha">按字母</option>
                <option value="numeric">按数字序号</option>
              </Select>
            </div>
            <div className="item-link-search-row">
              <SearchInput
                value={linkKeyword}
                onChange={setLinkKeyword}
                placeholder="搜索项目名称 / 分组 / 子项"
                ariaLabel="搜索关联项目"
              />
              {linkKeywordTrimmed && (
                <span className="muted item-link-search-count" data-testid="item-link-search-count">
                  {visibleLinkOptions.length} 个匹配
                </span>
              )}
            </div>
            <div className="item-link-picker" data-testid="item-link-options">
              {linkOptions.length === 0 ? (
                <div className="muted">暂无可关联的顶层代肝项目</div>
              ) : visibleLinkOptions.length === 0 ? (
                <div className="muted">没有匹配「{linkKeyword.trim()}」的关联项目</div>
              ) : (
                visibleLinkOptions.map(({ item: target, groupName }) => {
                  const checked = linkedItemIds.includes(target.id);
                  const qty = resolveLinkedQuantity(target, linkedQuantities);
                  const content = linkContents.get(target.id) ?? contentForTarget(target);
                  const contentLeaves = content.leaves;
                  const hasSelectable = targetHasSelectableContent(target, items);
                  // 有子项即可展开并直接勾选子项（无需先勾选关联项目；勾选子项会自动关联该项目）
                  const canShowChildren = hasSelectable && contentLeaves.length > 0;
                  const defaultExpanded = checked && !!target.allowLinkedChildSelection && canShowChildren;
                  const childMatched =
                    !!linkKeywordTrimmed &&
                    !target.name.toLowerCase().includes(linkKeywordTrimmed) &&
                    !groupName.toLowerCase().includes(linkKeywordTrimmed) &&
                    contentLeaves.some((leaf) => leaf.name.toLowerCase().includes(linkKeywordTrimmed));
                  const childTargetCollapsed =
                    childMatched ? false : (collapsedChildTargets[target.id] ?? !defaultExpanded);
                  const selectedChildIds = linkedChildSelections[target.id] ?? contentLeaves.map((c) => c.id);
                  const selectedChildCount = contentLeaves.filter((c) => selectedChildIds.includes(c.id)).length;
                  return (
                    <div key={target.id} className={`item-link-option ${checked ? 'checked' : ''}`}>
                      <div className="item-link-option-row">
                        {canShowChildren && (
                          <button
                            type="button"
                            className="item-link-children-toggle"
                            aria-label={`${childTargetCollapsed ? '展开子项目' : '收起子项目'} ${target.name}`}
                            aria-expanded={!childTargetCollapsed}
                            onClick={() =>
                              setCollapsedChildTargets((prev) => ({ ...prev, [target.id]: !childTargetCollapsed }))
                            }
                          >
                            <Icon name={childTargetCollapsed ? 'chevronRight' : 'down'} size={14} />
                          </button>
                        )}
                        <label className="item-link-option-main">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`关联 ${target.name}`}
                            onChange={() => toggleLinked(target)}
                          />
                          <span className="item-link-option-info">
                            <span className="item-link-option-name">
                              {groupName ? `${groupName} · ` : ''}
                              {target.name}
                              {target.enabled ? '' : '（已停用）'}
                              {target.allowLinkedQuantity && <span className="item-link-qty-flag">可设数量</span>}
                              {target.allowLinkedChildSelection && hasSelectable && (
                                <span className="item-link-qty-flag">可选子项</span>
                              )}
                            </span>
                            <span className="item-link-option-price mono-num">{priceLabelWithItems(target, items)}</span>
                          </span>
                        </label>
                        {checked && target.allowLinkedQuantity && (
                          <label className="item-link-qty">
                            <span>数量</span>
                            <input
                              type="number"
                              min={1}
                              max={MAX_LINKED_QUANTITY}
                              step={1}
                              value={qty}
                              aria-label={`关联 ${target.name} 数量`}
                              onChange={(e) => updateLinkedQuantity(target.id, e.target.value)}
                            />
                            <span>个</span>
                          </label>
                        )}
                      </div>
                      {canShowChildren && !childTargetCollapsed && (
                        <div className="item-link-children" data-testid={`item-link-children-${target.id}`}>
                          <div className="item-link-children-head">
                            {checked
                              ? `选择要包含的子项目（已选 ${selectedChildCount}/${contentLeaves.length}）`
                              : `子项目预览（共 ${contentLeaves.length} 个，勾选子项后将自动关联该项目）`}
                          </div>
                          {renderTargetChildren(target, content, selectedChildIds, checked, false)}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Field>
        )}
        {parent && isLinked && (
          <Field
            label="已关联项目的子项目"
            hint="子项只可勾选已关联项目包含的子项目；关联项目的增删请在分组下的顶层项目编辑中设置。"
          >
            <div className="item-link-picker" data-testid="item-link-legacy-children">
              {linkedTargets.length === 0 ? (
                <div className="muted">已关联项目已失效</div>
              ) : (
                linkedTargets.map((target) => {
                  const content = contentForTarget(target);
                  if (!targetHasSelectableContent(target, items) || content.leaves.length === 0) {
                    return (
                      <div key={target.id} className="muted">
                        {target.name}：包含全部启用子项目
                      </div>
                    );
                  }
                  const selectedChildIds = linkedChildSelections[target.id] ?? content.leaves.map((c) => c.id);
                  const selectedCount = content.leaves.filter((c) => selectedChildIds.includes(c.id)).length;
                  const childTargetCollapsed = !!collapsedChildTargets[target.id];
                  return (
                    <div key={target.id} className="item-link-children">
                      <div className="item-link-children-head">
                        <button
                          type="button"
                          className="item-link-children-toggle"
                          aria-label={`${childTargetCollapsed ? '展开子项目' : '收起子项目'} ${target.name}`}
                          aria-expanded={!childTargetCollapsed}
                          onClick={() => toggleChildTargetCollapsed(target.id)}
                        >
                          <Icon name={childTargetCollapsed ? 'chevronRight' : 'down'} size={14} />
                        </button>
                        <span>
                          {target.name}：选择要包含的子项目（已选 {selectedCount}/{content.leaves.length}）
                        </span>
                      </div>
                      {!childTargetCollapsed && renderTargetChildren(target, content, selectedChildIds, true, false)}
                    </div>
                  );
                })
              )}
            </div>
          </Field>
        )}
        {isLinked && (
          <div className="hint-box" data-testid="item-link-hint">
            已关联 {linkedItemIds.length} 个项目：{linkedSummary || '已失效'}；当前合计{' '}
            <strong className="mono-num">{formatCents(linkedTotal)}</strong>；
            {parent ? `保存后子项价格自动同步，并计入组合项「${parent.name}」合计。` : '保存后项目价格自动同步。'}
          </div>
        )}
        {!parent && (
          <label className="row toggle-row toggle-box">
            <Toggle checked={bundle} onChange={setBundle} label="价格由子项目合计" />
            <span>价格由子项目合计（组合项：大区 / 任务分类等，可在其下添加子项）</span>
          </label>
        )}
        {!parent && (
          <label className="row toggle-row toggle-box">
            <Toggle checked={allowLinkedQuantity} onChange={setAllowLinkedQuantity} label="关联时允许设置数量" />
            <span>关联时允许设置数量（开启后，其他项目的子项关联本项目时可自由设置关联个数，金额按数量计算；关闭时数量固定为 1）</span>
          </label>
        )}
        {!parent && (
          <label className="row toggle-row toggle-box">
            <Toggle
              checked={allowLinkedChildSelection}
              onChange={setAllowLinkedChildSelection}
              label="关联时允许选择子项目"
            />
            <span>关联时允许选择子项目（开启后，其他项目的子项关联本项目时可自由勾选要包含的子项目，价格只按所选子项目计算；关闭时关联本项目将包含全部启用子项目）</span>
          </label>
        )}
        {bundle && !parent ? (
          <div className="hint-box">
            组合项价格 = 其下启用的子项目价格合计（初始为 ¥0.00）。保存后在价目表中展开该组合项，点击「添加子区域 / 添加具体任务 / 添加子项」维护子项目。
          </div>
        ) : isLinked ? null : (
          <>
            <Field label="价格类型" required>
              <SegmentedControl
                ariaLabel="价格类型"
                value={priceType}
                onChange={setPriceType}
                options={
                  parent
                    ? [
                        { value: 'fixed', label: '固定价' },
                        { value: 'free', label: '免费' },
                      ]
                    : [
                        { value: 'fixed', label: '固定价' },
                        { value: 'range', label: '范围价' },
                        { value: 'free', label: '免费' },
                      ]
                }
              />
            </Field>
            {priceType === 'fixed' && (
              <Field label="固定价格（元）" required htmlFor="item-price">
                <MoneyInput id="item-price" value={price} onChange={setPrice} placeholder="0.00" allowEmpty={false} />
              </Field>
            )}
            {priceType === 'range' && (
              <div className="form-grid-2">
                <Field label="最低价（元）" required htmlFor="item-min">
                  <MoneyInput id="item-min" value={minPrice} onChange={setMinPrice} placeholder="0.00" allowEmpty={false} />
                </Field>
                <Field label="最高价（元）" required htmlFor="item-max">
                  <MoneyInput id="item-max" value={maxPrice} onChange={setMaxPrice} placeholder="0.00" allowEmpty={false} />
                </Field>
              </div>
            )}
        {priceType === 'free' && <div className="hint-box">免费项目金额固定为 ¥0.00，但仍会保留在订单明细中作为记录。</div>}
          </>
        )}
        {showMapField && (
          <Field
            label="所属地图"
            htmlFor="item-map"
            hint={
              mapOptions.length > 0
                ? '把该子项归类到不同地图 / 类别，便于在价目表与订单选择器中检索；删除地图后此归类会自动清除。'
                : '暂无可选地图，请先在「地图收集」分组中创建大区项目。'
            }
          >
            <Select id="item-map" value={mapId} onChange={(e) => setMapId(e.target.value)}>
              <option value="">未指定地图</option>
              {mapOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="form-grid-2">
          <Field label="单位" htmlFor="item-unit" hint="如：月、个、进程、图、次">
            <TextInput
              id="item-unit"
              list="unit-suggestions"
              value={unit}
              maxLength={10}
              placeholder="例如：月"
              onChange={(e) => setUnit(e.target.value)}
            />
            <datalist id="unit-suggestions">
              {UNIT_SUGGESTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </Field>
          <Field label="启用状态">
            <label className="row toggle-row toggle-box">
              <Toggle checked={enabled} onChange={setEnabled} label="启用价目项目" />
              <span>{enabled ? '启用（可在新建订单中选择）' : '已停用（不在新建订单中显示）'}</span>
            </label>
          </Field>
          <Field
            label="标签"
            htmlFor="item-tag-category"
            hint={
              parent
                ? '类型标签用于灵活区分任务类型：可直接输入新的类型名称（如主线 / 支线 / 日常 / 周常 / 活动），也可从建议中选择。'
                : '类型标签用于灵活区分任务类型：可直接输入新的类型名称（如主线 / 支线 / 日常 / 周常 / 活动）；限时标签到期后项目会自动停用，并下移到本分组启用项目之后折叠隐藏。'
            }
          >
            <div className="price-tag-editor">
              <div className="price-tag-category-row">
                <span className="price-tag-category-label">类型标签</span>
                <TextInput
                  id="item-tag-category"
                  list="item-tag-category-suggestions"
                  value={categoryTag}
                  maxLength={CATEGORY_TAG_MAX_LENGTH}
                  placeholder="例如：主线 / 支线 / 日常 / 周常 / 活动"
                  aria-label="类型标签"
                  onChange={(e) => setCategoryTag(e.target.value)}
                />
                <datalist id="item-tag-category-suggestions">
                  {CATEGORY_TAG_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              {!parent && (
                <>
                <label className="price-tag-option">
                  <input
                    type="checkbox"
                    checked={timedTagEnabled}
                    aria-label="启用限时标签"
                    onChange={(e) => setTimedTagEnabled(e.target.checked)}
                  />
                  <span>限时</span>
                </label>
                {timedTagEnabled && (
                  <label className="price-tag-time" htmlFor="item-tag-expires">
                    <span>到期时间</span>
                    <TextInput
                      id="item-tag-expires"
                      aria-label="限时到期时间"
                      type="datetime-local"
                      step={1}
                      value={timedExpiresAt}
                      onChange={(e) => setTimedExpiresAt(e.target.value)}
                    />
                  </label>
                )}
                </>
              )}
            </div>
          </Field>
        </div>
        <Field label="包含内容说明" htmlFor="item-desc">
          <TextArea id="item-desc" value={description} rows={2} placeholder="可选：项目包含哪些内容" onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="备注" htmlFor="item-note">
          <TextArea id="item-note" value={note} rows={2} placeholder="可选：例如「需据点升满」" onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ---------- Inline hint / note editor ----------
export type HintTarget =
  | { kind: 'game'; game: GameCategory }
  | { kind: 'group'; group: PriceGroup }
  | { kind: 'item'; item: PriceItem };

export function HintFormModal({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: HintTarget | null;
}) {
  const updateGame = useAppStore((s) => s.updateGame);
  const updateGroup = useAppStore((s) => s.updateGroup);
  const updateItem = useAppStore((s) => s.updateItem);
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!open || !target) return;
    if (target.kind === 'item') {
      setPrimary(target.item.description);
      setSecondary(target.item.note);
    } else if (target.kind === 'game') {
      setPrimary(target.game.note);
      setSecondary('');
    } else {
      setPrimary(target.group.note);
      setSecondary('');
    }
    setError(null);
  }, [open, target]);

  const name = target ? (target.kind === 'game' ? target.game.name : target.kind === 'group' ? target.group.name : target.item.name) : '';
  const title = target
    ? target.kind === 'game'
      ? `编辑游戏提示 · ${name}`
      : target.kind === 'group'
        ? `编辑分组提示 · ${name}`
        : `编辑项目提示 · ${name}`
    : '编辑提示';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    let res: { ok: true; id: undefined } | { ok: false; error: string };
    if (target.kind === 'game') res = updateGame(target.game.id, { note: primary });
    else if (target.kind === 'group') res = updateGroup(target.group.id, { note: primary });
    else res = updateItem(target.item.id, { description: primary, note: secondary });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success('价目提示已更新');
    onClose();
  };

  return (
    <Modal
      open={open && !!target}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="hint-form">
            保存提示
          </Button>
        </>
      }
    >
      <form id="hint-form" className="stack" onSubmit={submit}>
        {target?.kind === 'item' ? (
          <>
            <Field label="包含内容说明" htmlFor="hint-primary" hint="显示在项目 / 子项目名称下方，与分组标题下方的提示一致">
              <TextArea
                id="hint-primary"
                data-autofocus
                rows={3}
                value={primary}
                placeholder="例如：日常+物资调度+信用商店+帝江号收菜"
                onChange={(e) => {
                  setPrimary(e.target.value);
                  setError(null);
                }}
              />
            </Field>
            <Field label="备注 / 提示" htmlFor="hint-secondary" hint="显示在包含内容说明之后（同样位于项目名称下方）">
              <TextArea
                id="hint-secondary"
                rows={2}
                value={secondary}
                placeholder="例如：需据点升满；按月计价"
                onChange={(e) => {
                  setSecondary(e.target.value);
                  setError(null);
                }}
              />
            </Field>
          </>
        ) : (
          <Field
            label={target?.kind === 'game' ? '游戏提示' : '分组提示'}
            htmlFor="hint-primary"
            hint={target?.kind === 'game' ? '显示在游戏名称下方' : '显示在分组标题下方，例如「按月计价，包含内容说明…」'}
          >
            <TextArea
              id="hint-primary"
              data-autofocus
              rows={3}
              value={primary}
              placeholder={target?.kind === 'game' ? '例如：《明日方舟：终末地》代肝价目说明' : '例如：按月计价，包含内容说明见各项目'}
              onChange={(e) => {
                setPrimary(e.target.value);
                setError(null);
              }}
            />
          </Field>
        )}
        <div className="hint-box">提示文字会随本地数据一起保存与备份；项目 / 子项目的包含内容说明与备注会显示在名称下方，留空即清除该提示。</div>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ---------- Linked target per-link settings (price / unit override) ----------
export function LinkedItemSettingsModal({
  open,
  onClose,
  source,
  target,
}: {
  open: boolean;
  onClose: () => void;
  source: PriceItem | null;
  target: PriceItem | null;
}) {
  const updateItem = useAppStore((s) => s.updateItem);
  const [mode, setMode] = useState<'follow' | 'custom'>('follow');
  const [priceType, setPriceType] = useState<PriceType>('fixed');
  const [price, setPrice] = useState<Cents | null>(null);
  const [minPrice, setMinPrice] = useState<Cents | null>(null);
  const [maxPrice, setMaxPrice] = useState<Cents | null>(null);
  const [unitMode, setUnitMode] = useState<'follow' | 'custom'>('follow');
  const [unit, setUnit] = useState('');
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!open || !source || !target) return;
    const o = getLinkedOverride(source, target.id);
    if (o && linkedOverrideHasPrice(o)) {
      setMode('custom');
      setPriceType(o.priceType ?? 'fixed');
      setPrice(o.price ?? null);
      setMinPrice(o.minPrice ?? null);
      setMaxPrice(o.maxPrice ?? null);
    } else {
      setMode('follow');
      setPriceType('fixed');
      setPrice(null);
      setMinPrice(null);
      setMaxPrice(null);
    }
    if (o && o.unit !== undefined) {
      setUnitMode('custom');
      setUnit(o.unit);
    } else {
      setUnitMode('follow');
      setUnit('');
    }
    setError(null);
  }, [open, source, target]);

  if (!source || !target) return null;

  const saveOverride = (override: LinkedItemOverride | null) => {
    const next = { ...(source.linkedItemOverrides ?? {}) };
    if (override) next[target.id] = override;
    else delete next[target.id];
    const res = updateItem(source.id, { linkedItemOverrides: next });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success('关联项目设置已保存');
    onClose();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const override: LinkedItemOverride = {};
    if (mode === 'custom') {
      override.priceType = priceType;
      if (priceType === 'fixed') {
        if (price === null || price < 0) {
          setError('请填写有效的固定价格');
          return;
        }
        override.price = price;
        override.minPrice = null;
        override.maxPrice = null;
      } else if (priceType === 'range') {
        if (minPrice === null || maxPrice === null) {
          setError('请填写最低价和最高价');
          return;
        }
        if (minPrice > maxPrice) {
          setError('最低价不能高于最高价');
          return;
        }
        override.minPrice = minPrice;
        override.maxPrice = maxPrice;
        override.price = null;
      } else {
        override.price = null;
        override.minPrice = null;
        override.maxPrice = null;
      }
    }
    if (unitMode === 'custom') {
      // 自定义单位允许留空：表示这次关联不显示单位（仍不影响被关联项目本身的单位）
      override.unit = unit.trim().slice(0, 10);
    }
    if (override.priceType === undefined && override.unit === undefined) {
      saveOverride(null);
      return;
    }
    saveOverride(override);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`关联项目设置 · ${target.name}`}
      size="sm"
      footer={
        <>
          <Button onClick={() => saveOverride(null)}>恢复跟随默认</Button>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="linked-override-form">
            保存
          </Button>
        </>
      }
    >
      <form id="linked-override-form" className="stack" onSubmit={submit}>
        <div className="hint-box" data-testid="linked-override-hint">
          这里的价格与单位只作用于「{source.name}」中的这次关联，不会修改「{target.name}」在所属分组里的设置。
        </div>
        <Field label="价格" hint={`被关联项目当前价格：${priceLabelWithItems(target, [])}${target.unit ? ` / ${target.unit}` : ''}`}>
          <SegmentedControl
            ariaLabel="关联项目价格方式"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'follow', label: '跟随被关联项目' },
              { value: 'custom', label: '自定义价格' },
            ]}
          />
        </Field>
        {mode === 'custom' && (
          <>
            <Field label="价格类型" required>
              <SegmentedControl
                ariaLabel="关联项目价格类型"
                value={priceType}
                onChange={setPriceType}
                options={[
                  { value: 'fixed', label: '固定价' },
                  { value: 'range', label: '范围价' },
                  { value: 'free', label: '免费' },
                ]}
              />
            </Field>
            {priceType === 'fixed' && (
              <Field label="自定义单价（元）" required htmlFor="link-override-price">
                <MoneyInput id="link-override-price" ariaLabel="关联项目自定义单价" value={price} onChange={setPrice} allowEmpty={false} placeholder="0.00" />
              </Field>
            )}
            {priceType === 'range' && (
              <div className="form-grid-2">
                <Field label="最低价（元）" required htmlFor="link-override-min">
                  <MoneyInput id="link-override-min" ariaLabel="关联项目自定义最低价" value={minPrice} onChange={setMinPrice} allowEmpty={false} placeholder="0.00" />
                </Field>
                <Field label="最高价（元）" required htmlFor="link-override-max">
                  <MoneyInput id="link-override-max" ariaLabel="关联项目自定义最高价" value={maxPrice} onChange={setMaxPrice} allowEmpty={false} placeholder="0.00" />
                </Field>
              </div>
            )}
            {priceType === 'free' && <div className="hint-box">免费：这次关联按 ¥0.00 计算。</div>}
          </>
        )}
        <Field
          label="单位"
          htmlFor="link-override-unit"
          hint={
            unitMode === 'follow'
              ? `跟随被关联项目的单位（当前：${target.unit || '无单位'}），不会修改它在所属分组里的单位。`
              : '自定义单位只作用于当前关联；留空表示不显示单位，不会修改被关联项目在所属分组里的单位。'
          }
        >
          <SegmentedControl
            ariaLabel="关联项目单位方式"
            value={unitMode}
            onChange={setUnitMode}
            options={[
              { value: 'follow', label: '跟随被关联项目' },
              { value: 'custom', label: '自定义单位' },
            ]}
          />
          {unitMode === 'custom' && (
            <TextInput
              id="link-override-unit"
              aria-label="关联项目自定义单位"
              value={unit}
              maxLength={10}
              placeholder="留空表示不显示单位"
              onChange={(e) => setUnit(e.target.value)}
            />
          )}
        </Field>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
