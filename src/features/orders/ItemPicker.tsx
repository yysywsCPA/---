import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { GameCategory, OrderItem, PriceGroup, PriceItem } from '@/data/types';
import { Badge, Button, EmptyState, Modal, SearchInput } from '@/components/ui';
import { priceLabel, sortBySort } from '@/domain/priceTree';
import { createOrderItemSnapshot } from '@/domain/orderSnapshot';

const TYPE_LABEL: Record<PriceItem['priceType'], string> = { fixed: '固定价', range: '范围价', free: '免费' };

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

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setKeyword('');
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

  const confirm = () => {
    if (!game) return;
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const out: OrderItem[] = [];
    for (const it of items) {
      if (!selected.has(it.id)) continue;
      const group = groupMap.get(it.groupId);
      if (group) out.push(createOrderItemSnapshot(game, group, it));
    }
    onConfirm(out);
    onClose();
  };

  const totalAvailable = enabledGroups.reduce(
    (sum, g) =>
      sum +
      items.filter((it) => it.groupId === g.id && it.enabled && !addedIds.has(it.id) && (!kw || it.name.toLowerCase().includes(kw))).length,
    0,
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={game ? `选择代肝项目 · ${game.name}` : '选择代肝项目'}
      size="lg"
      footer={
        <>
          <span className="picker-foot-info">已选 {selected.size} 项</span>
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
          <SearchInput value={keyword} onChange={setKeyword} placeholder="搜索价目项目名称" ariaLabel="搜索价目项目名称" />
          {totalAvailable === 0 ? (
            <EmptyState
              icon="price"
              title={kw ? '没有匹配的项目' : '该游戏暂无可用价目项目'}
              description={
                kw
                  ? '换个关键词试试，或清空搜索。'
                  : '可能是未创建分组/项目，或项目、分组已停用，或所有项目都已加入订单。'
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
                const list = sortBySort(
                  items.filter(
                    (it) =>
                      it.groupId === group.id &&
                      it.enabled &&
                      !addedIds.has(it.id) &&
                      (!kw || it.name.toLowerCase().includes(kw)),
                  ),
                );
                if (list.length === 0) return null;
                return (
                  <div key={group.id} className="picker-group">
                    <div className="picker-group-head">
                      <span className="picker-group-name">{group.name}</span>
                      {group.note && <span className="muted">{group.note}</span>}
                    </div>
                    <div className="picker-items">
                      {list.map((it) => {
                        const checked = selected.has(it.id);
                        return (
                          <label key={it.id} className={`picker-item ${checked ? 'checked' : ''}`}>
                            <input type="checkbox" checked={checked} onChange={() => toggle(it.id)} />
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
                              {priceLabel(it)}
                              {it.unit ? ` / ${it.unit}` : ''}
                            </span>
                          </label>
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
