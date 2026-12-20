import { useState } from 'react';
import { toast } from '@/store/uiStore';
import { Field, GlassCard, TextInput, Toggle, Button } from '@/components/ui';
import { Icon } from '@/components/icons';
import { formatDateTime } from '@/lib/date';
import {
  DEFAULT_REMOTE_PATH,
  defaultSyncConfig,
  readSyncConfig,
  saveSyncConfig,
  syncNow,
  validateSyncConfig,
  type SyncConfig,
  type SyncResult,
} from '@/domain/sync';

export function SyncPanel() {
  const [config, setConfig] = useState<SyncConfig>(() => readSyncConfig());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ type: 'ok' | 'error'; text: string } | null>(() => {
    const cfg = readSyncConfig();
    if (cfg.lastSyncMessage && cfg.lastSyncAt) {
      return { type: 'ok', text: `${formatDateTime(cfg.lastSyncAt)} · ${cfg.lastSyncMessage}` };
    }
    return null;
  });

  const patch = <K extends keyof SyncConfig>(key: K, value: SyncConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const persist = (): boolean => {
    const next: SyncConfig = {
      ...config,
      url: config.url.trim() || defaultSyncConfig().url,
      username: config.username.trim(),
      remotePath: config.remotePath.trim().replace(/^\/+/, '') || DEFAULT_REMOTE_PATH,
    };
    if (next.enabled) {
      const err = validateSyncConfig(next);
      if (err) {
        toast.error(err);
        setResult({ type: 'error', text: err });
        return false;
      }
    }
    saveSyncConfig(next);
    setConfig(readSyncConfig());
    return true;
  };

  const handleSave = () => {
    if (!persist()) return;
    toast.success('同步配置已保存');
  };

  const handleSync = async () => {
    if (busy) return;
    if (!persist()) return;
    setBusy(true);
    try {
      const res: SyncResult = await syncNow();
      if (res.ok) {
        toast.success(res.message);
        setResult({ type: 'ok', text: `${formatDateTime(readSyncConfig().lastSyncAt)} · ${res.message}` });
      } else {
        toast.error(res.error);
        setResult({ type: 'error', text: res.error });
      }
      setConfig(readSyncConfig());
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard className="sync-panel" data-testid="sync-panel">
      <div className="section-head">
        <div>
          <div className="row row-wrap">
            <h3 className="section-title">云端同步（坚果云 WebDAV）</h3>
            <span className="badge badge-blue">最新数据为准</span>
          </div>
          <p className="page-desc">
            把本机数据同步到坚果云（或任意兼容 WebDAV 的网盘）中的同一份同步文件，实现电脑端与手机端数据互通。同步时比较两端保存时间，较新的一方覆盖较旧的一方；全新设备首次同步会优先拉取云端数据。
          </p>
        </div>
        <div className="sync-toggles">
          <label className="row toggle-row">
            <Toggle checked={config.enabled} onChange={(v) => patch('enabled', v)} label="启用云端同步" />
            <span>启用云端同步</span>
          </label>
          <label className="row toggle-row">
            <Toggle checked={config.autoSync} onChange={(v) => patch('autoSync', v)} label="自动同步" />
            <span>打开应用时 / 每分钟自动同步</span>
          </label>
        </div>
      </div>

      <div className="sync-form-grid">
        <Field label="WebDAV 地址" htmlFor="sync-url" hint="坚果云默认：https://dav.jianguoyun.com/dav/">
          <TextInput
            id="sync-url"
            data-testid="sync-url"
            value={config.url}
            placeholder="https://dav.jianguoyun.com/dav/"
            onChange={(e) => patch('url', e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="云端文件路径" htmlFor="sync-path" hint="例如 daigan-sync/game-boosting-sync.json：文件夹不存在时会自动逐级创建；坚果云不能把文件直接放在根目录">
          <TextInput
            id="sync-path"
            data-testid="sync-path"
            value={config.remotePath}
            placeholder={DEFAULT_REMOTE_PATH}
            onChange={(e) => patch('remotePath', e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="WebDAV 账号" htmlFor="sync-username" hint="坚果云登录邮箱">
          <TextInput
            id="sync-username"
            data-testid="sync-username"
            value={config.username}
            placeholder="name@example.com"
            onChange={(e) => patch('username', e.target.value)}
            autoComplete="username"
          />
        </Field>
        <Field label="应用密码" htmlFor="sync-password" hint="坚果云「安全 → 第三方应用管理」生成的应用密码（不是登录密码）">
          <TextInput
            id="sync-password"
            data-testid="sync-password"
            type="password"
            value={config.password}
            placeholder="应用密码"
            onChange={(e) => patch('password', e.target.value)}
            autoComplete="off"
          />
        </Field>
      </div>

      <div className="sync-actions">
        <Button data-testid="sync-save" onClick={handleSave}>
          保存配置
        </Button>
        <Button data-testid="sync-now" variant="primary" icon="refresh" disabled={busy} onClick={() => void handleSync()}>
          {busy ? '正在同步…' : '立即同步'}
        </Button>
        {result && (
          <div
            className={`sync-status ${result.type === 'error' ? 'sync-status-error' : 'sync-status-ok'}`}
            data-testid="sync-status"
            role="status"
          >
            <Icon name={result.type === 'error' ? 'alert' : 'check'} size={15} />
            <span>{result.text}</span>
          </div>
        )}
      </div>

      <div className="sync-help hint-box">
        <div>
          <strong>坚果云设置步骤：</strong>登录坚果云网页版 → 右上角「账户信息 → 安全选项 → 第三方应用管理」→「添加应用」生成应用密码 → 在上方填入坚果云登录邮箱、应用密码，WebDAV 地址保持默认即可。云端文件路径保持默认 daigan-sync/game-boosting-sync.json，首次同步会自动逐级创建文件夹（MKCOL）并上传；若坚果云仍提示无法创建，请确认路径位于文件夹内且不是根目录文件。同步配置与密码只保存在当前设备本地，不会写入导出的备份文件。
        </div>
      </div>
    </GlassCard>
  );
}
