import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { buildBackup, parseBackupObject } from '@/domain/backup';
import { loadData } from '@/data/storage';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function refs() {
  const s = useAppStore.getState();
  const game = s.games.find((g) => g.name === '终末地')!;
  const group = s.groups.find((g) => g.gameId === game.id && g.name === '托管')!;
  const item = s.items.find((i) => i.groupId === group.id && i.name === '普托')!;
  return { game, group, item };
}

describe('editable price-list hints (game / group / item notes)', () => {
  beforeEach(reset);

  it('seeds game / group hints but leaves item and sub-item hints empty (edit button only)', () => {
    const { game, group, item } = refs();
    expect(game.note).toContain('终末地');
    expect(group.note).toContain('按月计价');
    expect(item).toMatchObject({ description: '', note: '' });
    for (const it of useAppStore.getState().items) {
      expect(it.description).toBe('');
      expect(it.note).toBe('');
      expect(`${it.description}${it.note}`).not.toContain('待按报价图片');
    }
  });

  it('edits game, group and item hints, persists them and includes them in backups', () => {
    const store = () => useAppStore.getState();
    const { game, group, item } = refs();
    expect(store().updateGame(game.id, { note: '游戏提示（已编辑）' })).toMatchObject({ ok: true });
    expect(store().updateGroup(group.id, { note: '按月计价，包含内容见项目说明（已编辑）' })).toMatchObject({ ok: true });
    expect(
      store().updateItem(item.id, { description: '日常+物资调度+信用商店+帝江号收菜', note: '按月计价（已编辑）' }),
    ).toMatchObject({ ok: true });
    const updated = refs();
    expect(updated.game.note).toBe('游戏提示（已编辑）');
    expect(updated.group.note).toBe('按月计价，包含内容见项目说明（已编辑）');
    expect(updated.item).toMatchObject({ description: '日常+物资调度+信用商店+帝江号收菜', note: '按月计价（已编辑）' });

    // persisted to localStorage
    useAppStore.setState({ initialized: false });
    store().init();
    const reloaded = refs();
    expect(reloaded.game.note).toBe('游戏提示（已编辑）');
    expect(reloaded.group.note).toBe('按月计价，包含内容见项目说明（已编辑）');
    expect(reloaded.item.description).toBe('日常+物资调度+信用商店+帝江号收菜');
    expect(reloaded.item.note).toBe('按月计价（已编辑）');
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') {
      expect(loaded.data.groups.find((g) => g.id === group.id)?.note).toBe('按月计价，包含内容见项目说明（已编辑）');
    }

    // included in backup / restore
    const parsed = parseBackupObject(buildBackup(store()));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.games.find((g) => g.id === game.id)?.note).toBe('游戏提示（已编辑）');
      expect(parsed.data.groups.find((g) => g.id === group.id)?.note).toBe('按月计价，包含内容见项目说明（已编辑）');
      expect(parsed.data.items.find((i) => i.id === item.id)).toMatchObject({
        description: '日常+物资调度+信用商店+帝江号收菜',
        note: '按月计价（已编辑）',
      });
    }
  });

  it('can clear hints and restores empty hints after reload', () => {
    const store = () => useAppStore.getState();
    const { game, group, item } = refs();
    expect(store().updateGame(game.id, { note: ' ' }).ok).toBe(true);
    expect(store().updateGroup(group.id, { note: '' }).ok).toBe(true);
    expect(store().updateItem(item.id, { description: '', note: '' }).ok).toBe(true);
    const cleared = refs();
    expect(cleared.game.note).toBe('');
    expect(cleared.group.note).toBe('');
    expect(cleared.item.description).toBe('');
    expect(cleared.item.note).toBe('');
    useAppStore.setState({ initialized: false });
    store().init();
    const reloaded = refs();
    expect(reloaded.group.note).toBe('');
    expect(reloaded.item.description).toBe('');
    expect(reloaded.item.note).toBe('');
  });
});
