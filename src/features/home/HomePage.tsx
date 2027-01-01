import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Order } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Badge, Button, EmptyState, GlassCard } from '@/components/ui';
import { Icon } from '@/components/icons';
import { getOrderItemProgress, getPendingOrders, ordersExcerpt } from '@/domain/selectors';
import { formatCents } from '@/domain/money';
import { formatDateTime } from '@/lib/date';
import { getTodayHostingReminders } from '@/domain/hosting';
import { HomeRevenue } from './HomeRevenue';

const MAX_HOME_ORDERS = 200;

function HomeTasks() {
  const navigate = useNavigate();
  const orders = useAppStore((s) => s.orders);
  const completeOrder = useAppStore((s) => s.completeOrder);
  const pending = useMemo(() => getPendingOrders(orders), [orders]);
  const shown = pending.slice(0, MAX_HOME_ORDERS);

  const handleComplete = async (o: Order) => {
    const ok = await confirmDialog({
      title: '确认订单已完成？',
      message: `客户「${o.customerName}」 · 最终金额 ${formatCents(o.total)}\n确认后会记录完成时间，订单将从首页待完成区移除，并自动清除已保存的客户账号与密码。`,
      confirmText: '标记完成',
    });
    if (!ok) return;
    completeOrder(o.id);
    toast.success(`订单「${o.customerName}」已标记完成`);
  };

  return (
    <GlassCard className="home-section" data-testid="home-tasks">
      <div className="section-head">
        <div className="row row-wrap">
          <h3 className="section-title">待完成任务</h3>
          <span className="count-pill">{pending.length} 单待完成</span>
        </div>
        <div className="row row-wrap">
          <Button size="sm" variant="primary" icon="plus" onClick={() => navigate('/orders/new')}>
            新建订单
          </Button>
        </div>
      </div>

      {pending.length === 0 ? (
        <EmptyState
          icon="orders"
          title="没有待完成的代肝订单"
          description="客户下单后，可以新建订单并选择价目项目。"
          actions={
            <Button variant="primary" icon="plus" onClick={() => navigate('/orders/new')}>
              新建订单
            </Button>
          }
        />
      ) : (
        <>
          <div className="home-task-list home-list-scroll" data-testid="home-tasks-scroll">
            {shown.map((o) => {
              const progress = getOrderItemProgress(o);
              const account = (o.account ?? '').trim();
              return (
              <div key={o.id} className="home-task-row">
                <button type="button" className="home-row-main" onClick={() => navigate(`/orders/${o.id}`)}>
                  <div className="home-task-top">
                    <span className="home-task-customer">{o.customerName}</span>
                    {account && (
                      <span
                        className="home-task-account"
                        data-testid="home-task-account"
                        title={`客户账号：${account}`}
                      >
                        账号：{account}
                      </span>
                    )}
                    <Badge tone="neutral">{o.gameName || '—'}</Badge>
                    {o.totalOverridden && <Badge tone="violet">总价手改</Badge>}
                    <span className="home-task-amount mono-num">{formatCents(o.total)}</span>
                  </div>
                  <div className="home-task-excerpt">{ordersExcerpt(o)}</div>
                  <div className="home-task-meta">
                    <span className="home-task-time">下单时间：{formatDateTime(o.orderedAt)}</span>
                    <div
                      className="home-task-progress"
                      role="progressbar"
                      aria-label={`订单完成进度 ${o.customerName}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.percent}
                      title={`已完成 ${progress.done}/${progress.total} 项`}
                    >
                      <div className="home-task-progress-fill" style={{ width: `${progress.percent}%` }} />
                    </div>
                    <span className="home-task-progress-text">
                      已完成 {progress.done}/{progress.total} 项 · {progress.percent}%
                    </span>
                  </div>
                </button>
                <div className="home-task-actions">
                  <Button size="sm" onClick={() => navigate(`/orders/${o.id}`)}>
                    查看详情
                  </Button>
                  <Button size="sm" variant="primary" icon="check" onClick={() => handleComplete(o)}>
                    标记完成
                  </Button>
                </div>
              </div>
              );
            })}
          </div>
          {pending.length > shown.length && (
            <div className="home-more">
              <span className="muted">还有 {pending.length - shown.length} 单待完成</span>
              <Button size="sm" onClick={() => navigate('/orders?status=pending')}>
                查看全部
              </Button>
            </div>
          )}
        </>
      )}
    </GlassCard>
  );
}

function HomeHostingReminders() {
  const navigate = useNavigate();
  const orders = useAppStore((s) => s.orders);
  const reminders = useMemo(() => getTodayHostingReminders(orders), [orders]);
  if (reminders.length === 0) return null;
  return (
    <GlassCard className="hosting-reminders" data-testid="home-hosting-reminders">
      <div className="section-head">
        <div className="row row-wrap">
          <h3 className="section-title">今日托管提醒</h3>
          <span className="count-pill">{reminders.length} 单进行中</span>
        </div>
      </div>
      <div className="hosting-reminder-list">
        {reminders.map(({ order, progress }) => (
          <button key={order.id} type="button" className="hosting-reminder-row" onClick={() => navigate(`/orders/${order.id}`)}>
            <div className="hosting-reminder-main">
              <div className="row row-wrap">
                <span className="hosting-reminder-customer">{order.customerName}</span>
                <Badge tone="neutral">{order.gameName || '—'}</Badge>
                <Badge tone="green">
                  第 {progress.dayNumber} / {progress.totalDays} 天
                </Badge>
                <span className="hosting-reminder-remaining">剩余 {progress.remainingDays} 天</span>
              </div>
              <div className="hosting-reminder-bar">
                <div className="hosting-reminder-fill" style={{ width: `${progress.percent}%` }} />
              </div>
              <div className="hosting-reminder-sub">托管周期：{formatDateTime(order.hostingStartAt)} 至 {formatDateTime(order.hostingEndAt)}</div>
            </div>
            <Icon name="chevronRight" size={16} />
          </button>
        ))}
      </div>
    </GlassCard>
  );
}

export function HomePage() {
  return (
    <div className="home-page" data-testid="home-page">
      <div className="page-head">
        <div>
          <h2 className="page-title">工作台</h2>
          <p className="page-desc">查看今日托管提醒、待完成任务与收入统计。所有数据保存在当前电脑本地。</p>
        </div>
      </div>
      <HomeHostingReminders />
      <div className="home-main-grid" data-testid="home-main-grid">
        <div className="home-grid home-grid--single">
          <HomeTasks />
        </div>
        <HomeRevenue />
      </div>
    </div>
  );
}
