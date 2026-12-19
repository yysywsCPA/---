import { useEffect, useState, type FormEvent } from 'react';
import type { Platform } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  Field,
  IconButton,
  Modal,
  SegmentedControl,
  TextArea,
  TextInput,
  Toggle,
} from '@/components/ui';
import { PLATFORM_PRESETS } from '@/data/seed';

const MODE_LABEL: Record<Platform['openMode'], string> = {
  embed: 'App 内打开网页版',
  external: '新标签跳转',
  manual: '仅手动录入',
};

export function PlatformFormModal({
  open,
  onClose,
  platform,
}: {
  open: boolean;
  onClose: () => void;
  platform: Platform | null;
}) {
  const addPlatform = useAppStore((s) => s.addPlatform);
  const updatePlatform = useAppStore((s) => s.updatePlatform);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [openMode, setOpenMode] = useState<Platform['openMode']>('embed');
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState('');
  const [presetKey, setPresetKey] = useState<Platform['presetKey']>('custom');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (platform) {
      setName(platform.name);
      setUrl(platform.url);
      setOpenMode(platform.openMode);
      setEnabled(platform.enabled);
      setNote(platform.note);
      setPresetKey(platform.presetKey ?? 'custom');
    } else {
      setName('');
      setUrl('');
      setOpenMode('embed');
      setEnabled(true);
      setNote('');
      setPresetKey('custom');
    }
    setError(null);
  }, [open, platform]);

  const applyPreset = (key: string) => {
    const preset = PLATFORM_PRESETS.find((p) => p.key === key);
    if (!preset) {
      setPresetKey('custom');
      return;
    }
    setName(preset.name);
    setUrl(preset.url);
    setOpenMode(preset.openMode);
    setNote(preset.note);
    setPresetKey(preset.key);
    setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const payload = { name, url, openMode, enabled, note, presetKey };
    const res = platform ? updatePlatform(platform.id, payload) : addPlatform(payload);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(platform ? '平台已更新' : '平台已添加');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={platform ? '编辑平台' : '添加平台'}
      size="md"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="platform-form">
            保存
          </Button>
        </>
      }
    >
      <form id="platform-form" className="stack" onSubmit={submit}>
        {!platform && (
          <div className="preset-row">
            <span className="filter-label">快速预设：</span>
            {PLATFORM_PRESETS.map((p) => (
              <button type="button" key={p.key} className="chip" onClick={() => applyPreset(p.key)}>
                {p.name}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => applyPreset('custom')}>
              自定义
            </button>
          </div>
        )}
        <div className="form-grid-2">
          <Field label="平台名称" required error={error} htmlFor="platform-name">
            <TextInput
              id="platform-name"
              data-autofocus
              value={name}
              maxLength={30}
              placeholder="例如：B站"
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field label="启用状态">
            <label className="row toggle-row toggle-box">
              <Toggle checked={enabled} onChange={setEnabled} label="启用平台" />
              <span>{enabled ? '已启用' : '已停用'}</span>
            </label>
          </Field>
        </div>
        <Field
          label="网页登录地址 / 主页地址"
          htmlFor="platform-url"
          hint={openMode === 'manual' ? '仅手动录入时网页地址可以留空' : '需以 http:// 或 https:// 开头'}
        >
          <TextInput
            id="platform-url"
            value={url}
            placeholder="https://..."
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label="打开方式" required>
          <SegmentedControl
            ariaLabel="打开方式"
            value={openMode}
            onChange={setOpenMode}
            options={[
              { value: 'embed', label: 'App 内打开网页版' },
              { value: 'external', label: '新标签跳转' },
              { value: 'manual', label: '仅手动录入' },
            ]}
          />
          <div className="field-hint">
            {openMode === 'embed' && '在消息聚合页的实底内嵌面板中打开网页版，自行登录查看。部分平台禁止嵌入时会提示改用浏览器打开。'}
            {openMode === 'external' && '点击平台入口时在新标签页打开对应网页。'}
            {openMode === 'manual' && '不提供网页入口，仅通过手动录入 / 粘贴记录消息。'}
          </div>
        </Field>
        <Field label="备注" htmlFor="platform-note">
          <TextArea id="platform-note" rows={2} value={note} placeholder="可选" onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function PlatformManagerDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const platforms = useAppStore((s) => s.platforms);
  const messages = useAppStore((s) => s.messages);
  const togglePlatform = useAppStore((s) => s.togglePlatform);
  const deletePlatform = useAppStore((s) => s.deletePlatform);
  const [localEdit, setLocalEdit] = useState<{ open: boolean; platform: Platform | null }>({ open: false, platform: null });

  const handleDelete = async (p: Platform) => {
    const count = messages.filter((m) => m.platformId === p.id).length;
    const ok = await confirmDialog({
      title: `删除平台「${p.name}」？`,
      message: `该平台下的 ${count} 条消息会保留在收件箱中，但不再关联平台（显示为「未知平台」）。删除后无法撤销。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deletePlatform(p.id);
    toast.success(`已删除平台「${p.name}」`);
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} title="平台管理" width={560}>
        <div className="row row-between">
          <span className="muted">共 {platforms.length} 个平台 · 网页版自行登录，消息需手动录入</span>
          <Button
            variant="primary"
            size="sm"
            icon="plus"
            onClick={() => setLocalEdit({ open: true, platform: null })}
          >
            添加平台
          </Button>
        </div>
        {platforms.length === 0 ? (
          <EmptyState
            icon="globe"
            title="还没有添加平台"
            description="可添加 B站、闲鱼、小黑盒等平台，配置网页地址和打开方式。"
            actions={
              <Button variant="primary" icon="plus" onClick={() => setLocalEdit({ open: true, platform: null })}>
                添加平台
              </Button>
            }
          />
        ) : (
          <div className="platform-manager-list">
            {platforms.map((p) => (
              <div key={p.id} className={`platform-manager-row ${p.enabled ? '' : 'is-disabled'}`}>
                <div className="grow">
                  <div className="row row-wrap">
                    <strong className="platform-manager-name">{p.name}</strong>
                    <Badge tone={p.openMode === 'embed' ? 'blue' : p.openMode === 'external' ? 'violet' : 'neutral'}>
                      {MODE_LABEL[p.openMode]}
                    </Badge>
                    {!p.enabled && <Badge tone="amber">已停用</Badge>}
                  </div>
                  <div className="platform-manager-url">{p.url || '（未填写网页地址）'}</div>
                  {p.note && <div className="platform-manager-note">{p.note}</div>}
                </div>
                <div className="row">
                  <Toggle checked={p.enabled} onChange={(v) => togglePlatform(p.id, v)} label={`启用平台 ${p.name}`} />
                  <IconButton icon="edit" label={`编辑平台 ${p.name}`} onClick={() => setLocalEdit({ open: true, platform: p })} />
                  <IconButton icon="trash" label={`删除平台 ${p.name}`} tone="danger" onClick={() => handleDelete(p)} />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="hint-box">
          提示：纯本地浏览器无法跨域自动读取第三方网页里的通知。请在网页面板或新标签中登录查看，再手动录入 / 粘贴到收件箱。
        </div>
      </Drawer>
      <PlatformFormModal
        open={localEdit.open}
        platform={localEdit.platform}
        onClose={() => setLocalEdit({ open: false, platform: null })}
      />
    </>
  );
}
