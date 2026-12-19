import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Platform } from '@/data/types';
import { buildSeed, makeDefaultReader } from '@/data/seed';
import { effectiveReaderConfig, openReaderLoginWindow, parseReaderTime, readPlatformNotificationsViaLocal } from '@/domain/localReader';
import { useAppStore } from '@/store/appStore';
import { buildBackup, parseBackupObject } from '@/domain/backup';

function makePlatform(overrides: Partial<Platform> = {}): Platform {
  const now = '2026-12-19T04:00:00.000Z';
  return {
    id: 'p1',
    name: '测试平台',
    url: 'https://example.com/notifications',
    openMode: 'external',
    enabled: true,
    note: '',
    reader: {
      enabled: true,
      listUrl: 'https://example.com/notifications',
      itemSelector: '.notice-item',
      titleSelector: '.notice-title',
      contentSelector: '.notice-content',
      linkSelector: '.notice-link',
      timeSelector: '.notice-time',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('parseReaderTime', () => {
  it('parses ISO and local datetime strings', () => {
    expect(parseReaderTime('2026-12-19T10:30:00+08:00', 'fallback')).toBe('2026-12-19T02:30:00.000Z');
    const local = new Date(2026, 11, 19, 8, 5).toISOString();
    expect(parseReaderTime('2026-12-19 08:05', 'fallback')).toBe(local);
    expect(parseReaderTime('2026/12/19 08:05', 'fallback')).toBe(local);
  });

  it('falls back to the provided time for empty or relative/unparseable text', () => {
    const fallback = '2026-12-19T00:00:00.000Z';
    expect(parseReaderTime('', fallback)).toBe(fallback);
    expect(parseReaderTime('刚刚', fallback)).toBe(fallback);
    expect(parseReaderTime(undefined, fallback)).toBe(fallback);
  });
});

describe('effectiveReaderConfig / makeDefaultReader', () => {
  it('falls back to platform url defaults for old platforms without reader config', () => {
    const p = makePlatform({ reader: undefined });
    expect(effectiveReaderConfig(p)).toEqual({
      enabled: true,
      listUrl: 'https://example.com/notifications',
      itemSelector: '',
      titleSelector: '',
      contentSelector: '',
      linkSelector: '',
      timeSelector: '',
    });
    expect(makeDefaultReader('', true).enabled).toBe(false);
  });
});

describe('local reader API client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns DISABLED without calling fetch when platform reader is disabled', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const p = makePlatform({ reader: { ...makeDefaultReader('https://example.com'), enabled: false } });
    const res = await readPlatformNotificationsViaLocal(p);
    expect(res).toMatchObject({ ok: false, code: 'DISABLED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts selectors to the local reader service and returns notifications', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, notifications: [{ title: 'A', content: 'B' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const p = makePlatform();
    const res = await readPlatformNotificationsViaLocal(p);
    expect(res).toEqual({ ok: true, notifications: [{ title: 'A', content: 'B' }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/reader/read');
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      platformId: 'p1',
      listUrl: 'https://example.com/notifications',
      itemSelector: '.notice-item',
      titleSelector: '.notice-title',
      contentSelector: '.notice-content',
      linkSelector: '.notice-link',
      timeSelector: '.notice-time',
      maxItems: 30,
    });
  });

  it('reports unavailable local service and HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('connect ECONNREFUSED'))));
    const r1 = await readPlatformNotificationsViaLocal(makePlatform());
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.code).toBe('LOCAL_SERVICE_UNAVAILABLE');
      expect(r1.error).toContain('npm start');
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('oops', { status: 500 })));
    const r2 = await readPlatformNotificationsViaLocal(makePlatform());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('HTTP 500');
  });

  it('opens the login window through the local service', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, pageUrl: 'https://example.com' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await openReaderLoginWindow(makePlatform());
    expect(res).toEqual({ ok: true, pageUrl: 'https://example.com' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/reader/open');
    expect(JSON.parse(String(init.body))).toEqual({ url: 'https://example.com/notifications' });

    const bad = await openReaderLoginWindow(makePlatform({ url: '', reader: { ...makeDefaultReader(''), enabled: true } }));
    expect(bad.ok).toBe(false);
  });
});

describe('store.ingestWebMessages', () => {
  const reset = () => {
    localStorage.clear();
    useAppStore.setState({ initialized: false, loadIssue: null });
    useAppStore.getState().init();
  };
  beforeEach(reset);

  it('adds messages with sourceType=web, platform snapshot, parsed time and dedupes', () => {
    const store = () => useAppStore.getState();
    const platform = store().platforms[0];
    const incoming = [
      { title: '新订单通知', content: '客户咨询托管服务', sourceUrl: 'http://x/1', timeText: '2026-12-19T10:30:00+08:00' },
      { title: '售后回复通知', content: '客户回复：好的', sourceUrl: 'http://x/2', timeText: '' },
      { title: '', content: '', sourceUrl: '' },
    ];
    const first = store().ingestWebMessages(platform.id, incoming);
    expect(first).toEqual({ ok: true, added: 2, skipped: 0 });
    const msgs = store().messages;
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({
      platformId: platform.id,
      platformNameSnapshot: platform.name,
      title: '新订单通知',
      content: '客户咨询托管服务',
      sourceUrl: 'http://x/1',
      sourceType: 'web',
      read: false,
      handled: false,
      pinned: false,
    });
    expect(msgs[0].content).toBe('客户咨询托管服务');
    expect(msgs[0].receivedAt).toBe('2026-12-19T02:30:00.000Z');
    expect(Date.now() - new Date(msgs[1].receivedAt).getTime()).toBeLessThan(5000);
    expect(msgs[1].title).toBe('售后回复通知');
    expect(msgs[1].sourceType).toBe('web');

    // same items again -> skipped; one new -> added
    const second = store().ingestWebMessages(platform.id, [
      ...incoming,
      { title: '第三条通知', content: '新的内容', sourceUrl: 'http://x/2', timeText: '2026-12-19 11:00' },
    ]);
    expect(second).toEqual({ ok: true, added: 1, skipped: 2 });
    expect(store().messages).toHaveLength(3);
    expect(store().messages[2].title).toBe('第三条通知');
  });

  it('derives title from content, handles duplicates inside one batch and validates platform', () => {
    const store = () => useAppStore.getState();
    const platform = store().platforms[0];
    const dup = { title: '', content: '第一行标题\n第二行内容', sourceUrl: '', timeText: '' };
    const res = store().ingestWebMessages(platform.id, [dup, dup]);
    expect(res).toEqual({ ok: true, added: 1, skipped: 1 });
    expect(store().messages[0].title).toBe('第一行标题');
    expect(store().messages[0].content).toBe('第一行标题\n第二行内容');
    expect(store().ingestWebMessages('missing', [])).toMatchObject({ ok: false });
    expect(store().messages[0].sourceType).toBe('web');
  });

  it('persists reader config and validates its URL', () => {
    const store = () => useAppStore.getState();
    const reader = {
      enabled: true,
      listUrl: 'https://example.com/notify',
      itemSelector: '.item',
      titleSelector: '',
      contentSelector: '',
      linkSelector: '',
      timeSelector: '',
    };
    const bad = store().addPlatform({
      name: '坏配置',
      url: 'https://example.com',
      openMode: 'external',
      enabled: true,
      note: '',
      reader: { ...reader, listUrl: 'ftp://bad' },
    });
    expect(bad).toMatchObject({ ok: false });
    if (!bad.ok) expect(bad.error).toContain('http');
    const good = store().addPlatform({ name: '自动平台', url: 'https://example.com', openMode: 'external', enabled: true, note: '', reader });
    expect(good.ok).toBe(true);
    if (!good.ok) return;
    expect(store().platforms.find((p) => p.id === good.id)?.reader).toEqual(reader);
    expect(store().updatePlatform(good.id, { reader: { ...reader, enabled: false, itemSelector: '.x' } }).ok).toBe(true);
    expect(store().platforms.find((p) => p.id === good.id)?.reader).toMatchObject({ enabled: false, itemSelector: '.x' });

    // persists across reload
    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().platforms.find((p) => p.id === good.id)?.reader?.itemSelector).toBe('.x');

    // seed platforms carry default auto-read config
    expect(store().platforms.find((p) => p.name === 'B站')?.reader).toMatchObject({
      enabled: true,
      listUrl: 'https://message.bilibili.com/',
    });
  });

  it('backup schema accepts reader config and still accepts old backups without reader', () => {
    const data = buildSeed();
    const parsed = parseBackupObject(buildBackup(data));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.platforms[0].reader?.enabled).toBe(true);
    const raw = JSON.parse(JSON.stringify(buildBackup(data)));
    for (const p of raw.data.platforms) delete p.reader;
    const old = parseBackupObject(raw);
    expect(old.ok).toBe(true);
    if (old.ok) expect(old.data.platforms[0].reader).toBeUndefined();
  });
});
