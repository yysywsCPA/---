import type { AppData } from '@/data/types';
import { STORAGE_KEY, getStorage } from '@/data/storage';
import { validateAppData } from './backup';
import { useAppStore } from '@/store/appStore';
import { nowIso } from '@/lib/date';

export const SYNC_CONFIG_KEY = 'gongzuo-shenghuo-sync:v1';
export const SYNC_FORMAT = 'game-boosting-personal-backend-sync';
export const SYNC_SCHEMA_VERSION = 1;
export const DEFAULT_WEBDAV_URL = 'https://dav.jianguoyun.com/dav/';
export const DEFAULT_REMOTE_PATH = 'daigan-sync/game-boosting-sync.json';

export interface SyncConfig {
  enabled: boolean;
  autoSync: boolean;
  url: string;
  username: string;
  password: string;
  remotePath: string;
  lastSyncAt?: string;
  lastSyncAction?: SyncAction;
  lastSyncMessage?: string;
}

export interface SyncFile {
  format: typeof SYNC_FORMAT;
  schemaVersion: typeof SYNC_SCHEMA_VERSION;
  savedAt: string;
  deviceName: string;
  data: AppData;
}

export type SyncAction = 'upload' | 'download' | 'same';

export type SyncResult =
  | { ok: true; action: SyncAction; savedAt: string; message: string }
  | { ok: false; error: string };

export function defaultSyncConfig(): SyncConfig {
  return {
    enabled: false,
    autoSync: true,
    url: DEFAULT_WEBDAV_URL,
    username: '',
    password: '',
    remotePath: DEFAULT_REMOTE_PATH,
  };
}

function sanitizeConfig(raw: unknown): SyncConfig {
  const base = defaultSyncConfig();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  return {
    enabled: obj.enabled === true,
    autoSync: obj.autoSync !== false,
    url: typeof obj.url === 'string' ? obj.url : base.url,
    username: typeof obj.username === 'string' ? obj.username : '',
    password: typeof obj.password === 'string' ? obj.password : '',
    remotePath: typeof obj.remotePath === 'string' && obj.remotePath.trim() ? obj.remotePath.trim() : base.remotePath,
    lastSyncAt: typeof obj.lastSyncAt === 'string' ? obj.lastSyncAt : undefined,
    lastSyncAction:
      obj.lastSyncAction === 'upload' || obj.lastSyncAction === 'download' || obj.lastSyncAction === 'same'
        ? obj.lastSyncAction
        : undefined,
    lastSyncMessage: typeof obj.lastSyncMessage === 'string' ? obj.lastSyncMessage : undefined,
  };
}

export function readSyncConfig(): SyncConfig {
  try {
    const raw = getStorage()?.getItem(SYNC_CONFIG_KEY);
    if (!raw) return defaultSyncConfig();
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return defaultSyncConfig();
  }
}

export function saveSyncConfig(config: SyncConfig): void {
  const clean = sanitizeConfig(config);
  clean.url = clean.url.trim();
  clean.username = clean.username.trim();
  let remotePath = clean.remotePath.trim().replace(/^\/+/, '');
  if (!remotePath || remotePath.endsWith('/')) remotePath += 'game-boosting-sync.json';
  if (!remotePath.toLowerCase().endsWith('.json')) remotePath += '.json';
  clean.remotePath = remotePath;
  try {
    getStorage()?.setItem(SYNC_CONFIG_KEY, JSON.stringify(clean));
  } catch {
    // 浏览器存储不可用时仅保留在本次会话内存中；同步调用方会重新读取并提示
  }
}

export function validateSyncConfig(config: SyncConfig): string | null {
  if (!config.enabled) return '请先勾选「启用云端同步」并保存配置';
  const url = config.url.trim();
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
  } catch {
    return 'WebDAV 地址无效，需以 http:// 或 https:// 开头';
  }
  if (!config.username.trim()) return '请填写 WebDAV 账号（坚果云登录邮箱）';
  if (!config.password) return '请填写应用密码（坚果云「安全 → 第三方应用管理」中生成的密码）';
  if (!config.remotePath.trim() || config.remotePath.split('/').some((seg) => seg === '..' || seg === '.')) {
    return '云端文件路径无效';
  }
  return null;
}

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    AndroidBridge?: { davRequest?: unknown };
  };
  const cap = w.Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
  return !!w.AndroidBridge && typeof w.AndroidBridge.davRequest === 'function';
}

export function currentDeviceName(): string {
  return isNativePlatform() ? '手机端' : '电脑端';
}

function remoteBaseUrl(config: SyncConfig): string {
  return config.url.trim().endsWith('/') ? config.url.trim() : `${config.url.trim()}/`;
}

function remoteFileUrl(config: SyncConfig): string {
  const base = remoteBaseUrl(config);
  let path = config.remotePath.trim().replace(/^\/+/, '');
  if (!path.endsWith('.json')) path += '.json';
  const encoded = path
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${base}${encoded}`;
}

/** 云端文件夹 URL（必须以 / 结尾，坚果云 MKCOL 不带结尾斜杠会返回 409） */
function remoteDirUrl(config: SyncConfig, relDir: string): string {
  const encoded = relDir
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${remoteBaseUrl(config)}${encoded}/`;
}

function basicAuth(username: string, password: string): string {
  return `Basic ${btoa(unescape(encodeURIComponent(`${username}:${password}`)))}`;
}

function friendlyHttpError(status: number, action: string): string {
  if (status === 401 || status === 403) {
    return `坚果云账号或应用密码错误 / 无权限（HTTP ${status}）。请确认使用坚果云「第三方应用管理」生成的应用密码，而不是登录密码。`;
  }
  if (status === 404) return '云端文件不存在或云端目录不存在（HTTP 404）';
  if (status === 409) return '云端文件夹无法创建或不存在（HTTP 409）。请确认 WebDAV 地址是坚果云根地址 https://dav.jianguoyun.com/dav/，云端文件路径位于已有文件夹内（默认路径会自动创建文件夹）。';
  if (status === 405) return `WebDAV 服务不允许该操作（HTTP 405）`;
  if (status === 507 || status === 413) return `云端空间不足或文件过大（HTTP ${status}）`;
  return `${action}失败（HTTP ${status}）`;
}

type RawDavResult = { ok: true; status: number; text: string } | { ok: false; error: string };

async function localProxy(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`本地服务返回 HTTP ${res.status}`);
  return res.json();
}

async function nativeDavRequest(
  method: 'GET' | 'PUT' | 'MKCOL' | 'PROPFIND',
  config: SyncConfig,
  data?: unknown,
  urlOverride?: string,
): Promise<RawDavResult> {
  try {
    const headers: Record<string, string> = { Authorization: basicAuth(config.username.trim(), config.password) };
    if (method === 'PUT') headers['Content-Type'] = 'application/json; charset=utf-8';
    const targetUrl = urlOverride ?? remoteFileUrl(config);
    const bridge = (window as unknown as { AndroidBridge?: { davRequest?: (m: string, url: string, headersJson: string, body: string) => string } })
      .AndroidBridge;
    if (bridge && typeof bridge.davRequest === 'function') {
      const raw = bridge.davRequest(
        method,
        targetUrl,
        JSON.stringify(headers),
        method === 'PUT' ? JSON.stringify(data) : '',
      );
      const parsed = JSON.parse(raw) as { status?: number; body?: string; error?: string };
      if (parsed.error && !parsed.status) {
        return { ok: false, error: `连接云端同步服务失败：${parsed.error}。请检查手机网络与 WebDAV 地址。` };
      }
      return { ok: true, status: Number(parsed.status) || 0, text: String(parsed.body ?? '') };
    }
    const { CapacitorHttp } = await import('@capacitor/core');
    const response = await CapacitorHttp.request({
      url: targetUrl,
      method,
      headers,
      data: method === 'PUT' ? data : undefined,
      responseType: 'text',
      connectTimeout: 20000,
      readTimeout: 20000,
    });
    let text: string;
    if (typeof response.data === 'string') text = response.data;
    else if (response.data === null || response.data === undefined) text = '';
    else text = JSON.stringify(response.data);
    return { ok: true, status: response.status, text };
  } catch (e) {
    return { ok: false, error: `连接云端同步服务失败：${(e as Error).message || '未知错误'}。请检查网络与 WebDAV 地址。` };
  }
}

/** 原生端逐级创建云端文件夹（MKCOL，路径以 / 结尾） */
async function ensureNativeDirs(config: SyncConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  const segments = config.remotePath.trim().replace(/^\/+/, '').split('/').filter(Boolean);
  if (segments.length <= 1) return { ok: true };
  let accum = '';
  for (let i = 0; i < segments.length - 1; i += 1) {
    accum = accum ? `${accum}/${segments[i]}` : segments[i];
    const res = await nativeDavRequest('MKCOL', config, undefined, remoteDirUrl(config, accum));
    if (!res.ok) return res;
    if (res.status === 401 || res.status === 403) return { ok: false, error: friendlyHttpError(res.status, '创建云端同步文件夹') };
    // 201 已创建 / 405 已存在 / 2xx / 3xx 正常；409（坚果云父级或已存在提示）继续后续步骤
  }
  return { ok: true };
}

export async function pullRemote(config: SyncConfig): Promise<
  { ok: true; exists: false } | { ok: true; exists: true; file: unknown } | { ok: false; error: string }
> {
  if (isNativePlatform()) {
    const res = await nativeDavRequest('GET', config);
    if (!res.ok) return res;
    // 坚果云在父文件夹不存在时返回 409，视为云端尚无同步文件
    if (res.status === 404 || res.status === 409) return { ok: true, exists: false };
    if (res.status < 200 || res.status >= 300) return { ok: false, error: friendlyHttpError(res.status, '读取云端同步文件') };
    if (!res.text.trim()) return { ok: true, exists: false };
    try {
      return { ok: true, exists: true, file: JSON.parse(res.text) };
    } catch {
      return { ok: false, error: '云端同步文件损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
    }
  }
  try {
    const result = (await localProxy('/api/sync/pull', {
      baseUrl: config.url,
      username: config.username,
      password: config.password,
      remotePath: config.remotePath,
    })) as
      | { ok: true; exists: false }
      | { ok: true; exists: true; file: unknown }
      | { ok: false; error: string };
    return result;
  } catch (e) {
    return {
      ok: false,
      error: `无法连接本地同步服务：${(e as Error).message}。电脑端请通过 npm start 或「启动应用.bat」启动应用后重试。`,
    };
  }
}

export async function pushRemote(config: SyncConfig, file: SyncFile): Promise<{ ok: true } | { ok: false; error: string }> {
  if (isNativePlatform()) {
    const dirs = await ensureNativeDirs(config);
    if (!dirs.ok) return dirs;
    let res = await nativeDavRequest('PUT', config, file);
    if (!res.ok) return res;
    if (res.status === 404 || res.status === 409) {
      // 文件夹可能尚未生效：重新创建后再上传一次
      await ensureNativeDirs(config);
      res = await nativeDavRequest('PUT', config, file);
      if (!res.ok) return res;
    }
    if (res.status < 200 || res.status >= 300) return { ok: false, error: friendlyHttpError(res.status, '上传云端同步文件') };
    return { ok: true };
  }
  try {
    const result = (await localProxy('/api/sync/push', {
      baseUrl: config.url,
      username: config.username,
      password: config.password,
      remotePath: config.remotePath,
      file,
    })) as { ok: true } | { ok: false; error: string };
    return result;
  } catch (e) {
    return {
      ok: false,
      error: `无法连接本地同步服务：${(e as Error).message}。电脑端请通过 npm start 或「启动应用.bat」启动应用后重试。`,
    };
  }
}

export function decideSyncAction(input: {
  hasRemote: boolean;
  localSavedAt: string;
  localPristine: boolean;
  remoteSavedAt?: string;
}): SyncAction {
  if (!input.hasRemote) return 'upload';
  // 全新安装 / 未修改过的种子数据：首次同步直接拉取云端，避免新设备的“当前时间”覆盖云端真实数据
  if (input.localPristine) return 'download';
  const localTime = Date.parse(input.localSavedAt);
  const remoteTime = Date.parse(input.remoteSavedAt ?? '');
  if (Number.isNaN(localTime)) return 'download';
  if (Number.isNaN(remoteTime)) return 'download';
  if (remoteTime > localTime) return 'download';
  if (localTime > remoteTime) return 'upload';
  return 'same';
}

export function parseSyncFile(raw: unknown): { ok: true; file: SyncFile } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: '云端同步文件格式不正确' };
  const obj = raw as Record<string, unknown>;
  if (obj.format !== SYNC_FORMAT) return { ok: false, error: '云端文件不是本应用生成的同步数据' };
  if (obj.schemaVersion !== SYNC_SCHEMA_VERSION) return { ok: false, error: '云端同步文件版本不兼容，已停止同步' };
  if (typeof obj.savedAt !== 'string' || Number.isNaN(Date.parse(obj.savedAt))) {
    return { ok: false, error: '云端同步文件缺少有效的保存时间' };
  }
  const validated = validateAppData(obj.data);
  if (!validated.ok) return { ok: false, error: `云端数据校验失败：${validated.error}` };
  return {
    ok: true,
    file: {
      format: SYNC_FORMAT,
      schemaVersion: SYNC_SCHEMA_VERSION,
      savedAt: obj.savedAt,
      deviceName: typeof obj.deviceName === 'string' ? obj.deviceName : '未知设备',
      data: validated.data,
    },
  };
}

export function readLocalSnapshot(): { ok: true; data: AppData; savedAt: string } | { ok: false; error: string } {
  try {
    const raw = getStorage()?.getItem(STORAGE_KEY);
    if (!raw) return { ok: false, error: '本机还没有本地数据' };
    const envelope = JSON.parse(raw) as { savedAt?: unknown; data?: unknown };
    if (typeof envelope.savedAt !== 'string' || Number.isNaN(Date.parse(envelope.savedAt))) {
      return { ok: false, error: '本机数据缺少有效的保存时间' };
    }
    const validated = validateAppData(envelope.data);
    if (!validated.ok) return { ok: false, error: `本机数据校验失败：${validated.error}` };
    return { ok: true, data: validated.data, savedAt: envelope.savedAt };
  } catch (e) {
    return { ok: false, error: `读取本机数据失败：${(e as Error).message}` };
  }
}

export function buildSyncFile(data: AppData, savedAt: string, deviceName = currentDeviceName()): SyncFile {
  return {
    format: SYNC_FORMAT,
    schemaVersion: SYNC_SCHEMA_VERSION,
    savedAt,
    deviceName,
    data,
  };
}

let syncInFlight: Promise<SyncResult> | null = null;

/** 同步一次：比较本机与云端的保存时间，较新的一方覆盖较旧的一方。 */
export function syncNow(): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = doSyncNow().finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}

async function doSyncNow(): Promise<SyncResult> {
  const config = readSyncConfig();
  const configError = validateSyncConfig(config);
  if (configError) return { ok: false, error: configError };
  const local = readLocalSnapshot();
  if (!local.ok) return local;
  const remote = await pullRemote(config);
  if (!remote.ok) return remote;

  let remoteFile: SyncFile | null = null;
  if (remote.exists) {
    const parsed = parseSyncFile(remote.file);
    if (!parsed.ok) return parsed;
    remoteFile = parsed.file;
  }

  const action = decideSyncAction({
    hasRemote: !!remoteFile,
    localSavedAt: local.savedAt,
    localPristine: local.data.meta.pristine === true,
    remoteSavedAt: remoteFile?.savedAt,
  });

  let result: SyncResult;
  if (action === 'download' && remoteFile) {
    const applied = useAppStore.getState().applySyncedData(remoteFile.data, remoteFile.savedAt);
    if (!applied.ok) return { ok: false, error: applied.error };
    result = {
      ok: true,
      action: 'download',
      savedAt: remoteFile.savedAt,
      message: `已下载：云端数据较新（来自${remoteFile.deviceName}），已覆盖本机数据`,
    };
  } else if (action === 'upload') {
    const file = buildSyncFile(local.data, local.savedAt);
    const pushed = await pushRemote(config, file);
    if (!pushed.ok) return pushed;
    result = { ok: true, action: 'upload', savedAt: local.savedAt, message: '已上传：本机数据较新，已同步到云端' };
  } else {
    result = { ok: true, action: 'same', savedAt: local.savedAt, message: '本机与云端数据一致，无需同步' };
  }

  const latest = readSyncConfig();
  saveSyncConfig({
    ...latest,
    lastSyncAt: nowIso(),
    lastSyncAction: action,
    lastSyncMessage: result.message,
  });
  return result;
}

export function isSyncConfiguredForAuto(config: SyncConfig = readSyncConfig()): boolean {
  return !validateSyncConfig({ ...config, enabled: true });
}
