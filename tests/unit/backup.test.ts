import { describe, expect, it } from 'vitest';
import { buildSeed } from '@/data/seed';
import {
  BACKUP_APP,
  MAX_BACKUP_BYTES,
  backupFilename,
  buildBackup,
  parseBackupObject,
  parseBackupText,
  serializeBackup,
} from '@/domain/backup';

describe('backup', () => {
  it('builds a versioned backup with reset lastBackupAt', () => {
    const seed = buildSeed();
    seed.meta.lastBackupAt = '2026-01-01T00:00:00.000Z';
    const file = buildBackup(seed, new Date('2026-12-19T04:05:06.000Z'));
    expect(file.app).toBe(BACKUP_APP);
    expect(file.schemaVersion).toBe(1);
    expect(file.exportedAt).toBe('2026-12-19T04:05:06.000Z');
    expect(file.data.meta.lastBackupAt).toBeNull();
    expect(file.data.items.length).toBe(seed.items.length);
    expect(parseBackupObject(file).ok).toBe(true);
  });

  it('round-trips serialized backup', () => {
    const seed = buildSeed();
    const text = serializeBackup(buildBackup(seed));
    const parsed = parseBackupText(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.games).toEqual(seed.games);
      expect(parsed.data.items).toEqual(seed.items);
      expect(parsed.data.meta.lastBackupAt).toBeNull();
    }
  });

  it('generates timestamped filename', () => {
    expect(backupFilename(new Date(2026, 0, 2, 3, 4, 5))).toBe('work-life-backup-20260102-030405.json');
  });

  it('rejects empty / invalid JSON / wrong shape / wrong version', () => {
    expect(parseBackupText('')).toEqual({ ok: false, error: '备份文件为空' });
    expect(parseBackupText('{bad').ok).toBe(false);
    expect(parseBackupText('null').ok).toBe(false);
    expect(parseBackupText('{"app":"other","schemaVersion":1}').ok).toBe(false);
    const v2 = parseBackupText(JSON.stringify({ app: BACKUP_APP, schemaVersion: 2, exportedAt: 'x', data: {} }));
    expect(v2.ok).toBe(false);
    if (!v2.ok) expect(v2.error).toContain('版本不兼容');
  });

  it('rejects schema errors with a path', () => {
    const file = buildBackup(buildSeed());
    const bad = JSON.parse(JSON.stringify(file));
    bad.data.orders = [{ id: 'o1' }];
    const res = parseBackupText(JSON.stringify(bad));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('校验失败');
  });

  it('rejects broken references', () => {
    const file = buildBackup(buildSeed());
    const badGroup = JSON.parse(JSON.stringify(file));
    badGroup.data.groups[0].gameId = 'missing-game';
    const r1 = parseBackupText(JSON.stringify(badGroup));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('游戏分类');

    const badMessage = JSON.parse(JSON.stringify(file));
    badMessage.data.messages.push({
      id: 'm1',
      platformId: 'missing-platform',
      platformNameSnapshot: 'X',
      title: 't',
      content: 'c',
      sourceUrl: '',
      receivedAt: '2026-12-19T04:00:00.000Z',
      read: false,
      handled: false,
      pinned: false,
      sourceType: 'manual',
      note: '',
      createdAt: '2026-12-19T04:00:00.000Z',
      updatedAt: '2026-12-19T04:00:00.000Z',
    });
    const r2 = parseBackupText(JSON.stringify(badMessage));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('平台');
  });

  it('rejects oversized backup text before parsing', () => {
    const res = parseBackupText('x'.repeat(MAX_BACKUP_BYTES + 1));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('过大');
  });
});
