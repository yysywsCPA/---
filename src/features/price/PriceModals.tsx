import { useEffect, useState, type FormEvent } from 'react';
import type { GameCategory, PriceGroup, PriceItem, PriceType } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { toast } from '@/store/uiStore';
import { Button, Field, Modal, MoneyInput, SegmentedControl, Select, TextArea, TextInput, Toggle } from '@/components/ui';
import type { Cents } from '@/data/types';

const UNIT_SUGGESTIONS = ['月', '个', '进程', '图', '次', '套', '份', '小时'];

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

  useEffect(() => {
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

  useEffect(() => {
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
}: {
  open: boolean;
  onClose: () => void;
  gameId: string;
  defaultGroupId: string | null;
  item: PriceItem | null;
  groups: PriceGroup[];
}) {
  const addItem = useAppStore((s) => s.addItem);
  const updateItem = useAppStore((s) => s.updateItem);
  const gameGroups = groups.filter((g) => g.gameId === gameId);

  const [groupId, setGroupId] = useState('');
  const [name, setName] = useState('');
  const [priceType, setPriceType] = useState<PriceType>('fixed');
  const [price, setPrice] = useState<Cents | null>(null);
  const [minPrice, setMinPrice] = useState<Cents | null>(null);
  const [maxPrice, setMaxPrice] = useState<Cents | null>(null);
  const [unit, setUnit] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setGroupId(item?.groupId ?? defaultGroupId ?? gameGroups[0]?.id ?? '');
    setName(item?.name ?? '');
    setPriceType(item?.priceType ?? 'fixed');
    setPrice(item?.price ?? null);
    setMinPrice(item?.minPrice ?? null);
    setMaxPrice(item?.maxPrice ?? null);
    setUnit(item?.unit ?? '');
    setDescription(item?.description ?? '');
    setNote(item?.note ?? '');
    setEnabled(item?.enabled ?? true);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item, defaultGroupId]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      gameId,
      groupId,
      name,
      priceType,
      price: priceType === 'fixed' ? price : null,
      minPrice: priceType === 'range' ? minPrice : null,
      maxPrice: priceType === 'range' ? maxPrice : null,
      unit,
      description,
      note,
      enabled,
    };
    const res = item ? updateItem(item.id, payload) : addItem(payload);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(item ? '价目项目已更新' : '价目项目已新建');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? '编辑价目项目' : '新建价目项目'}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="item-form">
            保存
          </Button>
        </>
      }
    >
      <form id="item-form" className="stack" onSubmit={submit}>
        <div className="form-grid-2">
          <Field label="所属分组" required htmlFor="item-group">
            <Select id="item-group" data-autofocus value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {gameGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.enabled ? '' : '（已停用）'}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="项目名称" required htmlFor="item-name">
            <TextInput
              id="item-name"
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
        <Field label="价格类型" required>
          <SegmentedControl
            ariaLabel="价格类型"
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
