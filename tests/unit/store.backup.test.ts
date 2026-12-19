import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { buildBackup, parseBackupText, serializeBackup } from '@/domain/backup';
import { buildSeed } from '@/data/seed';
import type { AppData } from '@/data/types';
import { loadData } from '@/data/storage';

function resetStore() {
  localStorage.clear();
  vi.restoreAllMocks();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function makeOtherBackupData(): AppData {
  const seed = buildSeed('2026-01-01T00:00:00.000Z');
  seed.games[0].name = '备份里的游戏';
  return seed;
}

describe('backup store', () => {
  beforeEach(resetStore);

  it('exports a valid backup, updates lastBackupAt and persists it', () => {
    const store = () => useAppStore.getState();
    const res = store().exportBackup();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.filename).toMatch(/^work-life-backup-\d{8}-\d{6}\.json$/);
    const parsed = parseBackupText(res.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.games[0].name).toBe('终末地');
      expect(parsed.data.platforms).toHaveLength(3);
    }
    expect(store().meta.lastBackupAt).toBeTruthy();
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data.meta.lastBackupAt).toBe(store().meta.lastBackupAt);
  });

  it('imports valid backup replacing current data and refreshes state', () => {
    const store = () => useAppStore.getState();
    store().addMessage({ platformId: store().platforms[0].id, title: '旧消息', content: 'x' });
    const file = buildBackup(makeOtherBackupData(), new Date('2026-12-19T04:00:00.000Z'));
    const res = store().importBackupText(serializeBackup(file));
    expect(res).toEqual({ ok: true });
    expect(store().games[0].name).toBe('备份里的游戏');
    expect(store().messages).toHaveLength(0);
    expect(store().meta.lastBackupAt).toBeNull();
    expect(store().saveState).toBe('saved');
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data.games[0].name).toBe('备份里的游戏');
  });

  it('rejects invalid backups without changing current data', () => {
    const store = () => useAppStore.getState();
    store().addMessage({ platformId: store().platforms[0].id, title: '保留消息', content: 'x' });
    const before = {
      messages: store().messages,
      orders: store().orders,
      games: store().games,
      items: store().items,
    };
    for (const bad of [
      'not json',
      '{}',
      JSON.stringify({ app: 'work-life-app', schemaVersion: 2, exportedAt: 'x', data: {} }),
      serializeBackup({ ...buildBackup(makeOtherBackupData()), data: { ...makeOtherBackupData(), games: [] } as AppData }),
    ]) {
      const res = store().importBackupText(bad);
      expect(res.ok).toBe(false);
    }
    expect(store().messages).toEqual(before.messages);
    expect(store().messages[0].title).toBe('保留消息');
    expect(store().orders).toEqual(before.orders);
    expect(store().games).toEqual(before.games);
    expect(store().items).toEqual(before.items);
  });

  it('does not apply imported data when persisting fails', () => {
    const store = () => useAppStore.getState();
    const beforeGames = JSON.parse(JSON.stringify(store().games));
    const file = buildBackup(makeOtherBackupData());
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const e = new Error('quota');
      e.name = 'QuotaExceededError';
      throw e;
    });
    const res = store().importBackupText(serializeBackup(file));
    spy.mockRestore();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('当前数据未改变');
    expect(store().games).toEqual(beforeGames);
    expect(store().games[0].name).toBe('终末地');
    expect(store().saveState).toBe('error');
    expect(store().retrySave()).toBe(true);
    expect(store().saveState).toBe('saved');
  });
});
