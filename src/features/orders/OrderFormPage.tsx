import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Cents, OrderItem, OrderStatus } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  GlassCard,
  MoneyInput,
  Select,
  TextArea,
  TextInput,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import { computeAutoTotals } from '@/domain/orderCalc';
import { validateOrderDraft } from '@/domain/orderCalc';
import { sortBySort } from '@/domain/priceTree';
import { formatCents } from '@/domain/money';
import { addDaysIso, DEFAULT_HOSTING_DAYS, getHostingProgress, isHostingItem, startOfDayIso } from '@/domain/hosting';
import { fromLocalInput, nowIso, toLocalInput } from '@/lib/date';
import { ItemPicker } from './ItemPicker';
import { OrderItemRow } from './OrderItemRow';

interface FormState {
  customerName: string;
  orderedAt: string;
  gameId: string;
  status: OrderStatus;
  completedAt: string | null;
  items: OrderItem[];
  rushFee: Cents;
  discount: Cents;
  total: Cents;
  totalOverridden: boolean;
  note: string;
  hostingDays: string;
  hostingStartAt: string;
  hostingEndAt: string;
  account: string;
  password: string;
}

function initialState(): FormState {
  const start = startOfDayIso();
  return {
    customerName: '',
    orderedAt: nowIso(),
    gameId: '',
    status: 'pending',
    completedAt: null,
    items: [],
    rushFee: 0,
    discount: 0,
    total: 0,
    totalOverridden: false,
    note: '',
    hostingDays: String(DEFAULT_HOSTING_DAYS),
    hostingStartAt: start,
    hostingEndAt: addDaysIso(start, DEFAULT_HOSTING_DAYS),
    account: '',
    password: '',
  };
}

export function OrderFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const games = useAppStore((s) => s.games);
  const groups = useAppStore((s) => s.groups);
  const items = useAppStore((s) => s.items);
  const orders = useAppStore((s) => s.orders);
  const createOrder = useAppStore((s) => s.createOrder);
  const updateOrder = useAppStore((s) => s.updateOrder);
  const existing = id ? orders.find((o) => o.id === id) : undefined;
  const isEdit = !!id;

  const [form, setForm] = useState<FormState>(initialState);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const loadedId = useRef<string>('__init__');

  // Reset the form when switching between new/edit or target order changes.
  useEffect(() => {
    const currentKey = id ?? '__new__';
    if (loadedId.current === currentKey) return;
    loadedId.current = currentKey;
    if (existing) {
      setForm({
        customerName: existing.customerName,
        orderedAt: existing.orderedAt,
        gameId: existing.gameId ?? '',
        status: existing.status,
        completedAt: existing.completedAt,
        items: existing.items.map((it) => ({ ...it })),
        rushFee: existing.rushFee,
        discount: existing.discount,
        total: existing.total,
        totalOverridden: existing.totalOverridden,
        note: existing.note,
        hostingDays: String(existing.hostingDays ?? DEFAULT_HOSTING_DAYS),
        hostingStartAt: existing.hostingStartAt ?? startOfDayIso(new Date(existing.orderedAt)),
        hostingEndAt:
          existing.hostingEndAt ??
          addDaysIso(existing.hostingStartAt ?? startOfDayIso(new Date(existing.orderedAt)), existing.hostingDays ?? DEFAULT_HOSTING_DAYS),
        account: existing.account ?? '',
        password: existing.password ?? '',
      });
    } else {
      const firstEnabled = sortBySort(games.filter((g) => g.enabled))[0];
      setForm({ ...initialState(), gameId: firstEnabled?.id ?? '' });
    }
    setSubmitted(false);
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const enabledGames = useMemo(() => sortBySort(games.filter((g) => g.enabled)), [games]);
  const selectedGame = games.find((g) => g.id === form.gameId) ?? null;
  const gameOptionMissing =
    existing && existing.gameId && !enabledGames.some((g) => g.id === existing.gameId) && selectedGame
      ? selectedGame
      : null;

  const auto = computeAutoTotals(form.items, form.rushFee, form.discount);
  const effectiveTotal = form.totalOverridden ? form.total : auto.autoTotal;
  const hosting = useMemo(() => form.items.some(isHostingItem), [form.items]);
  const hostingDaysNumber = Number(form.hostingDays);
  const hostingDaysValid = Number.isInteger(hostingDaysNumber) && hostingDaysNumber >= 1;
  const hostingPreview = hosting
    ? getHostingProgress({
        hostingDays: hostingDaysValid ? hostingDaysNumber : null,
        hostingStartAt: form.hostingStartAt || null,
        hostingEndAt: form.hostingEndAt || null,
      })
    : null;
  const addedIds = useMemo(() => new Set(form.items.map((it) => it.priceItemId).filter((x): x is string => !!x)), [form.items]);
  // 已选项目按“组合项父项目”分组：有子项目的项目可折叠/展开（与安卓端一致的体验）
  const itemDisplayGroups = useMemo(() => {
    type DisplayGroup = {
      type: 'group';
      key: string;
      parentId: string;
      parentName: string;
      children: Array<{ item: OrderItem; idx: number }>;
    };
    type DisplayEntry = { type: 'single'; key: string; item: OrderItem; idx: number } | DisplayGroup;
    const catalogById = new Map(items.map((it) => [it.id, it]));
    const entries: DisplayEntry[] = [];
    const groupByParent = new Map<string, DisplayGroup>();
    form.items.forEach((it, idx) => {
      const catalogItem = it.priceItemId ? catalogById.get(it.priceItemId) : undefined;
      const parentId = catalogItem?.parentId ?? null;
      if (!parentId) {
        entries.push({ type: 'single', key: it.id, item: it, idx });
        return;
      }
      let group = groupByParent.get(parentId);
      if (!group) {
        const parent = catalogById.get(parentId);
        group = {
          type: 'group',
          key: `group-${parentId}`,
          parentId,
          parentName: parent?.name ?? '组合项',
          children: [],
        };
        groupByParent.set(parentId, group);
        entries.push(group);
      }
      group.children.push({ item: it, idx });
    });
    return entries;
  }, [form.items, items]);

  const updateForm = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFormError(null);
  };

  const handleGameChange = async (newGameId: string) => {
    if (newGameId === form.gameId) return;
    if (form.items.length > 0) {
      const ok = await confirmDialog({
        title: '切换游戏分类？',
        message: `切换游戏分类会清空当前已选的 ${form.items.length} 条明细，确定继续吗？`,
        confirmText: '切换并清空明细',
        danger: true,
      });
      if (!ok) return;
      setForm((prev) => ({
        ...prev,
        gameId: newGameId,
        items: [],
        totalOverridden: false,
        total: 0,
      }));
      return;
    }
    setForm((prev) => ({ ...prev, gameId: newGameId }));
  };

  const replaceItem = (idx: number, next: OrderItem) => {
    setForm((prev) => ({ ...prev, items: prev.items.map((it, i) => (i === idx ? next : it)) }));
    setFormError(null);
  };

  const removeItem = (idx: number) => {
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  };

  const handleRushChange = (cents: Cents | null) => {
    setForm((prev) => ({ ...prev, rushFee: cents ?? 0 }));
    setFormError(null);
  };

  const handleDiscountChange = (cents: Cents | null) => {
    setForm((prev) => ({ ...prev, discount: cents ?? 0 }));
    setFormError(null);
  };

  const handleTotalChange = (cents: Cents | null) => {
    setForm((prev) => ({ ...prev, total: cents ?? 0, totalOverridden: true }));
    setFormError(null);
  };

  const restoreAutoTotal = () => {
    setForm((prev) => ({ ...prev, totalOverridden: false, total: computeAutoTotals(prev.items, prev.rushFee, prev.discount).autoTotal }));
  };

  const handleHostingDays = (value: string) => {
    const digits = value.replace(/[^\d]/g, '').slice(0, 4);
    setForm((prev) => {
      const days = Number(digits);
      const start = prev.hostingStartAt || startOfDayIso();
      const end = digits && Number.isInteger(days) && days >= 1 ? addDaysIso(start, days) : prev.hostingEndAt;
      return { ...prev, hostingDays: digits, hostingStartAt: start, hostingEndAt: end };
    });
    setFormError(null);
  };

  const handleHostingStart = (iso: string) => {
    setForm((prev) => {
      const days = Number(prev.hostingDays);
      const end = Number.isInteger(days) && days >= 1 ? addDaysIso(iso, days) : prev.hostingEndAt;
      return { ...prev, hostingStartAt: iso, hostingEndAt: end };
    });
    setFormError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const orderedAt = fromLocalInput(toLocalInput(form.orderedAt));
    if (!orderedAt) {
      setFormError('请选择有效的下单时间');
      toast.error('请选择有效的下单时间');
      return;
    }
    const draftForCheck = {
      customerName: form.customerName,
      orderedAt,
      gameId: form.gameId || null,
      items: form.items,
    };
    const checkErr = validateOrderDraft(draftForCheck);
    if (checkErr) {
      setFormError(checkErr);
      toast.error(checkErr);
      return;
    }
    let hostingDays: number | null = null;
    let hostingStartAt: string | null = null;
    let hostingEndAt: string | null = null;
    if (hosting) {
      if (!hostingDaysValid) {
        setFormError('请填写有效的托管天数（1–3650 的整数）');
        toast.error('请填写有效的托管天数');
        return;
      }
      hostingStartAt = fromLocalInput(toLocalInput(form.hostingStartAt));
      hostingEndAt = fromLocalInput(toLocalInput(form.hostingEndAt));
      if (!hostingStartAt || !hostingEndAt) {
        setFormError('请选择有效的托管开始与结束时间');
        toast.error('请选择有效的托管开始与结束时间');
        return;
      }
      if (new Date(hostingEndAt).getTime() <= new Date(hostingStartAt).getTime()) {
        setFormError('托管结束时间需晚于开始时间');
        toast.error('托管结束时间需晚于开始时间');
        return;
      }
      hostingDays = hostingDaysNumber;
    }
    const input = {
      customerName: form.customerName,
      orderedAt,
      gameId: form.gameId || null,
      status: existing?.status ?? ('pending' as const),
      completedAt: existing?.completedAt ?? null,
      items: form.items,
      rushFee: form.rushFee,
      discount: form.discount,
      total: form.totalOverridden ? form.total : auto.autoTotal,
      totalOverridden: form.totalOverridden,
      note: form.note,
      hostingDays,
      hostingStartAt,
      hostingEndAt,
      account: form.account,
      password: form.password,
    };
    if (existing) {
      const res = updateOrder(existing.id, input);
      if (!res.ok) {
        setFormError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success('订单已保存');
      navigate(`/orders/${existing.id}`);
    } else {
      const res = createOrder(input);
      if (!res.ok) {
        setFormError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success('订单已保存为待完成');
      navigate(`/orders/${res.id}`);
    }
  };

  if (isEdit && !existing) {
    return (
      <GlassCard>
        <EmptyState
          icon="orders"
          title="订单不存在或已被删除"
          actions={<Button onClick={() => navigate('/orders')}>返回订单列表</Button>}
        />
      </GlassCard>
    );
  }

  return (
    <form className="order-form stack" onSubmit={submit} noValidate>
      <div className="page-head">
        <div>
          <h2 className="page-title">{isEdit ? '编辑订单' : '新建订单'}</h2>
          <p className="page-desc">选择游戏分类和代肝项目，填写数量与价格。保存时会写入价格快照，后续改价不影响本订单。</p>
        </div>
        <div className="page-head-actions">
          <Button onClick={() => navigate(existing ? `/orders/${existing.id}` : '/orders')}>取消</Button>
          <Button variant="primary" icon="check" type="submit">
            {isEdit ? '保存修改' : '保存为待完成'}
          </Button>
        </div>
      </div>

      <GlassCard className="stack">
        <h3 className="section-title">基本信息</h3>
        <div className="form-grid-3">
          <Field
            label="客户名称"
            required
            htmlFor="order-customer"
            error={submitted && !form.customerName.trim() ? '请填写客户名称' : null}
          >
            <TextInput
              id="order-customer"
              data-autofocus
              value={form.customerName}
              maxLength={60}
              placeholder="例如：张三"
              onChange={(e) => updateForm('customerName', e.target.value)}
            />
          </Field>
          <Field label="下单时间" required htmlFor="order-time">
            <TextInput
              id="order-time"
              type="datetime-local"
              value={toLocalInput(form.orderedAt)}
              onChange={(e) => {
                const iso = fromLocalInput(e.target.value);
                if (iso) updateForm('orderedAt', iso);
              }}
            />
          </Field>
          <Field label="游戏分类" required htmlFor="order-game">
            <Select id="order-game" value={form.gameId} onChange={(e) => handleGameChange(e.target.value)}>
              {!form.gameId && <option value="">请选择游戏分类</option>}
              {enabledGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              {gameOptionMissing && (
                <option value={gameOptionMissing.id}>{gameOptionMissing.name}（已停用）</option>
              )}
            </Select>
          </Field>
        </div>
        <Field label="订单备注" htmlFor="order-note">
          <TextArea id="order-note" rows={2} value={form.note} placeholder="可选：客户要求、交付时间等" onChange={(e) => updateForm('note', e.target.value)} />
        </Field>
      </GlassCard>

      <GlassCard className="stack" data-testid="credentials-card">
        <h3 className="section-title">客户账号信息</h3>
        <p className="page-desc">填写下单客户的游戏账号与密码，方便在订单详情里查看并登录完成订单。仅保存在本机并随备份导出。</p>
        <div className="form-grid-2">
          <Field label="客户账号" htmlFor="order-account">
            <TextInput
              id="order-account"
              value={form.account}
              maxLength={80}
              placeholder="例如：游戏账号 / 手机号"
              autoComplete="off"
              onChange={(e) => updateForm('account', e.target.value)}
            />
          </Field>
          <Field label="客户密码" htmlFor="order-password">
            <TextInput
              id="order-password"
              type="text"
              value={form.password}
              maxLength={80}
              placeholder="客户登录密码（详情中默认隐藏）"
              autoComplete="off"
              onChange={(e) => updateForm('password', e.target.value)}
            />
          </Field>
        </div>
      </GlassCard>

      <GlassCard className="stack">
        <div className="section-head">
          <div>
            <h3 className="section-title">代肝项目明细</h3>
            <p className="page-desc">范围价项目请手填实际单价；免费项目金额为 0 并保留记录。可直接手改单价或小计。</p>
          </div>
          <Button
            variant="primary"
            icon="plus"
            disabled={!form.gameId}
            onClick={() => setPickerOpen(true)}
          >
            添加代肝项目
          </Button>
        </div>
        {!form.gameId && <div className="hint-box">请先在上面选择游戏分类，再从该游戏的价目表选择代肝项目。</div>}
        {form.gameId && form.items.length === 0 && (
          <EmptyState
            icon="orders"
            title="还没有添加代肝项目"
            description="点击「添加代肝项目」，从当前游戏分类的价目表中选择（可多选）。"
            actions={
              <Button variant="primary" icon="plus" onClick={() => setPickerOpen(true)}>
                添加代肝项目
              </Button>
            }
          />
        )}
        {form.items.length > 0 && (
          <div className="order-items">
            <div className="order-items-head">
              <span>项目</span>
              <span>数量 / 单位</span>
              <span>实际单价</span>
              <span>小计</span>
              <span />
            </div>
            {itemDisplayGroups.map((entry) =>
              entry.type === 'single' ? (
                <OrderItemRow
                  key={entry.key}
                  item={entry.item}
                  index={entry.idx}
                  onChange={(next) => replaceItem(entry.idx, next)}
                  onRemove={() => removeItem(entry.idx)}
                />
              ) : (
                <div key={entry.key} className="order-item-group" data-testid={`order-item-group-${entry.parentId}`}>
                  <div className="order-item-group-head">
                    <button
                      type="button"
                      className="order-group-toggle"
                      aria-expanded={!collapsedGroups[entry.parentId]}
                      aria-label={`${collapsedGroups[entry.parentId] ? '展开' : '收起'}子项 ${entry.parentName}`}
                      onClick={() =>
                        setCollapsedGroups((prev) => ({ ...prev, [entry.parentId]: !prev[entry.parentId] }))
                      }
                    >
                      <Icon name={collapsedGroups[entry.parentId] ? 'chevronRight' : 'down'} size={15} />
                      <span className="order-group-name">{entry.parentName}</span>
                      <Badge tone="violet">组合项 · 已选 {entry.children.length} 项</Badge>
                    </button>
                    <span className="mono-num order-group-sum">
                      {formatCents(entry.children.reduce((sum, c) => sum + c.item.subtotal, 0))}
                    </span>
                  </div>
                  {!collapsedGroups[entry.parentId] && (
                    <div className="order-item-group-body">
                      {entry.children.map((child) => (
                        <OrderItemRow
                          key={child.item.id}
                          item={child.item}
                          index={child.idx}
                          onChange={(next) => replaceItem(child.idx, next)}
                          onRemove={() => removeItem(child.idx)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        )}
        {submitted && form.items.length === 0 && <div className="field-error">请至少选择一个代肝项目</div>}
      </GlassCard>

      {hosting && (
        <GlassCard className="stack" data-testid="hosting-card">
          <div className="section-head">
            <div>
              <h3 className="section-title">托管设置</h3>
              <p className="page-desc">
                订单包含托管类项目：默认从当天开始，按托管天数自动计算结束时间；也可以自行修改开始时间与结束时间。首页会每天提醒并展示托管进度。
              </p>
            </div>
            {hostingPreview && (
              <Badge tone={hostingPreview.status === 'active' ? 'green' : hostingPreview.status === 'upcoming' ? 'blue' : 'neutral'}>
                {hostingPreview.status === 'active'
                  ? `进行中 · 第 ${hostingPreview.dayNumber} / ${hostingPreview.totalDays} 天`
                  : hostingPreview.status === 'upcoming'
                    ? '未开始'
                    : '已结束'}
              </Badge>
            )}
          </div>
          <div className="form-grid-3">
            <Field
              label="托管天数"
              required
              htmlFor="order-hosting-days"
              error={submitted && !hostingDaysValid ? '请填写 1–3650 的整数' : null}
            >
              <TextInput
                id="order-hosting-days"
                type="number"
                min={1}
                max={3650}
                step={1}
                value={form.hostingDays}
                placeholder="例如：30"
                onChange={(e) => handleHostingDays(e.target.value)}
              />
            </Field>
            <Field label="开始时间" required htmlFor="order-hosting-start">
              <TextInput
                id="order-hosting-start"
                type="datetime-local"
                value={toLocalInput(form.hostingStartAt)}
                onChange={(e) => {
                  const iso = fromLocalInput(e.target.value);
                  if (iso) handleHostingStart(iso);
                }}
              />
            </Field>
            <Field label="结束时间" required htmlFor="order-hosting-end" hint="默认 = 开始时间 + 托管天数，可手动修改">
              <TextInput
                id="order-hosting-end"
                type="datetime-local"
                value={toLocalInput(form.hostingEndAt)}
                onChange={(e) => {
                  const iso = fromLocalInput(e.target.value);
                  if (iso) {
                    updateForm('hostingEndAt', iso);
                  }
                }}
              />
            </Field>
          </div>
        </GlassCard>
      )}

      <GlassCard className="stack">
        <h3 className="section-title">费用汇总</h3>
        <div className="totals-layout">
          <div className="totals-inputs stack">
            <div className="form-grid-2">
              <Field label="加急费（元）" htmlFor="order-rush">
                <MoneyInput id="order-rush" value={form.rushFee} allowEmpty={false} onChange={handleRushChange} />
              </Field>
              <Field label="折扣（元）" htmlFor="order-discount" hint="填写减免金额">
                <MoneyInput id="order-discount" value={form.discount} allowEmpty={false} onChange={handleDiscountChange} />
              </Field>
            </div>
            <Field
              label="最终总价（元）"
              htmlFor="order-total"
              hint={
                form.totalOverridden
                  ? '总价已手改，修改明细 / 加急费 / 折扣不会自动更新总价；可点击右侧恢复自动计算。'
                  : '自动计算 = 明细合计 + 加急费 − 折扣。直接修改这里即视为手动改总价。'
              }
            >
              <div className="row">
                <MoneyInput
                  id="order-total"
                  className="grow"
                  value={effectiveTotal}
                  allowEmpty={false}
                  onChange={handleTotalChange}
                />
                {form.totalOverridden && (
                  <>
                    <Badge tone="amber">已手改</Badge>
                    <Button size="sm" onClick={restoreAutoTotal}>
                      恢复自动计算
                    </Button>
                  </>
                )}
              </div>
            </Field>
            {auto.discountExcess && (
              <div className="hint-box warn">折扣金额大于「明细合计 + 加急费」，自动总价按 ¥0.00 计。</div>
            )}
          </div>
          <div className="totals-summary glass-soft">
            <div className="summary-row">
              <span>明细合计</span>
              <span className="mono-num" data-testid="summary-items-total">
                {formatCents(auto.itemsTotal)}
              </span>
            </div>
            <div className="summary-row">
              <span>加急费</span>
              <span className="mono-num">+ {formatCents(form.rushFee)}</span>
            </div>
            <div className="summary-row">
              <span>折扣</span>
              <span className="mono-num">− {formatCents(form.discount)}</span>
            </div>
            <div className="summary-row summary-total">
              <span>最终总价</span>
              <span className="mono-num" data-testid="summary-total">
                {formatCents(effectiveTotal)}
              </span>
            </div>
            {form.totalOverridden && <div className="summary-flag">总价已手动修改，不随明细自动变化</div>}
          </div>
        </div>
        {formError && (
          <div className="field-error form-error" role="alert">
            {formError}
          </div>
        )}
        <div className="form-actions">
          <Button onClick={() => navigate(existing ? `/orders/${existing.id}` : '/orders')}>取消</Button>
          <Button variant="primary" icon="check" type="submit">
            {isEdit ? '保存修改' : '保存为待完成'}
          </Button>
        </div>
      </GlassCard>

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={(picked) => {
          setForm((prev) => ({ ...prev, items: [...prev.items, ...picked] }));
          toast.success(`已添加 ${picked.length} 个项目`);
        }}
        game={selectedGame}
        groups={groups}
        items={items}
        addedIds={addedIds}
      />
    </form>
  );
}
