import type { Message } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Badge, Button, Drawer } from '@/components/ui';
import { formatDateTime } from '@/lib/date';
import { copyText } from '@/lib/clipboard';

const SOURCE_LABEL: Record<Message['sourceType'], string> = { web: '网页读取', manual: '手动录入', paste: '粘贴' };

export function MessageDetailDrawer({
  message,
  onClose,
  onEdit,
  onJumpPlatform,
}: {
  message: Message | null;
  onClose: () => void;
  onEdit: (m: Message) => void;
  onJumpPlatform: (m: Message) => void;
}) {
  const toggleMessagePin = useAppStore((s) => s.toggleMessagePin);
  const setMessageRead = useAppStore((s) => s.setMessageRead);
  const setMessageHandled = useAppStore((s) => s.setMessageHandled);
  const deleteMessage = useAppStore((s) => s.deleteMessage);
  if (!message) return null;

  const toggleHandled = () => {
    const next = !message.handled;
    setMessageHandled(message.id, next);
    if (next && !message.read) setMessageRead(message.id, true);
    toast.success(next ? '已标记为已处理' : '已标记为待处理');
  };

  const handleDelete = async () => {
    const ok = await confirmDialog({
      title: '删除这条消息？',
      message: `「${message.title || '（无标题）'}」将被永久删除，无法恢复。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteMessage(message.id);
    toast.success('消息已删除');
    onClose();
  };

  return (
    <Drawer open={!!message} onClose={onClose} title="消息详情">
      <div className="msg-detail-head">
        <div className="row row-wrap">
          <Badge tone="blue">{message.platformNameSnapshot || '未知平台'}</Badge>
          <Badge tone="neutral">{SOURCE_LABEL[message.sourceType]}</Badge>
          {message.read ? <Badge tone="neutral">已读</Badge> : <Badge tone="blue">未读</Badge>}
          {message.handled ? <Badge tone="green">已处理</Badge> : <Badge tone="amber">待处理</Badge>}
          {message.pinned && <Badge tone="violet">置顶</Badge>}
        </div>
        <h3 className="msg-detail-title">{message.title || '（无标题）'}</h3>
        <div className="muted">接收时间：{formatDateTime(message.receivedAt)}</div>
      </div>

      <div className="row row-wrap">
        <Button size="sm" icon="eye" onClick={() => setMessageRead(message.id, !message.read)}>
          {message.read ? '标为未读' : '标为已读'}
        </Button>
        <Button size="sm" icon="check" onClick={toggleHandled}>
          {message.handled ? '标为待处理' : '标为已处理'}
        </Button>
        <Button size="sm" icon="pin" onClick={() => toggleMessagePin(message.id)}>
          {message.pinned ? '取消置顶' : '置顶'}
        </Button>
        <Button size="sm" icon="external" onClick={() => onJumpPlatform(message)}>
          跳转原平台
        </Button>
        <Button variant="primary" size="sm" icon="edit" onClick={() => onEdit(message)}>
          编辑
        </Button>
        <Button variant="danger" size="sm" icon="trash" onClick={handleDelete}>
          删除
        </Button>
      </div>

      <div className="msg-detail-section">
        <div className="msg-detail-label">完整内容</div>
        <div className="msg-full-content" data-testid="msg-full-content">
          {message.content || '（无内容）'}
        </div>
      </div>

      {message.sourceUrl && (
        <div className="msg-detail-section">
          <div className="msg-detail-label">来源链接</div>
          <div className="row row-wrap">
            <a href={message.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-link">
              {message.sourceUrl}
            </a>
            <Button
              size="sm"
              icon="copy"
              onClick={async () => {
                const ok = await copyText(message.sourceUrl);
                if (ok) toast.success('链接已复制');
                else toast.error('复制失败');
              }}
            >
              复制链接
            </Button>
          </div>
        </div>
      )}

      <div className="msg-detail-section">
        <div className="msg-detail-label">备注</div>
        <div className="msg-detail-note">{message.note.trim() || '无备注'}</div>
      </div>
    </Drawer>
  );
}
