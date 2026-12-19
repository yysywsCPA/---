import { useEffect, useState } from 'react';
import type { Platform } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { toast, useUiStore } from '@/store/uiStore';
import { Badge, Button, EmptyState, Modal } from '@/components/ui';
import {
  closeReaderWindowViaLocal,
  effectiveReaderConfig,
  openReaderLoginWindow,
  readPlatformNotificationsViaLocal,
} from '@/domain/localReader';

interface RowStatus {
  type: 'ok' | 'error' | 'info';
  text: string;
}

export function AutoReadModal({ open, onClose, onManage }: { open: boolean; onClose: () => void; onManage: () => void }) {
  const platforms = useAppStore((s) => s.platforms);
  const ingestWebMessages = useAppStore((s) => s.ingestWebMessages);
  const openManualMessage = useUiStore((s) => s.openManualMessage);
  const [busy, setBusy] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>({});

  useEffect(() => {
    if (open) {
      setStatuses({});
      setBusy(null);
    }
  }, [open]);

  const candidates = platforms.filter((p) => p.enabled && effectiveReaderConfig(p).enabled);

  const setStatus = (id: string, status: RowStatus | null) => {
    setStatuses((prev) => {
      const next = { ...prev };
      if (status) next[id] = status;
      else delete next[id];
      return next;
    });
  };

  const handleOpenLogin = async (p: Platform) => {
    if (busy) return;
    setBusy(p.id);
    setStatus(p.id, { type: 'info', text: '正在打开独立读取窗口…' });
    try {
      const res = await openReaderLoginWindow(p);
      if (!res.ok) {
        setStatus(p.id, { type: 'error', text: res.error });
        toast.error(res.error);
        return;
      }
      setStatus(p.id, {
        type: 'info',
        text: '已打开独立读取窗口：请在该窗口里登录平台并打开通知页，然后回到这里点击「读取通知」。',
      });
      toast.info('已打开读取窗口，请在该窗口登录平台');
    } finally {
      setBusy(null);
    }
  };

  const handleRead = async (p: Platform) => {
    if (busy) return;
    setBusy(p.id);
    setStatus(p.id, { type: 'info', text: '正在读取通知，请稍候…' });
    try {
      const res = await readPlatformNotificationsViaLocal(p);
      if (!res.ok) {
        setStatus(p.id, { type: 'error', text: res.error });
        toast.error(res.error);
        return;
      }
      const result = ingestWebMessages(p.id, res.notifications);
      if (!result.ok) {
        setStatus(p.id, { type: 'error', text: result.error });
        toast.error(result.error);
        return;
      }
      const text =
        result.added > 0
          ? `已读取 ${res.notifications.length} 条通知，新增 ${result.added} 条${result.skipped ? `，跳过重复 ${result.skipped} 条` : ''}`
          : `已读取 ${res.notifications.length} 条通知，没有新通知${result.skipped ? `（跳过重复 ${result.skipped} 条）` : ''}`;
      setStatus(p.id, { type: 'ok', text });
      if (result.added > 0) toast.success(text);
      else toast.info(text);
    } finally {
      setBusy(null);
    }
  };

  const handleCloseReader = async () => {
    await closeReaderWindowViaLocal();
    toast.info('已关闭独立读取窗口');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="自动读取通知"
      size="md"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={() => void handleCloseReader()}>
            关闭读取窗口
          </Button>
          <Button
            icon="note"
            onClick={() => {
              onClose();
              openManualMessage(null);
            }}
          >
            手动录入消息
          </Button>
          <Button variant="primary" onClick={onClose}>
            完成
          </Button>
        </>
      }
    >
      <div className="hint-box">
        <span>
          自动读取通过本机的独立 Chrome / Edge 读取窗口访问各平台通知页：首次使用请先点「打开登录窗口」，在弹出窗口里登录平台一次（登录状态会记住，仅保存在本机）；之后点「读取通知」即可把读到的通知汇总到收件箱。
        </span>
      </div>
      {candidates.length === 0 ? (
        <EmptyState
          icon="globe"
          title="没有启用自动读取的平台"
          description="请先在「管理平台」中编辑平台，开启「自动读取通知」并填写通知页地址；也可以继续手动录入消息。"
          actions={
            <>
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  onManage();
                }}
              >
                去管理平台
              </Button>
              <Button
                icon="note"
                onClick={() => {
                  onClose();
                  openManualMessage(null);
                }}
              >
                手动录入消息
              </Button>
            </>
          }
        />
      ) : (
        <div className="autoread-list">
          {candidates.map((p) => {
            const cfg = effectiveReaderConfig(p);
            const status = statuses[p.id];
            const isBusy = busy === p.id;
            const custom = !!cfg.itemSelector;
            return (
              <div key={p.id} className="autoread-row" data-testid="autoread-row">
                <div className="grow">
                  <div className="row row-wrap">
                    <strong className="autoread-name">{p.name}</strong>
                    <Badge tone={custom ? 'violet' : 'neutral'}>{custom ? '自定义提取规则' : '通用识别'}</Badge>
                  </div>
                  <div className="autoread-url">{cfg.listUrl || p.url}</div>
                  {status && (
                    <div className={`autoread-status autoread-status-${status.type}`} data-testid="autoread-status" role="status">
                      {status.text}
                    </div>
                  )}
                </div>
                <div className="autoread-actions">
                  <Button size="sm" icon="external" disabled={busy !== null} onClick={() => void handleOpenLogin(p)}>
                    打开登录窗口
                  </Button>
                  <Button size="sm" variant="primary" icon="refresh" disabled={busy !== null} onClick={() => void handleRead(p)}>
                    {isBusy ? '读取中…' : '读取通知'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
