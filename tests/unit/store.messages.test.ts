import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { getHomeMessages } from '@/domain/selectors';
import {
  UnsupportedReaderError,
  platformSupportsAutoRead,
  readPlatformNotifications,
  unsupportedReaderMessage,
} from '@/domain/notificationReader';

function resetStore() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('platform store actions', () => {
  beforeEach(resetStore);

  it('adds/updates platform with validation and preset defaults', () => {
    const store = () => useAppStore.getState();
    expect(store().addPlatform({ name: '', url: 'https://a.com', openMode: 'embed', enabled: true, note: '' })).toMatchObject({ ok: false });
    expect(store().addPlatform({ name: 'B站', url: 'https://a.com', openMode: 'embed', enabled: true, note: '' })).toMatchObject({ ok: false });
    expect(store().addPlatform({ name: '无效', url: 'ftp://a.com', openMode: 'embed', enabled: true, note: '' })).toMatchObject({ ok: false });
    expect(store().addPlatform({ name: '无效2', url: '', openMode: 'external', enabled: true, note: '' })).toMatchObject({ ok: false });
    const manual = store().addPlatform({ name: '纯手动', url: '', openMode: 'manual', enabled: true, note: '备注', presetKey: 'custom' });
    expect(manual.ok).toBe(true);
    if (manual.ok) {
      expect(store().platforms.find((p) => p.id === manual.id)).toMatchObject({ name: '纯手动', url: '', openMode: 'manual' });
      expect(store().updatePlatform(manual.id, { openMode: 'embed' })).toMatchObject({ ok: false });
      expect(store().updatePlatform(manual.id, { name: 'B站' })).toMatchObject({ ok: false });
      expect(store().updatePlatform(manual.id, { openMode: 'external', url: 'https://example.com', name: '手动改' }).ok).toBe(true);
      expect(store().platforms.find((p) => p.id === manual.id)).toMatchObject({ name: '手动改', openMode: 'external', url: 'https://example.com' });
      store().togglePlatform(manual.id, false);
      expect(store().platforms.find((p) => p.id === manual.id)?.enabled).toBe(false);
    }
  });

  it('deleting a platform keeps messages as unknown-platform snapshots', () => {
    const store = () => useAppStore.getState();
    const platform = store().platforms[0];
    const added = store().addMessage({ platformId: platform.id, title: '新消息', content: '内容' });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    store().deletePlatform(platform.id);
    expect(store().platforms.some((p) => p.id === platform.id)).toBe(false);
    const msg = store().messages.find((m) => m.id === added.id)!;
    expect(msg.platformId).toBeNull();
    expect(msg.platformNameSnapshot).toBe(platform.name);
    expect(store().addMessage({ platformId: platform.id, title: 'x', content: 'y' })).toMatchObject({ ok: false });
  });
});

describe('message store actions', () => {
  beforeEach(resetStore);

  it('adds manual and paste messages with fallbacks and validation', () => {
    const store = () => useAppStore.getState();
    const platform = store().platforms[0];
    expect(store().addMessage({ platformId: 'missing', title: 't', content: 'c' })).toMatchObject({ ok: false });
    expect(store().addMessage({ platformId: platform.id, title: ' ', content: ' ' })).toMatchObject({ ok: false });
    expect(store().addMessage({ platformId: platform.id, title: 't', content: 'c', receivedAt: 'bad' })).toMatchObject({ ok: false });
    const r1 = store().addMessage({ platformId: platform.id, title: '', content: '\n第一行标题\n第二行内容' });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const m1 = store().messages.find((m) => m.id === r1.id)!;
    expect(m1.title).toBe('第一行标题');
    expect(m1).toMatchObject({ read: false, handled: false, pinned: false, sourceType: 'manual', platformNameSnapshot: platform.name });
    const r2 = store().addMessage({ platformId: platform.id, title: '粘贴消息', content: '内容', sourceType: 'paste', pinned: true });
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(store().messages.find((m) => m.id === r2.id)?.sourceType).toBe('paste');
  });

  it('updates, pins, reads, handles and deletes messages', () => {
    const store = () => useAppStore.getState();
    const [p1, p2] = store().platforms;
    const added = store().addMessage({ platformId: p1.id, title: '消息', content: '内容' });
    if (!added.ok) throw new Error('add failed');
    const id = added.id;
    expect(store().updateMessage(id, { platformId: p2.id, title: '' })).toMatchObject({ ok: true });
    expect(store().messages.find((m) => m.id === id)).toMatchObject({
      platformId: p2.id,
      platformNameSnapshot: p2.name,
      title: '内容',
    });
    expect(store().updateMessage(id, { title: '', content: '' })).toMatchObject({ ok: false });
    expect(store().updateMessage(id, { platformId: 'missing' })).toMatchObject({ ok: false });
    expect(store().updateMessage(id, { receivedAt: 'bad' })).toMatchObject({ ok: false });
    expect(store().updateMessage(id, { sourceType: 'web' }).ok).toBe(true);
    expect(store().updateMessage('missing', { title: 'x' })).toMatchObject({ ok: false });

    store().toggleMessagePin(id);
    expect(store().messages.find((m) => m.id === id)?.pinned).toBe(true);
    store().setMessageRead(id, true);
    expect(store().messages.find((m) => m.id === id)?.read).toBe(true);
    store().setMessageHandled(id, true);
    expect(store().messages.find((m) => m.id === id)?.handled).toBe(true);
    expect(getHomeMessages(store().messages)).toHaveLength(0);
    store().setMessageRead(id, false);
    expect(getHomeMessages(store().messages)).toHaveLength(1);
    store().deleteMessage(id);
    expect(store().messages).toHaveLength(0);
  });

  it('persists messages across reload', () => {
    const store = () => useAppStore.getState();
    store().addMessage({ platformId: store().platforms[0].id, title: '保存测试', content: '内容' });
    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().messages).toHaveLength(1);
    expect(store().messages[0].title).toBe('保存测试');
  });
});

describe('notificationReader', () => {
  it('reports unsupported platforms with a clear message and throws', async () => {
    const seed = useAppStore.getState();
    const p = seed.platforms[0];
    expect(platformSupportsAutoRead(p)).toBe(false);
    await expect(readPlatformNotifications(p)).rejects.toBeInstanceOf(UnsupportedReaderError);
    await expect(readPlatformNotifications(p)).rejects.toThrow('请手动录入');
    expect(unsupportedReaderMessage(p.name)).toContain(p.name);
    expect(unsupportedReaderMessage(p.name)).toContain('手动录入');
  });
});
