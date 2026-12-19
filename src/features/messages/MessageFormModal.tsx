import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Message, MessageSource } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { toast, useUiStore } from '@/store/uiStore';
import { Badge, Button, Field, Modal, SegmentedControl, Select, TextArea, TextInput, Toggle } from '@/components/ui';
import { fromLocalInput, nowIso, toLocalInput } from '@/lib/date';

const SOURCE_LABEL: Record<MessageSource, string> = { web: '网页读取', manual: '手动录入', paste: '粘贴' };

export function MessageFormModal({
  open,
  onClose,
  presetPlatformId,
  message,
}: {
  open: boolean;
  onClose: () => void;
  presetPlatformId?: string | null;
  message?: Message | null;
}) {
  const navigate = useNavigate();
  const platforms = useAppStore((s) => s.platforms);
  const addMessage = useAppStore((s) => s.addMessage);
  const updateMessage = useAppStore((s) => s.updateMessage);
  const isEdit = !!message;

  const [platformId, setPlatformId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [receivedInput, setReceivedInput] = useState('');
  const [sourceType, setSourceType] = useState<MessageSource>('manual');
  const [pinned, setPinned] = useState(false);
  const [note, setNote] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const firstEnabled = platforms.find((p) => p.enabled) ?? platforms[0];
    if (message) {
      setPlatformId(message.platformId ?? firstEnabled?.id ?? '');
      setTitle(message.title);
      setContent(message.content);
      setSourceUrl(message.sourceUrl);
      setReceivedInput(toLocalInput(message.receivedAt));
      setSourceType(message.sourceType);
      setPinned(message.pinned);
      setNote(message.note);
    } else {
      const preset = presetPlatformId ? platforms.find((p) => p.id === presetPlatformId) : undefined;
      const chosen = preset ?? firstEnabled;
      const enabledPlatforms = platforms.filter((p) => p.enabled);
      setPlatformId(chosen?.enabled ? chosen.id : (enabledPlatforms[0]?.id ?? ''));
      setTitle('');
      setContent('');
      setSourceUrl('');
      setReceivedInput(toLocalInput(nowIso()));
      setSourceType('manual');
      setPinned(false);
      setNote('');
    }
    setPasteText('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, message, presetPlatformId]);

  const platformOptions = platforms.filter((p) => p.enabled || p.id === platformId || p.id === message?.platformId);

  const applyPaste = () => {
    const text = pasteText.trim();
    if (!text) {
      setError('请先把要录入的文字粘贴到识别框');
      return;
    }
    setContent(text);
    setSourceType('paste');
    if (!title.trim()) {
      const firstLine = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
      setTitle(firstLine.trim().slice(0, 50));
    }
    setError(null);
    toast.success('已识别粘贴内容，请检查后保存');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!platformId) {
      setError('请选择所属平台；如果还没有平台，请先添加平台');
      return;
    }
    const receivedAt = fromLocalInput(receivedInput);
    if (!receivedAt) {
      setError('请选择有效的接收时间');
      return;
    }
    if (!title.trim() && !content.trim()) {
      setError('请填写标题或内容（至少一项）');
      return;
    }
    if (message) {
      const nextSource: MessageSource = message.sourceType === 'web' ? 'web' : sourceType === 'paste' ? 'paste' : 'manual';
      const res = updateMessage(message.id, {
        platformId,
        title,
        content,
        sourceUrl,
        receivedAt,
        sourceType: nextSource,
        pinned,
        note,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success('消息已更新');
      onClose();
    } else {
      const res = addMessage({
        platformId,
        title,
        content,
        sourceUrl,
        receivedAt,
        sourceType: sourceType === 'paste' ? 'paste' : 'manual',
        pinned,
        note,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success('消息已录入收件箱');
      onClose();
    }
  };

  const goAddPlatform = () => {
    onClose();
    navigate('/messages?manage=1');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? '编辑消息' : '手动录入消息'}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="message-form" disabled={platforms.length === 0}>
            {isEdit ? '保存修改' : '保存消息'}
          </Button>
        </>
      }
    >
      <form id="message-form" className="stack" onSubmit={submit}>
        {platforms.length === 0 && (
          <div className="hint-box warn">
            还没有任何平台，需要先添加平台才能录入消息。
            <Button size="sm" onClick={goAddPlatform}>
              去添加平台
            </Button>
          </div>
        )}
        <div className="form-grid-2">
          <Field label="所属平台" required htmlFor="msg-platform">
            <Select
              id="msg-platform"
              data-autofocus
              value={platformId}
              onChange={(e) => {
                setPlatformId(e.target.value);
                setError(null);
              }}
            >
              {!platformId && <option value="">请选择平台</option>}
              {platformOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.enabled ? '' : '（已停用）'}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="接收时间" required htmlFor="msg-time">
            <TextInput id="msg-time" type="datetime-local" value={receivedInput} onChange={(e) => setReceivedInput(e.target.value)} />
          </Field>
        </div>
        <Field label="标题 / 摘要" htmlFor="msg-title" hint="标题为空时，会自动取内容第一行">
          <TextInput id="msg-title" value={title} maxLength={120} placeholder="例如：客户催单 / 新订单通知" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="完整内容" htmlFor="msg-content">
          <TextArea id="msg-content" rows={5} value={content} placeholder="消息的完整内容" onChange={(e) => setContent(e.target.value)} />
        </Field>
        <div className="form-grid-2">
          <Field label="来源链接" htmlFor="msg-url" hint="可选，用于跳转原平台内容">
            <TextInput id="msg-url" value={sourceUrl} placeholder="https://..." onChange={(e) => setSourceUrl(e.target.value)} />
          </Field>
          <Field label="来源类型" htmlFor="msg-source">
            {message?.sourceType === 'web' ? (
              <div className="row">
                <Badge tone="violet">网页读取</Badge>
                <span className="muted">系统来源，编辑时保留</span>
              </div>
            ) : (
              <SegmentedControl
                ariaLabel="来源类型"
                value={sourceType === 'paste' ? 'paste' : 'manual'}
                onChange={(v) => setSourceType(v === 'paste' ? 'paste' : 'manual')}
                options={[
                  { value: 'manual', label: '手动录入' },
                  { value: 'paste', label: '粘贴' },
                ]}
              />
            )}
          </Field>
        </div>
        {!isEdit && (
          <div className="paste-box">
            <Field label="粘贴识别" htmlFor="msg-paste" hint="把从平台网页复制的通知文字粘贴到这里，再点「识别填入」">
              <TextArea
                id="msg-paste"
                rows={2}
                value={pasteText}
                placeholder="在此粘贴通知文字…"
                onChange={(e) => setPasteText(e.target.value)}
              />
            </Field>
            <Button size="sm" onClick={applyPaste}>
              识别填入
            </Button>
          </div>
        )}
        <Field label="备注" htmlFor="msg-note">
          <TextInput id="msg-note" value={note} placeholder="可选" onChange={(e) => setNote(e.target.value)} />
        </Field>
        <label className="row toggle-row">
          <Toggle checked={pinned} onChange={setPinned} label="置顶消息" />
          <span>置顶该消息</span>
        </label>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
        <div className="hint-box">
          第一版不会自动抓取第三方平台通知。请先打开平台网页版自行登录查看，再把需要记录的通知手动录入或粘贴到这里。
        </div>
        <div className="sr-only">来源类型：{SOURCE_LABEL[sourceType]}</div>
      </form>
    </Modal>
  );
}

export function GlobalManualMessageModal() {
  const manualMessage = useUiStore((s) => s.manualMessage);
  const closeManualMessage = useUiStore((s) => s.closeManualMessage);
  return <MessageFormModal open={manualMessage.open} presetPlatformId={manualMessage.platformId} onClose={closeManualMessage} />;
}
