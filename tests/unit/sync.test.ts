import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData, Message } from '@/data/types';
import { buildSeed } from '@/data/seed';
import { STORAGE_KEY } from '@/data/storage';
import {
  SYNC_CONFIG_KEY,
  SYNC_FORMAT,
  buildSyncFile,
  buildManualSyncCode,
  decideSyncAction,
  defaultSyncConfig,
  importManualSyncCode,
  parseSyncFile,
  readLocalSnapshot,
  readSyncConfig,
  saveSyncConfig,
  syncNow,
  validateSyncConfig,
  type SyncConfig,
  type SyncFile,
} from '@/domain/sync';
import { useAppStore } from '@/store/appStore';

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'sync-msg-1',
    platformId: null,
    platformNameSnapshot: 'B站',
    title: '云端消息',
    content: '来自另一台设备的消息',
    sourceUrl: '',
    receivedAt: '2026-12-19T06:00:00.000Z',
    read: false,
    handled: false,
    pinned: false,
    sourceType: 'manual',
    note: '',
    createdAt: '2026-12-19T06:00:00.000Z',
    updatedAt: '2026-12-19T06:00:00.000Z',
    ...overrides,
  };
}

function resetStore() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function enabledConfig(): SyncConfig {
  return {
    ...defaultSyncConfig(),
    enabled: true,
    autoSync: false,
    url: 'https://dav.example.com/dav/',
    username: 'user@example.com',
    password: 'app-password',
    remotePath: 'game-sync.json',
  };
}

function localSavedAt(): string {
  const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  return raw.savedAt;
}

function mockDav(initial: SyncFile | null) {
  const state: { remote: SyncFile | null; calls: Array<{ url: string; method: string }> } = {
    remote: initial,
    calls: [],
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    state.calls.push({ url: String(url), method });
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (String(url) === '/api/sync/pull') {
      return new Response(JSON.stringify(state.remote ? { ok: true, exists: true, file: state.remote } : { ok: true, exists: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (String(url) === '/api/sync/push') {
      state.remote = body.file as SyncFile;
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { state, fetchMock };
}

describe('sync config', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores sync config separately from business data and defaults sensibly', () => {
    resetStore();
    const def = readSyncConfig();
    expect(def).toMatchObject({ enabled: false, autoSync: true, url: 'https://dav.jianguoyun.com/dav/', remotePath: 'daigan-sync/game-boosting-sync.json' });
    // 只填文件夹（以 / 结尾）或缺少 .json 时自动补全为文件夹内的同步文件
    saveSyncConfig({ ...enabledConfig(), remotePath: '团队同步/' });
    expect(readSyncConfig().remotePath).toBe('团队同步/game-boosting-sync.json');
    saveSyncConfig({ ...enabledConfig(), remotePath: '我的同步' });
    expect(readSyncConfig().remotePath).toBe('我的同步.json');
    saveSyncConfig({ ...enabledConfig(), password: 'secret', lastSyncAt: '2026-12-19T06:00:00.000Z', lastSyncAction: 'upload', lastSyncMessage: 'ok' });
    expect(readSyncConfig()).toMatchObject({
      enabled: true,
      username: 'user@example.com',
      password: 'secret',
      lastSyncAction: 'upload',
      lastSyncMessage: 'ok',
    });
    // business backup/storage does not contain the sync credentials
    const business = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    expect(business.data).not.toHaveProperty('sync');
    expect(JSON.stringify(business)).not.toContain('secret');
    expect(localStorage.getItem(SYNC_CONFIG_KEY)).toContain('secret');
  });

  it('validates required sync settings', () => {
    const base = enabledConfig();
    expect(validateSyncConfig(base)).toBeNull();
    expect(validateSyncConfig({ ...base, enabled: false })).toContain('启用');
    expect(validateSyncConfig({ ...base, url: 'ftp://x' })).toContain('WebDAV 地址');
    expect(validateSyncConfig({ ...base, username: ' ' })).toContain('账号');
    expect(validateSyncConfig({ ...base, password: '' })).toContain('应用密码');
    expect(validateSyncConfig({ ...base, remotePath: '../evil.json' })).toContain('路径');
  });
});

describe('sync decisions and file validation', () => {
  it('latest timestamp wins; fresh pristine installs prefer cloud data', () => {
    const base = { hasRemote: true, localSavedAt: '2026-12-19T10:00:00.000Z', localPristine: false, remoteSavedAt: '2026-12-19T09:00:00.000Z' };
    expect(decideSyncAction({ ...base, hasRemote: false })).toBe('upload');
    expect(decideSyncAction(base)).toBe('upload');
    expect(decideSyncAction({ ...base, remoteSavedAt: '2026-12-19T11:00:00.000Z' })).toBe('download');
    expect(decideSyncAction({ ...base, remoteSavedAt: '2026-12-19T10:00:00.000Z' })).toBe('same');
    // fresh install has a newer local timestamp but must not overwrite existing cloud data
    expect(decideSyncAction({ ...base, localPristine: true, remoteSavedAt: '2020-01-01T00:00:00.000Z' })).toBe('download');
    expect(decideSyncAction({ ...base, localSavedAt: 'bad', remoteSavedAt: '2020-01-01T00:00:00.000Z' })).toBe('download');
    expect(decideSyncAction({ ...base, remoteSavedAt: 'bad' })).toBe('download');
  });

  it('validates sync files and rejects wrong format / version / invalid data', () => {
    const data = buildSeed();
    const file = buildSyncFile(data, '2026-12-19T10:00:00.000Z', '手机端');
    expect(file.format).toBe(SYNC_FORMAT);
    expect(file.deviceName).toBe('手机端');
    const parsed = parseSyncFile(file);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.file.data.games[0].name).toBe('终末地');
    expect(parseSyncFile(null).ok).toBe(false);
    expect(parseSyncFile({ ...file, format: 'other' }).ok).toBe(false);
    expect(parseSyncFile({ ...file, schemaVersion: 2 }).ok).toBe(false);
    expect(parseSyncFile({ ...file, savedAt: 'not-a-date' }).ok).toBe(false);
    expect(parseSyncFile({ ...file, data: { ...data, games: [] } }).ok).toBe(false);
  });
});

describe('syncNow (latest wins)', () => {
  beforeEach(() => {
    resetStore();
    saveSyncConfig(enabledConfig());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uploads local data when there is no remote file', async () => {
    const { state, fetchMock } = mockDav(null);
    const res = await syncNow();
    expect(res).toMatchObject({ ok: true, action: 'upload' });
    expect(state.calls.map((c) => c.url)).toEqual(['/api/sync/pull', '/api/sync/push']);
    expect(state.remote).toMatchObject({ format: SYNC_FORMAT, schemaVersion: 1, deviceName: '电脑端' });
    expect(state.remote?.savedAt).toBe(localSavedAt());
    expect(state.remote?.data.games[0].name).toBe('终末地');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readSyncConfig()).toMatchObject({ lastSyncAction: 'upload' });
  });

  it('downloads remote data when remote is newer and applies it locally', async () => {
    const localMsg = makeMessage({ id: 'local-old', title: '本机旧消息', content: '旧内容' });
    expect(useAppStore.getState().addMessage({ platformId: useAppStore.getState().platforms[0].id, title: localMsg.title, content: localMsg.content }).ok).toBe(true);
    const remoteData: AppData = buildSeed();
    remoteData.messages.push(makeMessage({ id: 'remote-new', title: '云端新消息', content: '来自手机端的最新内容' }));
    const remoteFile = buildSyncFile(remoteData, new Date(Date.now() + 60_000).toISOString(), '手机端');
    mockDav(remoteFile);
    const res = await syncNow();
    expect(res).toMatchObject({ ok: true, action: 'download' });
    if (res.ok) expect(res.message).toContain('手机端');
    expect(useAppStore.getState().messages.map((m) => m.title)).toEqual(['云端新消息']);
    expect(localStorage.getItem(STORAGE_KEY)).toContain('云端新消息');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}').savedAt).toBe(remoteFile.savedAt);
    expect(useAppStore.getState().messages[0].sourceType).toBe('manual');
  });

  it('downloads even when local timestamp is newer if the local data is still pristine seed', async () => {
    // pristine seed from reset; give remote an older timestamp
    const remoteData: AppData = buildSeed();
    remoteData.messages.push(makeMessage({ id: 'remote-old', title: '旧云端数据', content: '比本机种子更旧但更真实' }));
    const remoteFile = buildSyncFile(remoteData, '2020-01-01T00:00:00.000Z', '手机端');
    const { state } = mockDav(remoteFile);
    const res = await syncNow();
    expect(res).toMatchObject({ ok: true, action: 'download' });
    expect(useAppStore.getState().messages[0].title).toBe('旧云端数据');
    expect(state.remote?.savedAt).toBe('2020-01-01T00:00:00.000Z');
  });

  it('uploads local data when local is newer and keeps local data intact', async () => {
    expect(useAppStore.getState().addMessage({ platformId: useAppStore.getState().platforms[0].id, title: '本机新消息', content: '最新内容' }).ok).toBe(true);
    const remoteData: AppData = buildSeed();
    remoteData.messages.push(makeMessage({ id: 'remote-old', title: '云端旧消息', content: '旧' }));
    const { state, fetchMock } = mockDav(buildSyncFile(remoteData, '2020-01-01T00:00:00.000Z', '手机端'));
    const res = await syncNow();
    expect(res).toMatchObject({ ok: true, action: 'upload' });
    expect(state.remote?.data.messages[0].title).toBe('本机新消息');
    expect(state.remote?.deviceName).toBe('电脑端');
    expect(useAppStore.getState().messages.map((m) => m.title)).toEqual(['本机新消息']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does nothing when both sides have the same timestamp', async () => {
    expect(useAppStore.getState().addMessage({ platformId: useAppStore.getState().platforms[0].id, title: '一致消息', content: 'x' }).ok).toBe(true);
    const snap = readLocalSnapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const file = buildSyncFile(snap.data, snap.savedAt, '手机端');
    const { fetchMock } = mockDav(file);
    const res = await syncNow();
    expect(res).toMatchObject({ ok: true, action: 'same' });
    expect(fetchMock).toHaveBeenCalledTimes(1); // pull only, no push
  });

  it('reports remote errors and invalid remote files without touching local data', async () => {
    expect(useAppStore.getState().addMessage({ platformId: useAppStore.getState().platforms[0].id, title: '保留消息', content: 'x' }).ok).toBe(true);
    const before = useAppStore.getState().messages;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: false, error: '坚果云账号或应用密码错误（HTTP 401）' }), { status: 200 })),
    );
    const r1 = await syncNow();
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('401');
    expect(useAppStore.getState().messages).toEqual(before);

    mockDav({ format: 'wrong', schemaVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', deviceName: 'x', data: {} } as unknown as SyncFile);
    const r2 = await syncNow();
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('不是本应用');
    expect(useAppStore.getState().messages).toEqual(before);
  });
});

describe('native Android WebDAV sync: MKCOL folder creation', () => {
  beforeEach(() => {
    resetStore();
    saveSyncConfig({ ...enabledConfig(), remotePath: 'daigan-sync/game-boosting-sync.json' });
  });
  afterEach(() => {
    delete (window as unknown as { AndroidBridge?: unknown }).AndroidBridge;
    vi.unstubAllGlobals();
  });

  function stubNativeDav() {
    const dirs = new Set<string>(['']);
    const files = new Map<string, string>();
    const calls: Array<{ method: string; url: string; body: string }> = [];
    const davRequest = vi.fn((method: string, url: string, _headersJson: string, body: string) => {
      calls.push({ method, url, body });
      const base = 'https://dav.example.com/dav/';
      const rel = url.slice(base.length);
      const parentOf = (p: string) => p.replace(/\/+$/, '').split('/').slice(0, -1).join('/');
      if (method === 'MKCOL') {
        if (!rel.endsWith('/')) return JSON.stringify({ status: 409, body: '' });
        const folder = rel.replace(/\/+$/, '');
        const parent = parentOf(folder);
        if (parent && !dirs.has(parent)) return JSON.stringify({ status: 409, body: '' });
        if (dirs.has(folder)) return JSON.stringify({ status: 405, body: '' });
        dirs.add(folder);
        return JSON.stringify({ status: 201, body: '' });
      }
      const parent = parentOf(rel);
      if (parent && !dirs.has(parent)) return JSON.stringify({ status: 409, body: '' });
      if (method === 'GET') {
        if (!files.has(rel)) return JSON.stringify({ status: 404, body: '' });
        return JSON.stringify({ status: 200, body: files.get(rel) });
      }
      if (method === 'PUT') {
        files.set(rel, body);
        return JSON.stringify({ status: 201, body: '' });
      }
      return JSON.stringify({ status: 405, body: '' });
    });
    (window as unknown as { AndroidBridge: { davRequest: typeof davRequest } }).AndroidBridge = { davRequest };
    return { dirs, files, calls, davRequest };
  }

  it('treats pull 409 (missing folder) as no remote, then creates folders with trailing-slash MKCOL and uploads', async () => {
    const { dirs, files, calls } = stubNativeDav();
    const result = await syncNow();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.action).toBe('upload');
    // 第一次拉取 GET 返回 409（父文件夹不存在），视为云端尚无同步文件
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://dav.example.com/dav/daigan-sync/game-boosting-sync.json' });
    // 逐级创建文件夹：MKCOL 路径必须以 / 结尾
    const mkcol = calls.find((c) => c.method === 'MKCOL');
    expect(mkcol?.url).toBe('https://dav.example.com/dav/daigan-sync/');
    expect(dirs.has('daigan-sync')).toBe(true);
    // PUT 上传同步文件
    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.url).toBe('https://dav.example.com/dav/daigan-sync/game-boosting-sync.json');
    expect(files.has('daigan-sync/game-boosting-sync.json')).toBe(true);
    const remote = JSON.parse(files.get('daigan-sync/game-boosting-sync.json')!);
    expect(remote.format).toBe(SYNC_FORMAT);
  });

  it('retries MKCOL + PUT once when the first upload reports a missing folder (409)', async () => {
    const { files, calls } = stubNativeDav();
    let putCount = 0;
    const original = (window as unknown as { AndroidBridge: { davRequest: (m: string, u: string, h: string, b: string) => string } }).AndroidBridge.davRequest;
    (window as unknown as { AndroidBridge: { davRequest: (m: string, u: string, h: string, b: string) => string } }).AndroidBridge.davRequest = (method, url, headers, body) => {
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) return JSON.stringify({ status: 409, body: '' });
      }
      return original(method, url, headers, body);
    };
    const result = await syncNow();
    expect(result.ok).toBe(true);
    expect(files.has('daigan-sync/game-boosting-sync.json')).toBe(true);
    const puts = calls.filter((c) => c.method === 'PUT');
    const mkcols = calls.filter((c) => c.method === 'MKCOL');
    expect(puts.length).toBeGreaterThanOrEqual(1);
    expect(mkcols.length).toBeGreaterThanOrEqual(2);
  });
});

describe('multiple sync providers: config, validation, manual sync code and proxy dispatch', () => {
  afterEach(() => {
    delete (window as unknown as { AndroidBridge?: unknown }).AndroidBridge;
    vi.unstubAllGlobals();
  });

  it('defaults provider to webdav and persists gist / token / provider fields', () => {
    resetStore();
    expect(readSyncConfig()).toMatchObject({ provider: 'webdav', token: '', gistId: '' });
    saveSyncConfig({ ...enabledConfig(), provider: 'gist', token: 'ghp_token', gistId: 'gist-abc' });
    expect(readSyncConfig()).toMatchObject({ provider: 'gist', token: 'ghp_token', gistId: 'gist-abc' });
    saveSyncConfig({ ...enabledConfig(), provider: 'http', url: 'https://sync.example.com/api', token: 'http-token' });
    expect(readSyncConfig()).toMatchObject({ provider: 'http', url: 'https://sync.example.com/api', token: 'http-token' });
  });

  it('validates each provider with its own required fields', () => {
    const base = enabledConfig();
    expect(validateSyncConfig({ ...base, provider: 'webdav' })).toBeNull();
    expect(validateSyncConfig({ ...base, provider: 'http', url: 'ftp://bad' })).toContain('HTTP 同步接口地址');
    expect(validateSyncConfig({ ...base, provider: 'http', url: 'https://sync.example.com/api', username: '', password: '' })).toBeNull();
    expect(validateSyncConfig({ ...base, provider: 'gist', token: '' })).toContain('GitHub Token');
    expect(validateSyncConfig({ ...base, provider: 'gist', token: 'ghp_x' })).toBeNull();
    expect(validateSyncConfig({ ...base, provider: 'manual' })).toContain('同步码');
  });

  it('manual sync code exports local data and imports it into a fresh device', () => {
    resetStore();
    const added = useAppStore.getState().addMessage({ platformId: useAppStore.getState().platforms[0].id, title: '手动同步消息', content: '来自设备 A' });
    expect(added.ok).toBe(true);
    const gen = buildManualSyncCode();
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;
    expect(gen.code).toContain('game-boosting-personal-backend-sync');
    expect(gen.code).toContain('手动同步消息');

    resetStore();
    expect(useAppStore.getState().messages).toHaveLength(0);
    const imported = importManualSyncCode(gen.code);
    expect(imported.ok).toBe(true);
    if (imported.ok) expect(imported.message).toContain('已导入同步码数据');
    expect(useAppStore.getState().messages.map((m) => m.title)).toEqual(['手动同步消息']);
    expect(useAppStore.getState().meta.pristine).toBe(false);
    expect(importManualSyncCode('not-json').ok).toBe(false);
  });

  it('browser proxy passes provider / token / gistId and saves a newly created gist id', async () => {
    resetStore();
    saveSyncConfig({ ...enabledConfig(), provider: 'gist', token: 'ghp_token', gistId: '' });
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body || '{}')));
        if (String(url) === '/api/sync/pull') return new Response(JSON.stringify({ ok: true, exists: false }), { status: 200 });
        return new Response(JSON.stringify({ ok: true, gistId: 'gist-created' }), { status: 200 });
      }),
    );
    const res = await syncNow();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.action).toBe('upload');
    expect(bodies[0]).toMatchObject({ provider: 'gist', token: 'ghp_token', gistId: '' });
    expect(bodies[1]).toMatchObject({ provider: 'gist', token: 'ghp_token' });
    expect(readSyncConfig().gistId).toBe('gist-created');
    // 第二次同步使用已保存的 Gist ID
    const res2 = await syncNow();
    expect(res2.ok).toBe(true);
    expect(bodies[bodies.length - 1]).toMatchObject({ provider: 'gist', gistId: 'gist-created' });
  });

  it('native Android Gist sync uses POST to create a gist via the bridge and saves its id', async () => {
    resetStore();
    saveSyncConfig({ ...enabledConfig(), provider: 'gist', token: 'ghp_native', gistId: '' });
    const calls: Array<{ method: string; url: string; headers: string }> = [];
    (window as unknown as { AndroidBridge: { davRequest: (m: string, u: string, h: string, b: string) => string } }).AndroidBridge = {
      davRequest: (method, url, headersJson) => {
        calls.push({ method, url, headers: headersJson });
        if (method === 'POST' && url === 'https://api.github.com/gists') {
          return JSON.stringify({ status: 201, body: JSON.stringify({ id: 'gist-native' }) });
        }
        return JSON.stringify({ status: 404, body: '' });
      },
    };
    const res = await syncNow();
    expect(res.ok).toBe(true);
    expect(calls.some((c) => c.method === 'POST' && c.url === 'https://api.github.com/gists' && c.headers.includes('Bearer ghp_native'))).toBe(true);
    expect(readSyncConfig().gistId).toBe('gist-native');
  });
});
