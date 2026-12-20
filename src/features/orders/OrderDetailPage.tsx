import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Badge, Button, EmptyState, GlassCard, IconButton } from '@/components/ui';
import { Icon } from '@/components/icons';
import { formatCents } from '@/domain/money';
import { referencePriceLabel } from '@/domain/orderSnapshot';
import { formatDateTime } from '@/lib/date';
import { getHostingProgress } from '@/domain/hosting';
import { copyText } from '@/lib/clipboard';
import { MAX_PROOF_IMAGES, readProofImageFiles } from '@/lib/imageProof';
import { CopySummaryButton } from './CopySummaryButton';

type ProofTarget = { kind: 'item'; itemId: string; label: string } | { kind: 'hosting'; date: string; label: string };

function dateKeyOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const order = useAppStore((s) => s.orders.find((o) => o.id === id));
  const completeOrder = useAppStore((s) => s.completeOrder);
  const reopenOrder = useAppStore((s) => s.reopenOrder);
  const deleteOrder = useAppStore((s) => s.deleteOrder);
  const setOrderItemCompleted = useAppStore((s) => s.setOrderItemCompleted);
  const addOrderItemProofImages = useAppStore((s) => s.addOrderItemProofImages);
  const removeOrderItemProofImage = useAppStore((s) => s.removeOrderItemProofImage);
  const confirmHostingDay = useAppStore((s) => s.confirmHostingDay);
  const removeHostingDayConfirmation = useAppStore((s) => s.removeHostingDayConfirmation);
  const addHostingDayProofImages = useAppStore((s) => s.addHostingDayProofImages);
  const removeHostingDayProofImage = useAppStore((s) => s.removeHostingDayProofImage);
  const [showPassword, setShowPassword] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);
  const proofTargetRef = useRef<ProofTarget | null>(null);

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
  const totalItems = order.items.length;
  const doneItems = order.items.filter((it) => it.completed).length;
  const itemPercent = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;
  const todayKey = dateKeyOf(new Date());
  const hostingLogs = order.hostingLogs ?? [];
  const todayLog = hostingLogs.find((l) => l.date === todayKey) ?? null;
  const historyLogs = hostingLogs.filter((l) => l.date !== todayKey).sort((a, b) => b.date.localeCompare(a.date));
  const triggerProof = (target: ProofTarget) => {
    proofTargetRef.current = target;
    proofInputRef.current?.click();
  };
  const handleProofFiles = async (files: File[] | null) => {
    const target = proofTargetRef.current;
    proofTargetRef.current = null;
    if (!target || !files || files.length === 0) return;
    setProofBusy(true);
    try {
      const images = await readProofImageFiles(files);
      const res =
        target.kind === 'item'
          ? addOrderItemProofImages(order.id, target.itemId, images)
          : addHostingDayProofImages(order.id, target.date, images);
      if (res.ok) toast.success(`已添加 ${images.length} 张完成凭证`);
      else toast.error(res.error);
    } catch (e) {
      toast.error((e as Error).message || '读取图片失败');
    } finally {
      setProofBusy(false);
    }
  };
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
      <input
        ref={proofInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="选择完成凭证图片"
        data-testid="order-proof-input"
        onChange={(e) => {
          // 先取出文件列表再清空 input，否则 FileList 会被同步清空
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void handleProofFiles(files);
        }}
      />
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
          <GlassCard className="stack-sm" data-testid="order-progress">
            <div className="section-head">
              <h3 className="section-title">任务完成进度</h3>
              <Badge tone={totalItems > 0 && doneItems === totalItems ? 'green' : 'neutral'}>
                已完成 {doneItems} / {totalItems} 项
              </Badge>
            </div>
            <div className="hosting-progress-line">
              <span className="hosting-progress-day">
                已完成 {doneItems} / {totalItems} 项
              </span>
              <span className="muted">{itemPercent}%</span>
            </div>
            <div
              className="hosting-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={itemPercent}
              aria-label="任务完成进度"
            >
              <div className="hosting-progress-fill" style={{ width: `${itemPercent}%` }} />
            </div>
            {totalItems === 0 ? (
              <div className="muted">订单没有可确认的项目</div>
            ) : (
              <div className="progress-list">
                {order.items.map((it) => {
                  const imgs = it.proofImages ?? [];
                  return (
                    <div key={it.id} className={`progress-item ${it.completed ? 'is-done' : ''}`} data-testid={`progress-item-${it.id}`}>
                      <div className="progress-item-row">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={!!it.completed}
                          aria-label={`确认完成 ${it.name}`}
                          className={`progress-check ${it.completed ? 'is-done' : ''}`}
                          onClick={() => setOrderItemCompleted(order.id, it.id, !it.completed)}
                        >
                          {it.completed && <Icon name="check" size={13} />}
                        </button>
                        <div className="grow progress-item-main">
                          <div className="progress-item-name">{it.name}</div>
                          <div className="progress-item-meta">
                            {it.groupName || '项目'}
                            {it.completed ? ` · 已完成${it.completedAt ? ` · ${formatDateTime(it.completedAt)}` : ''}` : ' · 待确认'}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          icon="upload"
                          aria-label={`添加凭证 ${it.name}`}
                          disabled={proofBusy}
                          onClick={() => triggerProof({ kind: 'item', itemId: it.id, label: it.name })}
                        >
                          凭证
                        </Button>
                      </div>
                      {imgs.length > 0 && (
                        <div className="proof-list">
                          {imgs.map((src, i) => (
                            <div className="proof-thumb" key={i}>
                              <img src={src} alt={`${it.name} 完成凭证 ${i + 1}`} />
                              <button
                                type="button"
                                className="proof-del"
                                aria-label={`删除凭证 ${it.name} ${i + 1}`}
                                onClick={() => removeOrderItemProofImage(order.id, it.id, i)}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="hint-box">
              每完成一个项目/子项即可单独确认，并可导入图片作为完成凭证（每个项目最多 {MAX_PROOF_IMAGES} 张）。
            </div>
          </GlassCard>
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
          {hostingProgress && (
            <GlassCard className="stack-sm" data-testid="hosting-daily">
              <div className="section-head">
                <h3 className="section-title">每日托管确认</h3>
                <Badge tone={todayLog ? 'green' : 'amber'}>已确认 {hostingLogs.length} 天</Badge>
              </div>
              <div className="hosting-today-row" data-testid="hosting-today">
                <div className="grow">
                  <div className="hosting-today-title">今日托管（{todayKey}）</div>
                  <div className="muted">
                    {todayLog ? `已确认完成 · ${formatDateTime(todayLog.confirmedAt)}` : '完成今天的托管任务后点击右侧按钮确认'}
                  </div>
                </div>
                {todayLog ? (
                  <div className="row row-wrap">
                    <Button
                      size="sm"
                      icon="upload"
                      aria-label="添加今日托管凭证"
                      disabled={proofBusy}
                      onClick={() => triggerProof({ kind: 'hosting', date: todayKey, label: '今日托管' })}
                    >
                      添加凭证
                    </Button>
                    <Button
                      size="sm"
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: '取消今日托管确认？',
                          message: '取消后今日确认记录与凭证图片将一并移除。',
                          confirmText: '取消确认',
                          danger: true,
                        });
                        if (!ok) return;
                        removeHostingDayConfirmation(order.id, todayKey);
                        toast.success('已取消今日托管确认');
                      }}
                    >
                      取消确认
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    icon="check"
                    data-testid="hosting-confirm-today"
                    onClick={() => {
                      const res = confirmHostingDay(order.id, todayKey);
                      if (res.ok) toast.success('今日托管已完成确认');
                      else toast.error(res.error);
                    }}
                  >
                    确认今日托管完成
                  </Button>
                )}
              </div>
              {todayLog && todayLog.images.length > 0 && (
                <div className="proof-list">
                  {todayLog.images.map((src, i) => (
                    <div className="proof-thumb" key={i}>
                      <img src={src} alt={`今日托管凭证 ${i + 1}`} />
                      <button
                        type="button"
                        className="proof-del"
                        aria-label={`删除托管凭证 ${i + 1}`}
                        onClick={() => removeHostingDayProofImage(order.id, todayKey, i)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {historyLogs.length > 0 && (
                <div className="hosting-log-list" data-testid="hosting-log-list">
                  {historyLogs.map((log) => (
                    <div key={log.date} className="hosting-log-row" data-testid={`hosting-log-${log.date}`}>
                      <div className="row row-wrap">
                        <Badge tone="green">{log.date}</Badge>
                        <span className="muted">已确认 {formatDateTime(log.confirmedAt)}</span>
                        <span className="muted">{log.images.length} 张凭证</span>
                      </div>
                      <div className="row row-wrap">
                        <Button
                          size="sm"
                          icon="upload"
                          aria-label={`添加 ${log.date} 托管凭证`}
                          disabled={proofBusy}
                          onClick={() => triggerProof({ kind: 'hosting', date: log.date, label: log.date })}
                        >
                          凭证
                        </Button>
                        <Button
                          size="sm"
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: `取消 ${log.date} 的托管确认？`,
                              message: '取消后该日确认记录与凭证图片将一并移除。',
                              confirmText: '取消确认',
                              danger: true,
                            });
                            if (!ok) return;
                            removeHostingDayConfirmation(order.id, log.date);
                            toast.success(`已取消 ${log.date} 的托管确认`);
                          }}
                        >
                          取消确认
                        </Button>
                      </div>
                      {log.images.length > 0 && (
                        <div className="proof-list">
                          {log.images.map((src, i) => (
                            <div className="proof-thumb" key={i}>
                              <img src={src} alt={`${log.date} 托管凭证 ${i + 1}`} />
                              <button
                                type="button"
                                className="proof-del"
                                aria-label={`删除 ${log.date} 托管凭证 ${i + 1}`}
                                onClick={() => removeHostingDayProofImage(order.id, log.date, i)}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="hint-box">托管类订单每天完成后确认一次，并可为每天上传图片作为完成证明。</div>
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
