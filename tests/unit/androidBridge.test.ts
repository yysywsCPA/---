import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '@/data/seed';
import { buildSyncFile, currentDeviceName, defaultSyncConfig, isNativePlatform, pullRemote, pushRemote, type SyncConfig } from '@/domain/sync';
import { downloadText } from '@/lib/download';

function config(): SyncConfig {
  return {
    ...defaultSyncConfig(),
    enabled: true,
    url: 'https://dav.jianguoyun.com/dav/',
    username: '用户@example.com',
    password: 'app-password',
    remotePath: 'game-sync.json',
  };
}

function setBridge(overrides: Partial<{ davRequest: (m: string, u: string, h: string, b: string) => string; saveTextFile: (f: string, t: string, m: string) => string }> = {}) {
  const bridge = {
    davRequest: vi.fn(overrides.davRequest ?? (() => JSON.stringify({ status: 200, body: '' }))),
    saveTextFile: vi.fn(overrides.saveTextFile ?? (() => 'ok')),
  };
  (window as unknown as { AndroidBridge?: typeof bridge }).AndroidBridge = bridge;
  return bridge;
}

describe('Android WebView native bridge', () => {
  afterEach(() => {
    delete (window as unknown as { AndroidBridge?: unknown }).AndroidBridge;
    vi.restoreAllMocks();
  });

  it('detects the Android bridge as a native mobile platform', () => {
    expect(isNativePlatform()).toBe(false);
    expect(currentDeviceName()).toBe('电脑端');
    setBridge();
    expect(isNativePlatform()).toBe(true);
    expect(currentDeviceName()).toBe('手机端');
    expect(buildSyncFile(buildSeed(), '2026-12-19T10:00:00.000Z').deviceName).toBe('手机端');
  });

  it('pulls remote data through AndroidBridge.davRequest with Basic auth', async () => {
    const remote = { format: 'game-boosting-personal-backend-sync', schemaVersion: 1, savedAt: '2026-12-19T10:00:00.000Z', deviceName: '手机端', data: buildSeed() };
    const bridge = setBridge({ davRequest: () => JSON.stringify({ status: 200, body: JSON.stringify(remote) }) });
    const res = await pullRemote(config());
    expect(res).toEqual({ ok: true, exists: true, file: remote });
    expect(bridge.davRequest).toHaveBeenCalledTimes(1);
    const [method, url, headersJson, body] = bridge.davRequest.mock.calls[0];
    expect(method).toBe('GET');
    expect(url).toBe('https://dav.jianguoyun.com/dav/game-sync.json');
    const headers = JSON.parse(headersJson);
    expect(headers.Authorization).toMatch(/^Basic /);
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(headers.Authorization.slice(6)), (c) => c.charCodeAt(0)));
    expect(decoded).toBe('用户@example.com:app-password');
    expect(body).toBe('');
  });

  it('handles 404, HTTP errors and network errors from the bridge', async () => {
    setBridge({ davRequest: () => JSON.stringify({ status: 404, body: '' }) });
    expect(await pullRemote(config())).toEqual({ ok: true, exists: false });

    setBridge({ davRequest: () => JSON.stringify({ status: 401, body: 'unauthorized' }) });
    const r401 = await pullRemote(config());
    expect(r401.ok).toBe(false);
    if (!r401.ok) expect(r401.error).toContain('应用密码');

    setBridge({ davRequest: () => JSON.stringify({ status: 0, body: '', error: 'timeout' }) });
    const rNet = await pullRemote(config());
    expect(rNet.ok).toBe(false);
    if (!rNet.ok) expect(rNet.error).toContain('连接云端同步服务失败');

    setBridge({ davRequest: () => JSON.stringify({ status: 200, body: '{broken' }) });
    const rBad = await pullRemote(config());
    expect(rBad.ok).toBe(false);
    if (!rBad.ok) expect(rBad.error).toContain('损坏');
  });

  it('pushes data through AndroidBridge.davRequest with PUT and JSON body', async () => {
    const bridge = setBridge({ davRequest: () => JSON.stringify({ status: 201, body: '' }) });
    const file = buildSyncFile(buildSeed(), '2026-12-19T10:00:00.000Z', '手机端');
    const res = await pushRemote(config(), file);
    expect(res).toEqual({ ok: true });
    const [method, url, headersJson, body] = bridge.davRequest.mock.calls[0];
    expect(method).toBe('PUT');
    expect(url).toBe('https://dav.jianguoyun.com/dav/game-sync.json');
    expect(JSON.parse(headersJson)['Content-Type']).toContain('application/json');
    expect(JSON.parse(body)).toMatchObject({ format: 'game-boosting-personal-backend-sync', deviceName: '手机端' });

    setBridge({ davRequest: () => JSON.stringify({ status: 403, body: '' }) });
    const denied = await pushRemote(config(), file);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toContain('403');
  });

  it('saves exported backup files through AndroidBridge.saveTextFile instead of a browser download', () => {
    const bridge = setBridge();
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    downloadText('backup.json', '{"hello":"world"}', 'application/json');
    expect(bridge.saveTextFile).toHaveBeenCalledWith('backup.json', '{"hello":"world"}', 'application/json');
    expect(appendSpy).not.toHaveBeenCalled();
  });
});
