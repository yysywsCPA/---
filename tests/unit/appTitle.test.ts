import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { DEFAULT_APP_TITLE } from '@/data/appInfo';
import { buildSeed } from '@/data/seed';
import { buildBackup, parseBackupObject } from '@/domain/backup';
import { loadData } from '@/data/storage';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('app title settings', () => {
  beforeEach(reset);

  it('defaults to 游戏代肝个人后台 in seed and on first load', () => {
    expect(DEFAULT_APP_TITLE).toBe('游戏代肝个人后台');
    expect(buildSeed().settings.appTitle).toBe('游戏代肝个人后台');
    expect(useAppStore.getState().settings.appTitle).toBe('游戏代肝个人后台');
  });

  it('edits the title with validation and persists it across reloads', () => {
    const store = () => useAppStore.getState();
    expect(store().setAppTitle('   ')).toMatchObject({ ok: false });
    expect(store().setAppTitle('x'.repeat(31))).toMatchObject({ ok: false });
    expect(store().setAppTitle('  我的代肝工作台  ')).toEqual({ ok: true });
    expect(store().settings.appTitle).toBe('我的代肝工作台');
    expect(store().saveState).toBe('saved');

    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().settings.appTitle).toBe('我的代肝工作台');
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data.settings.appTitle).toBe('我的代肝工作台');

    expect(store().setAppTitle('x'.repeat(30))).toEqual({ ok: true });
    expect(store().settings.appTitle).toHaveLength(30);
  });

  it('includes the title in backups and defaults it for old backups / old local data without settings', () => {
    const store = () => useAppStore.getState();
    expect(store().setAppTitle('备份里的标题').ok).toBe(true);
    const file = buildBackup(store());
    expect(file.data.settings.appTitle).toBe('备份里的标题');
    const parsed = parseBackupObject(file);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.settings.appTitle).toBe('备份里的标题');

    // old backup without settings
    const raw = JSON.parse(JSON.stringify(file));
    delete raw.data.settings;
    const old = parseBackupObject(raw);
    expect(old.ok).toBe(true);
    if (old.ok) expect(old.data.settings.appTitle).toBe(DEFAULT_APP_TITLE);

    // old localStorage envelope without settings
    const rawLocal = JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}');
    delete rawLocal.data.settings;
    localStorage.setItem('gongzuo-shenghuo-app:v1', JSON.stringify(rawLocal));
    useAppStore.setState({ initialized: false });
    store().init();
    expect(store().settings.appTitle).toBe(DEFAULT_APP_TITLE);
    expect(store().loadIssue).toBeNull();
  });

  it('importing a backup restores its app title', () => {
    const store = () => useAppStore.getState();
    const file = buildBackup(buildSeed());
    file.data.settings = { appTitle: '恢复后的标题' };
    expect(store().importBackupText(JSON.stringify(file))).toEqual({ ok: true });
    expect(store().settings.appTitle).toBe('恢复后的标题');
  });
});
