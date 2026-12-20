import { afterEach, describe, expect, it, vi } from 'vitest';
import { pullRemoteSync, pushRemoteSync } from '../../scripts/sync.mjs';

interface MockCall {
  method: string;
  url: string;
}

function baseConfig(overrides: Record<string, unknown> = {}) {
  return {
    baseUrl: 'https://dav.jianguoyun.com/dav/',
    username: 'tester@example.com',
    password: 'app-password',
    remotePath: 'daigan-sync/game-boosting-sync.json',
    ...overrides,
  };
}

function makeSyncFile() {
  return {
    format: 'game-boosting-personal-backend-sync',
    schemaVersion: 1,
    savedAt: '2026-12-20T04:00:00.000Z',
    deviceName: '电脑端',
    data: { games: [], orders: [] },
  };
}

/** 模拟坚果云 WebDAV 的目录规则：MKCOL 必须带 / 结尾且父目录存在，PUT/GET 需父目录存在，父目录缺失返回 409 */
function stubJianguoyunDav(options: { failFirstPut?: boolean; requireTrailingSlash?: boolean } = {}) {
  const calls: MockCall[] = [];
  const folders = new Set<string>(['']);
  const files = new Map<string, string>();
  let putAttempts = 0;
  const handler = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ method, url: url.toString() });
    const basePath = '/dav/';
    if (!url.pathname.startsWith(basePath)) return new Response('not found', { status: 404 });
    const rel = decodeURIComponent(url.pathname.slice(basePath.length));
    if (method === 'MKCOL') {
      if (options.requireTrailingSlash !== false && !rel.endsWith('/')) return new Response('Conflict', { status: 409 });
      const folder = rel.replace(/\/+$/, '');
      const parent = folder.split('/').slice(0, -1).join('/');
      if (parent && !folders.has(parent)) return new Response('Conflict', { status: 409 });
      if (folders.has(folder)) return new Response('Method Not Allowed', { status: 405 });
      folders.add(folder);
      return new Response('Created', { status: 201 });
    }
    if (!rel) return new Response('Method Not Allowed', { status: 405 });
    const parent = rel.split('/').slice(0, -1).join('/');
    if (parent && !folders.has(parent)) return new Response('Conflict', { status: 409 });
    if (method === 'GET') {
      const body = files.get(rel);
      if (body === undefined) return new Response('Not Found', { status: 404 });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (method === 'PUT') {
      putAttempts += 1;
      if (options.failFirstPut && putAttempts === 1) return new Response('Conflict', { status: 409 });
      files.set(rel, String(init?.body ?? ''));
      return new Response('Created', { status: 201 });
    }
    return new Response('Method Not Allowed', { status: 405 });
  });
  vi.stubGlobal('fetch', handler);
  return { calls, folders, files, handler };
}

describe('WebDAV proxy sync (Jianguoyun folder creation)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates nested cloud folders with trailing-slash MKCOL before uploading the sync file', async () => {
    const dav = stubJianguoyunDav();
    const res = (await pushRemoteSync({
      ...baseConfig({ remotePath: 'daigan-sync/game-boosting-sync.json' }),
      file: makeSyncFile(),
    })) as { ok: boolean };
    expect(res.ok).toBe(true);
    const mkcols = dav.calls.filter((c) => c.method === 'MKCOL');
    expect(mkcols.map((c) => c.url)).toEqual(['https://dav.jianguoyun.com/dav/daigan-sync/']);
    expect(dav.folders.has('daigan-sync')).toBe(true);
    expect(dav.calls.some((c) => c.method === 'PUT' && c.url === 'https://dav.jianguoyun.com/dav/daigan-sync/game-boosting-sync.json')).toBe(true);
    expect(JSON.parse(dav.files.get('daigan-sync/game-boosting-sync.json')!).format).toBe('game-boosting-personal-backend-sync');
  });

  it('creates every level for deeper paths and accepts folder-only remote paths', async () => {
    const dav = stubJianguoyunDav();
    const res = (await pushRemoteSync({
      ...baseConfig({ remotePath: '工作/代肝台/' }),
      file: makeSyncFile(),
    })) as { ok: boolean };
    expect(res.ok).toBe(true);
    const dirs = dav.calls.filter((c) => c.method === 'MKCOL').map((c) => c.url);
    expect(dirs).toEqual(['https://dav.jianguoyun.com/dav/%E5%B7%A5%E4%BD%9C/', 'https://dav.jianguoyun.com/dav/%E5%B7%A5%E4%BD%9C/%E4%BB%A3%E8%82%9D%E5%8F%B0/']);
    expect(JSON.parse(dav.files.get('工作/代肝台/game-boosting-sync.json')!).format).toBe('game-boosting-personal-backend-sync');
  });

  it('treats GET 409 (missing parent folder) as no remote file instead of an error', async () => {
    const dav = stubJianguoyunDav();
    const res = (await pullRemoteSync(baseConfig())) as { ok: boolean; exists?: boolean };
    expect(res).toEqual({ ok: true, exists: false });
    expect(dav.calls[0].method).toBe('GET');
  });

  it('reads an existing remote file after folder-aware sync', async () => {
    const dav = stubJianguoyunDav();
    await pushRemoteSync({ ...baseConfig(), file: makeSyncFile() });
    const res = (await pullRemoteSync(baseConfig())) as { ok: boolean; exists?: boolean; file?: { savedAt: string } };
    expect(res.ok).toBe(true);
    expect(res.exists).toBe(true);
    expect(res.file?.savedAt).toBe('2026-12-20T04:00:00.000Z');
    expect(dav.files.size).toBe(1);
  });

  it('retries MKCOL and PUT once when the first PUT returns 409', async () => {
    const dav = stubJianguoyunDav({ failFirstPut: true });
    const res = (await pushRemoteSync({ ...baseConfig(), file: makeSyncFile() })) as { ok: boolean };
    expect(res.ok).toBe(true);
    expect(dav.calls.filter((c) => c.method === 'PUT').length).toBe(2);
    expect(dav.calls.filter((c) => c.method === 'MKCOL').length).toBe(2);
    expect(dav.files.has('daigan-sync/game-boosting-sync.json')).toBe(true);
  });

  it('returns a clear auth error when MKCOL is rejected with 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Unauthorized', { status: 401 })),
    );
    const res = (await pushRemoteSync({
      ...baseConfig({ remotePath: 'daigan-sync/game-boosting-sync.json' }),
      file: makeSyncFile(),
    })) as { ok: boolean; error?: string };
    expect(res.ok).toBe(false);
    expect(res.error).toContain('应用密码');
  });
});
