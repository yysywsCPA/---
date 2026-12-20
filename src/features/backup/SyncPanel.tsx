import { useRef, useState } from 'react';
import { toast } from '@/store/uiStore';
import { Field, GlassCard, Select, TextArea, TextInput, Toggle, Button } from '@/components/ui';
import { Icon } from '@/components/icons';
import { formatDateTime } from '@/lib/date';
import { copyText } from '@/lib/clipboard';
import { downloadText } from '@/lib/download';
import {
  DEFAULT_REMOTE_PATH,
  buildManualSyncCode,
  defaultSyncConfig,
  importManualSyncCode,
  readSyncConfig,
  saveSyncConfig,
  syncNow,
  validateSyncConfig,
  type SyncConfig,
  type SyncProvider,
  type SyncResult,
} from '@/domain/sync';

const PROVIDER_LABELS: Record<SyncProvider, string> = {
  webdav: '坚果云 / 通用 WebDAV',
  gist: 'GitHub Gist（Token）',
  http: '自定义 HTTP 接口（GET / PUT）',
  manual: '手动同步码（复制 / 粘贴）',
};

export function SyncPanel() {
  const [config, setConfig] = useState<SyncConfig>(() => readSyncConfig());
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const codeFileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ type: 'ok' | 'error'; text: string } | null>(() => {
    const cfg = readSyncConfig();
    if (cfg.lastSyncMessage && cfg.lastSyncAt) {
      return { type: 'ok', text: `${formatDateTime(cfg.lastSyncAt)} · ${cfg.lastSyncMessage}` };
    }
    return null;
  });

  const provider: SyncProvider = config.provider ?? 'webdav';

  const patch = <K extends keyof SyncConfig>(key: K, value: SyncConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const persist = (): boolean => {
    const next: SyncConfig = {
      ...config,
      provider,
      url: config.url.trim() || defaultSyncConfig().url,
      username: config.username.trim(),
      password: config.password,
      token: config.token.trim(),
      gistId: config.gistId.trim(),
      remotePath: config.remotePath.trim().replace(/^\/+/, '') || DEFAULT_REMOTE_PATH,
    };
    if (next.enabled && next.provider !== 'manual') {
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
    if (provider === 'manual') {
      const msg = '当前为手动同步码方式：请使用下方「生成本机同步码」/「导入同步码」';
      toast.error(msg);
      setResult({ type: 'error', text: msg });
      return;
    }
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

  const handleGenerateCode = () => {
    const res = buildManualSyncCode();
    if (!res.ok) {
      toast.error(res.error);
      setResult({ type: 'error', text: res.error });
      return;
    }
    setCode(res.code);
    toast.success('已生成当前设备的同步码');
  };

  const handleCopyCode = async () => {
    const text = code.trim() || (buildManualSyncCode().ok ? code : '');
    if (!text) {
      const msg = '请先生成或粘贴同步码';
      toast.error(msg);
      setResult({ type: 'error', text: msg });
      return;
    }
    const ok = await copyText(text);
    if (ok) toast.success('同步码已复制，可发送给另一台设备导入');
    else toast.error('复制失败，请手动选择文本复制');
  };

  const syncCodeFilename = (): string => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `daigan-sync-code-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
  };

  const handleExportCodeFile = () => {
    const res = buildManualSyncCode();
    if (!res.ok) {
      toast.error(res.error);
      setResult({ type: 'error', text: res.error });
      return;
    }
    setCode(res.code);
    const filename = syncCodeFilename();
    try {
      downloadText(filename, res.code, 'application/json');
      toast.success(`已导出同步码文件：${filename}，可直接发给另一台设备导入`);
      setResult({ type: 'ok', text: `已导出同步码文件：${filename}` });
    } catch {
      toast.error('导出同步码文件失败，请改用「复制同步码」');
      setResult({ type: 'error', text: '导出同步码文件失败' });
    }
  };

  const importCodeText = (text: string, fromFile = false) => {
    const raw = text.trim();
    if (!raw) {
      const msg = fromFile ? '同步码文件为空' : '请先粘贴另一台设备的同步码';
      toast.error(msg);
      setResult({ type: 'error', text: msg });
      return;
    }
    const res = importManualSyncCode(raw);
    if (!res.ok) {
      toast.error(res.error);
      setResult({ type: 'error', text: res.error });
      return;
    }
    if (fromFile) setCode(raw);
    toast.success(res.message);
    setResult({ type: 'ok', text: res.message });
  };

  const handleImportCodeFile = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      importCodeText(text, true);
    } catch {
      const msg = '读取同步码文件失败';
      toast.error(msg);
      setResult({ type: 'error', text: msg });
    }
  };

  const handleImportCode = () => {
    importCodeText(code);
  };

  return (
    <GlassCard className="sync-panel" data-testid="sync-panel">
      <div className="section-head">
        <div>
          <div className="row row-wrap">
            <h3 className="section-title">云端同步（坚果云 WebDAV / GitHub Gist / HTTP / 同步码）</h3>
            <span className="badge badge-blue">最新数据为准</span>
          </div>
          <p className="page-desc">
            选择任意一种同步方式，把本机数据同步到云端或另一台设备。同步时比较两端保存时间，较新的一方覆盖较旧的一方；全新设备首次同步会优先拉取云端数据。
          </p>
        </div>
        {provider !== 'manual' && (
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
        )}
      </div>

      <div className="sync-form-grid">
        <Field label="同步方式" htmlFor="sync-provider" hint="坚果云不可用时可切换 GitHub Gist、自定义 HTTP 接口或离线同步码">
          <Select
            id="sync-provider"
            data-testid="sync-provider"
            value={provider}
            onChange={(e) => patch('provider', e.target.value as SyncProvider)}
          >
            {(Object.keys(PROVIDER_LABELS) as SyncProvider[]).map((key) => (
              <option key={key} value={key}>
                {PROVIDER_LABELS[key]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {provider === 'webdav' && (
        <>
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
          <div className="sync-help hint-box">
            <div>
              <strong>坚果云设置步骤：</strong>登录坚果云网页版 → 右上角「账户信息 → 安全选项 → 第三方应用管理」→「添加应用」生成应用密码 → 在上方填入坚果云登录邮箱、应用密码，WebDAV 地址保持默认即可。云端文件路径保持默认 daigan-sync/game-boosting-sync.json，首次同步会自动逐级创建文件夹（MKCOL）并上传；若坚果云仍提示无法创建，请确认路径位于文件夹内且不是根目录文件。同步配置与密码只保存在当前设备本地，不会写入导出的备份文件。
            </div>
          </div>
        </>
      )}

      {provider === 'http' && (
        <>
          <div className="sync-form-grid">
            <Field label="HTTP 同步接口地址" htmlFor="sync-url" hint="接口需在同一地址支持 GET（拉取）与 PUT（上传）本应用的同步 JSON">
              <TextInput
                id="sync-url"
                data-testid="sync-url"
                value={config.url.startsWith('https://dav.jianguoyun.com') ? '' : config.url}
                placeholder="https://your-server.example.com/api/sync"
                onChange={(e) => patch('url', e.target.value)}
                autoComplete="off"
              />
            </Field>
            <Field label="接口 Token（可选）" htmlFor="sync-token" hint="填写后会以 Authorization: Bearer <token> 发送">
              <TextInput
                id="sync-token"
                data-testid="sync-token"
                type="password"
                value={config.token}
                placeholder="可选"
                onChange={(e) => patch('token', e.target.value)}
                autoComplete="off"
              />
            </Field>
          </div>
          <div className="sync-help hint-box">
            <div>
              <strong>自定义 HTTP 接口：</strong>适合自建服务器、局域网服务或支持 PUT/GET 的在线 JSON 存储。拉取时 GET 接口地址，返回 404 或空内容视为云端暂无数据；上传时 PUT 接口地址，请求体为同步 JSON（最大 30MB）。
            </div>
          </div>
        </>
      )}

      {provider === 'gist' && (
        <>
          <div className="sync-form-grid">
            <Field label="GitHub Token" htmlFor="sync-token" hint="GitHub Settings → Developer settings → Personal access tokens，需勾选 gist 权限">
              <TextInput
                id="sync-token"
                data-testid="sync-token"
                type="password"
                value={config.token}
                placeholder="ghp_..."
                onChange={(e) => patch('token', e.target.value)}
                autoComplete="off"
              />
            </Field>
            <Field label="Gist ID（选填）" htmlFor="sync-gist-id" hint="留空时首次同步会自动创建私有 Gist 并回填 ID；多台设备请填写同一个 Gist ID">
              <TextInput
                id="sync-gist-id"
                data-testid="sync-gist-id"
                value={config.gistId}
                placeholder="首次同步自动生成"
                onChange={(e) => patch('gistId', e.target.value)}
                autoComplete="off"
              />
            </Field>
          </div>
          <div className="sync-help hint-box">
            <div>
              <strong>GitHub Gist：</strong>数据保存在你自己 GitHub 账号下的私有 Gist（文件 game-boosting-sync.json），不经过坚果云。首次同步会自动创建 Gist 并把 ID 保存到本机配置；另一台设备填入同一个 Token 与 Gist ID 即可同步。Token 只保存在本机，不会写入导出的备份文件。
            </div>
          </div>
        </>
      )}

      {provider === 'manual' && (
        <div className="stack-sm" data-testid="sync-manual-box">
          <div className="sync-help hint-box">
            <div>
              <strong>手动同步码：</strong>不依赖网络与第三方服务。在一台设备点击「生成本机同步码」并复制，发送到另一台设备后粘贴到下方并点击「导入同步码」即可完成同步（同步码包含业务数据与设置，请勿公开分享）。
              也可以点击「下载同步码文件」生成 JSON 文件，直接分享给另一台设备后通过「导入同步码文件」一键导入。
            </div>
          </div>
          <label className="field-label" htmlFor="sync-code">
            同步码
          </label>
          <TextArea
            id="sync-code"
            data-testid="sync-code"
            rows={6}
            value={code}
            placeholder="点击「生成本机同步码」或粘贴另一台设备的同步码"
            onChange={(e) => setCode(e.target.value)}
          />
          <div className="sync-actions">
            <Button data-testid="sync-code-generate" onClick={handleGenerateCode}>
              生成本机同步码
            </Button>
            <Button data-testid="sync-code-copy" icon="copy" onClick={() => void handleCopyCode()}>
              复制同步码
            </Button>
            <Button data-testid="sync-code-import" variant="primary" onClick={handleImportCode}>
              导入同步码
            </Button>
            <Button data-testid="sync-code-export" icon="download" onClick={handleExportCodeFile}>
              下载同步码文件
            </Button>
            <Button data-testid="sync-code-import-file" icon="upload" onClick={() => codeFileRef.current?.click()}>
              导入同步码文件
            </Button>
            <input
              ref={codeFileRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              aria-label="选择同步码文件"
              data-testid="sync-code-file-input"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                e.target.value = '';
                void handleImportCodeFile(file);
              }}
            />
          </div>
        </div>
      )}

      {provider !== 'manual' && (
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
      )}
    </GlassCard>
  );
}
