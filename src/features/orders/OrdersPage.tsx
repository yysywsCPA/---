import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Order } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import {
  Badge,
  Button,
  EmptyState,
  GlassCard,
  IconButton,
  SearchInput,
  Select,
  TextInput,
} from '@/components/ui';
import { filterOrders, ordersExcerpt } from '@/domain/selectors';
import { sortBySort } from '@/domain/priceTree';
import { formatCents } from '@/domain/money';
import { formatDateTime } from '@/lib/date';
import { CopySummaryButton } from './CopySummaryButton';

export function OrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const orders = useAppStore((s) => s.orders);
  const games = useAppStore((s) => s.games);
  const completeOrder = useAppStore((s) => s.completeOrder);
  const reopenOrder = useAppStore((s) => s.reopenOrder);
  const deleteOrder = useAppStore((s) => s.deleteOrder);

  const qParam = searchParams.get('q') ?? '';
  const statusParam = searchParams.get('status') ?? 'all';
  const gameParam = searchParams.get('game') ?? 'all';
  const fromParam = searchParams.get('from') ?? '';
  const toParam = searchParams.get('to') ?? '';
  const status = statusParam === 'pending' || statusParam === 'done' ? statusParam : 'all';

  const [keyword, setKeyword] = useState(qParam);

  // keep local keyword in sync with URL (e.g. navigation/back)
  useEffect(() => {
    setKeyword(qParam);
  }, [qParam]);

  // debounce keyword into the URL
  useEffect(() => {
    if (keyword === qParam) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (keyword.trim()) next.set('q', keyword);
      else next.delete('q');
      setSearchParams(next, { replace: true });
    }, 220);
    return () => clearTimeout(t);
  }, [keyword, qParam, searchParams, setSearchParams]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    setKeyword('');
    setSearchParams({}, { replace: true });
  };

  const hasFilter = !!(keyword.trim() || status !== 'all' || gameParam !== 'all' || fromParam || toParam);
  const filtered = useMemo(
    () => filterOrders(orders, { q: keyword, status, gameId: gameParam, from: fromParam, to: toParam }),
    [orders, keyword, status, gameParam, fromParam, toParam],
  );
  const sortedGames = useMemo(() => sortBySort(games), [games]);

  const handleComplete = async (o: Order) => {
    const ok = await confirmDialog({
      title: '标记订单已完成？',
      message: `客户「${o.customerName}」的订单将记录完成时间，并从首页待完成区移除。`,
      confirmText: '标记完成',
    });
    if (!ok) return;
    completeOrder(o.id);
    toast.success(`订单「${o.customerName}」已标记完成`);
  };

  const handleReopen = async (o: Order) => {
    const ok = await confirmDialog({
      title: '将已完成订单改回待完成？',
      message: `客户「${o.customerName}」的订单会清空完成时间，并重新回到首页待完成区。`,
      confirmText: '改回待完成',
    });
    if (!ok) return;
    reopenOrder(o.id);
    toast.success(`订单「${o.customerName}」已改回待完成`);
  };

  const handleDelete = async (o: Order) => {
    const ok = await confirmDialog({
      title: `删除订单「${o.customerName}」？`,
      message: '订单及其全部明细将被永久删除，无法恢复。',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteOrder(o.id);
    toast.success('订单已删除');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2 className="page-title">代肝订单</h2>
          <p className="page-desc">记录客户订单、代肝内容与价格。共 {orders.length} 单，其中待完成 {orders.filter((o) => o.status === 'pending').length} 单。</p>
        </div>
        <div className="page-head-actions">
          <Button variant="primary" icon="plus" onClick={() => navigate('/orders/new')}>
            新建订单
          </Button>
        </div>
      </div>

      <GlassCard className="filters-card">
        <div className="filters-grid">
          <div className="filter-field filter-search">
            <span className="filter-label">客户名称</span>
            <SearchInput value={keyword} onChange={setKeyword} placeholder="搜索客户名称" ariaLabel="按客户名称搜索" />
          </div>
          <label className="filter-field">
            <span className="filter-label">状态</span>
            <Select aria-label="按状态筛选" value={status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="all">全部状态</option>
              <option value="pending">待完成</option>
              <option value="done">已完成</option>
            </Select>
          </label>
          <label className="filter-field">
            <span className="filter-label">游戏分类</span>
            <Select aria-label="按游戏分类筛选" value={gameParam} onChange={(e) => setFilter('game', e.target.value)}>
              <option value="all">全部游戏</option>
              {sortedGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="filter-field">
            <span className="filter-label">下单时间从</span>
            <TextInput aria-label="下单时间从" type="date" value={fromParam} onChange={(e) => setFilter('from', e.target.value)} />
          </label>
          <label className="filter-field">
            <span className="filter-label">到</span>
            <TextInput aria-label="下单时间到" type="date" value={toParam} onChange={(e) => setFilter('to', e.target.value)} />
          </label>
          <div className="filter-field filter-reset">
            <Button size="sm" icon="refresh" disabled={!hasFilter} onClick={resetFilters}>
              清空筛选
            </Button>
          </div>
        </div>
      </GlassCard>

      <div className="list-summary">
        <span>
          共 {filtered.length} 条{hasFilter ? '（已筛选）' : ''}
        </span>
      </div>

      {orders.length === 0 ? (
        <GlassCard>
          <EmptyState
            icon="orders"
            title="还没有代肝订单"
            description="新建第一笔订单，选择游戏分类和代肝项目，自动计算价格。"
            actions={
              <Button variant="primary" icon="plus" onClick={() => navigate('/orders/new')}>
                新建订单
              </Button>
            }
          />
        </GlassCard>
      ) : filtered.length === 0 ? (
        <GlassCard>
          <EmptyState
            icon="search"
            title="筛选无结果"
            description="当前筛选条件下没有订单，可以清空筛选查看全部订单。"
            actions={<Button onClick={resetFilters}>清空筛选</Button>}
          />
        </GlassCard>
      ) : (
        <div className="order-list">
          {filtered.map((o) => (
            <div key={o.id} className={`glass-card order-row ${o.status === 'done' ? 'order-done' : ''}`}>
              <button type="button" className="order-row-main" onClick={() => navigate(`/orders/${o.id}`)}>
                <div className="order-row-top">
                  <span className="order-customer">{o.customerName}</span>
                  {o.status === 'done' ? <Badge tone="green">已完成</Badge> : <Badge tone="amber">待完成</Badge>}
                  {o.totalOverridden && <Badge tone="violet">总价手改</Badge>}
                </div>
                <div className="order-meta">
                  {o.gameName || '—'} · 下单 {formatDateTime(o.orderedAt)}
                  {o.status === 'done' && o.completedAt ? ` · 完成 ${formatDateTime(o.completedAt)}` : ''}
                </div>
                <div className="order-excerpt">{ordersExcerpt(o)}</div>
              </button>
              <div className="order-row-side">
                <div className="order-amount mono-num">{formatCents(o.total)}</div>
                <div className="order-actions">
                  <Button size="sm" onClick={() => navigate(`/orders/${o.id}`)}>
                    查看
                  </Button>
                  <Button size="sm" onClick={() => navigate(`/orders/${o.id}/edit`)}>
                    编辑
                  </Button>
                  <CopySummaryButton order={o} size="sm" />
                  {o.status === 'pending' ? (
                    <Button size="sm" icon="check" onClick={() => handleComplete(o)}>
                      标记完成
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => handleReopen(o)}>
                      改回待完成
                    </Button>
                  )}
                  <IconButton icon="trash" label={`删除订单 ${o.customerName}`} tone="danger" onClick={() => handleDelete(o)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
