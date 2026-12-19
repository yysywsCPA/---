import type { Order } from '@/data/types';
import { buildOrderSummary } from '@/domain/orderSnapshot';
import { copyText } from '@/lib/clipboard';
import { toast } from '@/store/uiStore';
import { Button } from '@/components/ui';

export function CopySummaryButton({ order, size = 'md' }: { order: Order; size?: 'sm' | 'md' }) {
  return (
    <Button
      size={size}
      icon="copy"
      onClick={async () => {
        const ok = await copyText(buildOrderSummary(order));
        if (ok) toast.success('订单摘要已复制到剪贴板');
        else toast.error('复制失败，请检查浏览器剪贴板权限');
      }}
    >
      复制摘要
    </Button>
  );
}
