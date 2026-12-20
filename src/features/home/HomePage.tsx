import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Message, Order, Platform } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast, useUiStore } from '@/store/uiStore';
import { Badge, Button, EmptyState, GlassCard, IconButton } from '@/components/ui';
import { Icon } from '@/components/icons';
import {
  getHomeMessages,
  getPendingOrders,
  messageExcerpt,
  messageTitle,
  ordersExcerpt,
} from '@/domain/selectors';
import { formatCents } from '@/domain/money';
import { formatDateTime, formatTime } from '@/lib/date';
import { getTodayHostingReminders } from '@/domain/hosting';
import { HomeRevenue } from './HomeRevenue';

const MAX_HOME_MESSAGES = 50;
const MAX_HOME_ORDERS = 200;

function useOpenPlatform() {
  const navigate = useNavigate();
  const openManualMessage = useUiStore((s) => s.openManualMessage);
  return (p: Platform) => {
    if (p.openMode === 'manual' || !p.url) {
      toast.info(`「${p.name}」仅支持手动录入，已打开录入窗口`);
      openManualMessage(p.id);
      return;
    }
    if (p.openMode === 'external') {
      window.open(p.url, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(`/messages?platform=${p.id}`);
  };
}

function HomeMessages() {
  const navigate = useNavigate();
  const messages = useAppStore((s) => s.messages);
  const platforms = useAppStore((s) => s.platforms);
  const setMessageRead = useAppStore((s) => s.setMessageRead);
  const setMessageHandled = useAppStore((s) => s.setMessageHandled);
  const openManualMessage = useUiStore((s) => s.openManualMessage);
  const openPlatform = useOpenPlatform();

  const pending = useMemo(() => getHomeMessages(messages), [messages]);
  const shown = pending.slice(0, MAX_HOME_MESSAGES);
  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const webEntry = enabledPlatforms.find((p) => p.url && p.openMode !== 'manual');

  const jump = (m: Message) => {
    const p = platforms.find((x) => x.id === m.platformId);
    if (!p) {
      toast.info('原平台已删除，仅保留这条消息记录');
      return;
    }
    openPlatform(p);
  };

  return (
    <GlassCard className="home-section" data-testid="home-messages">
      <div className="section-head">
        <div className="row row-wrap">
          <h3 className="section-title">后台消息</h3>
          <span className="count-pill">{pending.length} 条待关注</span>
        </div>
        <div className="row row-wrap">
          <Button size="sm" icon="note" onClick={() => openManualMessage(null)}>
            手动录入
          </Button>
          <Button size="sm" icon="arrowLeft" onClick={() => navigate('/messages')}>
            进入消息聚合
          </Button>
        </div>
      </div>

      <div className="home-platform-row">
        <span className="home-platform-label">平台入口</span>
        {enabledPlatforms.length === 0 ? (
          <span className="muted">暂无启用平台</span>
        ) : (
          enabledPlatforms.map((p) => (
            <button key={p.id} type="button" className="platform-pill platform-pill-sm" onClick={() => openPlatform(p)} title={p.url || '仅手动录入'}>
              <Icon name="globe" size={14} />
              <span>{p.name}</span>
            </button>
          ))
        )}
        <button type="button" className="link-btn" onClick={() => navigate('/messages?manage=1')}>
          管理平台
        </button>
      </div>

      {pending.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="暂无未读或待处理消息"
          description="可以添加平台并打开网页版查看，或把需要记录的通知手动录入 / 粘贴进来。"
          actions={
            <>
              <Button icon="globe" onClick={() => navigate('/messages?manage=1')}>
                添加平台
              </Button>
              <Button
                icon="external"
                disabled={!webEntry}
                onClick={() => {
                  if (webEntry) openPlatform(webEntry);
                }}
              >
                打开网页版
              </Button>
              <Button variant="primary" icon="note" onClick={() => openManualMessage(null)}>
                手动录入消息
              </Button>
            </>
          }
        />
      ) : (
        <>
          <div className="home-msg-list home-list-scroll" data-testid="home-messages-scroll">
            {shown.map((m) => (
              <div key={m.id} className={`home-msg-row ${!m.read ? 'unread' : ''}`}>
                <button type="button" className="home-row-main" onClick={() => navigate(`/messages?focus=${m.id}`)}>
                  <div className="home-msg-top">
                    {!m.read && <span className="unread-dot" aria-label="未读" />}
                    {m.pinned && <Icon name="pin" size={13} className="pin-icon" />}
                    <span className="msg-platform">{m.platformNameSnapshot || '未知平台'}</span>
                    <span className="home-msg-title">{messageTitle(m)}</span>
                    <span className="home-msg-time">{formatTime(m.receivedAt)}</span>
                  </div>
                  <div className="home-msg-excerpt">{messageExcerpt(m, 90)}</div>
                  <div className="home-msg-status">
                    {m.read ? <Badge tone="neutral">已读</Badge> : <Badge tone="blue">未读</Badge>}
                    {m.handled ? <Badge tone="green">已处理</Badge> : <Badge tone="amber">待处理</Badge>}
                    {m.pinned && <Badge tone="violet">置顶</Badge>}
                  </div>
                </button>
                <div className="home-msg-actions">
                  <Button
                    size="sm"
                    disabled={m.read}
                    onClick={() => {
                      setMessageRead(m.id, true);
                      toast.success('已标为已读');
                    }}
                  >
                    标已读
                  </Button>
                  <Button
                    size="sm"
                    disabled={m.handled}
                    onClick={() => {
                      setMessageHandled(m.id, true);
                      if (!m.read) setMessageRead(m.id, true);
                      toast.success('已标为已处理');
                    }}
                  >
                    标已处理
                  </Button>
                  <IconButton icon="external" label="跳转原平台" onClick={() => jump(m)} />
                </div>
              </div>
            ))}
          </div>
          {pending.length > shown.length && (
            <div className="home-more">
              <span className="muted">还有 {pending.length - shown.length} 条待关注消息</span>
              <Button size="sm" onClick={() => navigate('/messages')}>
                查看全部
              </Button>
            </div>
          )}
        </>
      )}
    </GlassCard>
  );
}

function HomeTasks() {
  const navigate = useNavigate();
  const orders = useAppStore((s) => s.orders);
  const completeOrder = useAppStore((s) => s.completeOrder);
  const pending = useMemo(() => getPendingOrders(orders), [orders]);
  const shown = pending.slice(0, MAX_HOME_ORDERS);

  const handleComplete = async (o: Order) => {
    const ok = await confirmDialog({
      title: '确认订单已完成？',
      message: `客户「${o.customerName}」 · 最终金额 ${formatCents(o.total)}\n确认后会记录完成时间，订单将从首页待完成区移除。`,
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
            {shown.map((o) => (
              <div key={o.id} className="home-task-row">
                <button type="button" className="home-row-main" onClick={() => navigate(`/orders/${o.id}`)}>
                  <div className="home-task-top">
                    <span className="home-task-customer">{o.customerName}</span>
                    <Badge tone="neutral">{o.gameName || '—'}</Badge>
                    {o.totalOverridden && <Badge tone="violet">总价手改</Badge>}
                    <span className="home-task-amount mono-num">{formatCents(o.total)}</span>
                  </div>
                  <div className="home-task-excerpt">{ordersExcerpt(o)}</div>
                  <div className="home-task-time">下单时间：{formatDateTime(o.orderedAt)}</div>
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
            ))}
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
          <p className="page-desc">先看未读 / 待处理消息和待完成任务。所有数据保存在当前电脑本地。</p>
        </div>
      </div>
      <HomeHostingReminders />
      <div className="home-grid">
        <HomeMessages />
        <HomeTasks />
      </div>
      <HomeRevenue />
    </div>
  );
}
