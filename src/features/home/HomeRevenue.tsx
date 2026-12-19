import { useMemo, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { Badge, EmptyState, GlassCard, SegmentedControl } from '@/components/ui';
import { formatCents } from '@/domain/money';
import { getDailyRevenue, getRevenueSummary, sumRevenue } from '@/domain/revenue';

type RangeKey = '7' | '14' | '30';

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string }> = [
  { value: '7', label: '近7天' },
  { value: '14', label: '近14天' },
  { value: '30', label: '近30天' },
];

export function HomeRevenue() {
  const orders = useAppStore((s) => s.orders);
  const [range, setRange] = useState<RangeKey>('7');
  const days = Number(range);
  const daily = useMemo(() => getDailyRevenue(orders, days), [orders, days]);
  const summary = useMemo(() => getRevenueSummary(orders), [orders]);
  const rangeTotal = useMemo(() => sumRevenue(daily), [daily]);
  const maxRevenue = Math.max(1, ...daily.map((d) => d.revenue));

  return (
    <GlassCard className="revenue-card" data-testid="home-revenue">
      <div className="section-head revenue-head">
        <div>
          <div className="row row-wrap">
            <h3 className="section-title">每日收入</h3>
            <Badge tone="green">按完成日期统计</Badge>
          </div>
          <p className="page-desc">收入按订单标记完成的日期记录，金额取订单最终总价；改回待完成后不再计入。</p>
        </div>
        <SegmentedControl ariaLabel="收入统计时间范围" value={range} options={RANGE_OPTIONS} onChange={setRange} />
      </div>

      <div className="revenue-metrics">
        <div className="revenue-metric revenue-metric-primary">
          <span className="revenue-metric-label">今日收入</span>
          <span className="revenue-metric-value mono-num" data-testid="revenue-today">
            {formatCents(summary.today)}
          </span>
          <span className="revenue-metric-sub">{summary.ordersToday} 单完成</span>
        </div>
        <div className="revenue-metric">
          <span className="revenue-metric-label">近 7 日收入</span>
          <span className="revenue-metric-value mono-num" data-testid="revenue-last7">
            {formatCents(summary.last7)}
          </span>
          <span className="revenue-metric-sub">{summary.ordersLast7} 单完成</span>
        </div>
        <div className="revenue-metric">
          <span className="revenue-metric-label">近 30 日收入</span>
          <span className="revenue-metric-value mono-num" data-testid="revenue-last30">
            {formatCents(summary.last30)}
          </span>
          <span className="revenue-metric-sub">累计完成 {summary.totalCompleted} 单</span>
        </div>
        <div className="revenue-metric">
          <span className="revenue-metric-label">当前区间合计</span>
          <span className="revenue-metric-value mono-num" data-testid="revenue-range-total">
            {formatCents(rangeTotal)}
          </span>
          <span className="revenue-metric-sub">近 {days} 天</span>
        </div>
      </div>

      {summary.totalCompleted === 0 ? (
        <EmptyState
          icon="orders"
          title="暂无收入数据"
          description="把订单标记为「已完成」后，这里会按完成日期展示每天的收入柱状图。"
        />
      ) : (
        <div className="revenue-chart-wrap">
          <div
            className="revenue-chart"
            role="img"
            aria-label={`近${days}天每日收入柱状图，区间合计 ${formatCents(rangeTotal)}`}
          >
            {daily.map((d, idx) => {
              const pct = d.revenue > 0 ? Math.max(4, Math.round((d.revenue / maxRevenue) * 100)) : 0;
              const showLabel = days <= 14 || idx % 5 === 0 || idx === daily.length - 1;
              const showValue = d.revenue > 0 && (days <= 14 || idx === daily.length - 1);
              return (
                <div
                  key={d.date}
                  className={`revenue-bar-col ${d.revenue > 0 ? 'has-revenue' : ''}`}
                  data-testid={`revenue-bar-${d.date}`}
                  title={`${d.date}：${formatCents(d.revenue)}（${d.orderCount} 单）`}
                >
                  <div className="revenue-bar-value">{showValue ? formatCents(d.revenue) : ''}</div>
                  <div className="revenue-bar-track">
                    <div className="revenue-bar-fill" style={{ height: d.revenue > 0 ? `${pct}%` : '2px' }} />
                  </div>
                  <div className="revenue-bar-label">{showLabel ? d.label : ''}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </GlassCard>
  );
}
