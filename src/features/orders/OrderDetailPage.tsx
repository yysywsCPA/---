import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Badge, Button, EmptyState, GlassCard, IconButton } from '@/components/ui';
import { formatCents } from '@/domain/money';
import { referencePriceLabel } from '@/domain/orderSnapshot';
import { formatDateTime } from '@/lib/date';
import { getHostingProgress } from '@/domain/hosting';
import { copyText } from '@/lib/clipboard';
import { CopySummaryButton } from './CopySummaryButton';

export function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const order = useAppStore((s) => s.orders.find((o) => o.id === id));
  const completeOrder = useAppStore((s) => s.completeOrder);
  const reopenOrder = useAppStore((s) => s.reopenOrder);
  const deleteOrder = useAppStore((s) => s.deleteOrder);
  const [showPassword, setShowPassword] = useState(false);

  if (!order) {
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

  const handleComplete = async () => {
    const ok = await confirmDialog({
      title: '标记订单已完成？',
      message: `客户「${order.customerName}」的订单将记录完成时间，并从首页待完成区移除。\n完成后会自动清除已保存的客户账号与密码。`,
      confirmText: '标记完成',
    });
    if (!ok) return;
    completeOrder(order.id);
    toast.success('订单已标记完成，账号密码已自动清除');
  };

  const handleReopen = async () => {
    const ok = await confirmDialog({
      title: '将已完成订单改回待完成？',
      message: `客户「${order.customerName}」的订单会清空完成时间，并重新回到首页待完成区。`,
      confirmText: '改回待完成',
    });
    if (!ok) return;
    reopenOrder(order.id);
    toast.success('订单已改回待完成');
  };

  const handleDelete = async () => {
    const ok = await confirmDialog({
      title: `删除订单「${order.customerName}」？`,
      message: '订单及其全部明细将被永久删除，无法恢复。',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteOrder(order.id);
    toast.success('订单已删除');
    navigate('/orders');
  };

  const hostingProgress = getHostingProgress(order);
  const account = (order.account ?? '').trim();
  const password = order.password ?? '';
  const copyCredential = async (value: string, label: string) => {
    if (!value) {
      toast.info(`${label}为空`);
      return;
    }
    const ok = await copyText(value);
    if (ok) toast.success(`${label}已复制到剪贴板`);
    else toast.error(`${label}复制失败，请手动选择文本`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="row row-wrap">
            <h2 className="page-title">{order.customerName}</h2>
            {order.status === 'done' ? <Badge tone="green">已完成</Badge> : <Badge tone="amber">待完成</Badge>}
            {order.totalOverridden && <Badge tone="violet">总价已手改</Badge>}
          </div>
          <p className="page-desc">
            {order.gameName || '—'} · 下单 {formatDateTime(order.orderedAt)}
            {order.status === 'done' && order.completedAt ? ` · 完成 ${formatDateTime(order.completedAt)}` : ''}
          </p>
        </div>
        <div className="page-head-actions">
          <Button onClick={() => navigate('/orders')}>返回列表</Button>
          <Button onClick={() => navigate(`/orders/${order.id}/edit`)} icon="edit">
            编辑
          </Button>
          <CopySummaryButton order={order} />
          {order.status === 'pending' ? (
            <Button variant="primary" icon="check" onClick={handleComplete}>
              标记完成
            </Button>
          ) : (
            <Button onClick={handleReopen}>改回待完成</Button>
          )}
          <IconButton icon="trash" label="删除订单" tone="danger" onClick={handleDelete} />
        </div>
      </div>

      <div className="detail-layout">
        <GlassCard className="stack detail-items-card">
          <div className="section-head">
            <h3 className="section-title">代肝项目明细</h3>
            <span className="muted">{order.items.length} 项</span>
          </div>
          {order.items.length === 0 ? (
            <EmptyState icon="orders" title="没有明细" />
          ) : (
            <div className="table-wrap">
              <table className="detail-table">
                <thead>
                  <tr>
                    <th>项目</th>
                    <th>参考价</th>
                    <th>数量</th>
                    <th className="num">实际单价</th>
                    <th className="num">小计</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <div className="detail-item-name">
                          {it.name}
                          {it.subtotalOverridden && <Badge tone="amber">小计手改</Badge>}
                          {it.referenceType === 'range' && !it.actualPriceFilled && <Badge tone="amber">未填实际价</Badge>}
                        </div>
                        <div className="detail-item-sub">
                          {it.groupName}
                          {it.note ? ` · ${it.note}` : ''}
                        </div>
                      </td>
                      <td className="mono-num">{referencePriceLabel(it)}</td>
                      <td className="mono-num">
                        {Number(Number(it.quantity).toFixed(2))}
                        {it.unit}
                      </td>
                      <td className="num mono-num">{formatCents(it.actualUnitPrice)}</td>
                      <td className="num mono-num">{formatCents(it.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>

        <div className="stack detail-side">
          {hostingProgress && (
            <GlassCard className="stack-sm" data-testid="hosting-progress">
              <div className="section-head">
                <h3 className="section-title">托管进度</h3>
                <Badge tone={hostingProgress.status === 'active' ? 'green' : hostingProgress.status === 'upcoming' ? 'blue' : 'neutral'}>
                  {hostingProgress.status === 'active' ? '进行中' : hostingProgress.status === 'upcoming' ? '未开始' : '已结束'}
                </Badge>
              </div>
              <div className="hosting-progress-line">
                <span className="hosting-progress-day" data-testid="hosting-day">
                  第 {hostingProgress.dayNumber} / {hostingProgress.totalDays} 天
                </span>
                <span className="muted">剩余 {hostingProgress.remainingDays} 天</span>
              </div>
              <div
                className="hosting-progress-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={hostingProgress.percent}
                aria-label="托管进度"
              >
                <div className="hosting-progress-fill" style={{ width: `${hostingProgress.percent}%` }} />
              </div>
              <div className="detail-kv">
                <span>开始时间</span>
                <span data-testid="hosting-start">{formatDateTime(order.hostingStartAt)}</span>
              </div>
              <div className="detail-kv">
                <span>结束时间</span>
                <span data-testid="hosting-end">{formatDateTime(order.hostingEndAt)}</span>
              </div>
            </GlassCard>
          )}
          <GlassCard className="stack-sm" data-testid="order-credentials">
            <div className="section-head">
              <h3 className="section-title">客户账号信息</h3>
              <span className="muted">仅本机可见</span>
            </div>
            <div className="cred-row">
              <span className="cred-label">账号</span>
              <span className="cred-value" data-testid="order-account-value">
                {account || '未填写'}
              </span>
              <Button size="sm" icon="copy" aria-label="复制账号" disabled={!account} onClick={() => copyCredential(account, '账号')}>
                复制
              </Button>
            </div>
            <div className="cred-row">
              <span className="cred-label">密码</span>
              <span className="cred-value cred-password" data-testid="order-password-value">
                {password ? (showPassword ? password : '•'.repeat(Math.min(12, Math.max(6, password.length)))) : '未填写'}
              </span>
              <Button size="sm" disabled={!password} onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? '隐藏密码' : '显示密码'}
              </Button>
              <Button size="sm" icon="copy" aria-label="复制密码" disabled={!password} onClick={() => copyCredential(password, '密码')}>
                复制
              </Button>
            </div>
            <div className="hint-box">账号密码仅保存在当前电脑本机，订单标记完成后会自动清除。</div>
          </GlassCard>
          <GlassCard className="stack-sm">
            <h3 className="section-title">费用汇总</h3>
            <div className="summary-row">
              <span>明细合计</span>
              <span className="mono-num">{formatCents(order.itemsTotal)}</span>
            </div>
            <div className="summary-row">
              <span>加急费</span>
              <span className="mono-num">+ {formatCents(order.rushFee)}</span>
            </div>
            <div className="summary-row">
              <span>折扣</span>
              <span className="mono-num">− {formatCents(order.discount)}</span>
            </div>
            <div className="summary-row summary-total">
              <span>最终总价</span>
              <span className="mono-num">{formatCents(order.total)}</span>
            </div>
            {order.totalOverridden && <div className="summary-flag">最终总价已手动修改</div>}
          </GlassCard>

          <GlassCard className="stack-sm">
            <h3 className="section-title">订单信息</h3>
            <div className="detail-kv">
              <span>客户名称</span>
              <span>{order.customerName}</span>
            </div>
            <div className="detail-kv">
              <span>游戏分类</span>
              <span>{order.gameName || '—'}</span>
            </div>
            <div className="detail-kv">
              <span>下单时间</span>
              <span>{formatDateTime(order.orderedAt)}</span>
            </div>
            <div className="detail-kv">
              <span>状态</span>
              <span>{order.status === 'done' ? '已完成' : '待完成'}</span>
            </div>
            <div className="detail-kv">
              <span>完成时间</span>
              <span>{order.status === 'done' && order.completedAt ? formatDateTime(order.completedAt) : '—'}</span>
            </div>
            <div className="detail-kv">
              <span>最近修改</span>
              <span>{formatDateTime(order.updatedAt)}</span>
            </div>
          </GlassCard>

          <GlassCard className="stack-sm">
            <h3 className="section-title">备注</h3>
            <div className="detail-note">{order.note.trim() || '无备注'}</div>
          </GlassCard>
        </div>
      </div>
    </>
  );
}
