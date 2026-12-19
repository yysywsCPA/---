import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { getItemMapName, getMapOptions } from '@/domain/priceTree';
import { buildBackup, parseBackupObject } from '@/domain/backup';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function seedRefs() {
  const s = useAppStore.getState();
  const game = s.games.find((g) => g.name === '终末地')!;
  const mapGroup = s.groups.find((g) => g.gameId === game.id && g.name === '地图收集')!;
  const taskGroup = s.groups.find((g) => g.gameId === game.id && g.name === '任务')!;
  const sg = s.items.find((i) => i.groupId === mapGroup.id && i.name === '四号谷地')!;
  const wl = s.items.find((i) => i.groupId === mapGroup.id && i.name === '武陵')!;
  const main = s.items.find((i) => i.groupId === taskGroup.id && i.name === '主线任务')!;
  const subregion = s.items.find((i) => i.parentId === sg.id)!;
  return { game, mapGroup, taskGroup, sg, wl, main, subregion };
}

function childInput(gameId: string, groupId: string, parentId: string, mapId: string | null, overrides: Record<string, unknown> = {}) {
  return {
    gameId,
    groupId,
    parentId,
    mapId,
    name: '具体任务',
    priceType: 'fixed' as const,
    price: 1000,
    minPrice: null,
    maxPrice: null,
    unit: '个',
    description: '',
    note: '',
    enabled: true,
    ...overrides,
  };
}

describe('task map classification', () => {
  beforeEach(reset);

  it('lists map options from the 地图收集 group and assigns / updates a task child map', () => {
    const store = () => useAppStore.getState();
    const { game, mapGroup, taskGroup, sg, wl, main, subregion } = seedRefs();
    expect(getMapOptions(store().items, store().groups).map((m) => m.name)).toEqual(['四号谷地', '武陵']);

    const added = store().addItem(childInput(game.id, taskGroup.id, main.id, sg.id, { name: '四号谷地主线', price: 1000 }));
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    let child = store().items.find((i) => i.id === added.id)!;
    expect(child.mapId).toBe(sg.id);
    expect(getItemMapName(child, store().items)).toBe('四号谷地');
    expect(child.parentId).toBe(main.id);
    expect(store().items.find((i) => i.id === main.id)?.price).toBe(1000);

    expect(store().updateItem(child.id, { mapId: wl.id }).ok).toBe(true);
    child = store().items.find((i) => i.id === added.id)!;
    expect(child.mapId).toBe(wl.id);
    expect(getItemMapName(child, store().items)).toBe('武陵');
    expect(getItemMapName(child, store().items.filter((i) => i.id !== wl.id))).toBeNull();

    // clearing map assignment
    expect(store().updateItem(child.id, { mapId: null }).ok).toBe(true);
    expect(store().items.find((i) => i.id === added.id)?.mapId).toBeNull();
    expect(store().updateItem(child.id, { mapId: sg.id }).ok).toBe(true);

    // invalid map references
    expect(store().addItem(childInput(game.id, taskGroup.id, main.id, 'missing', { name: '坏地图' }))).toMatchObject({ ok: false });
    expect(store().addItem(childInput(game.id, taskGroup.id, main.id, main.id, { name: '非地图父项' }))).toMatchObject({ ok: false });
    expect(store().addItem(childInput(game.id, taskGroup.id, main.id, subregion.id, { name: '子区域不算地图' }))).toMatchObject({ ok: false });
    expect(store().updateItem(child.id, { mapId: mapGroup.id })).toMatchObject({ ok: false });
  });

  it('clears task map assignments when the referenced map is deleted, while keeping task and totals', () => {
    const store = () => useAppStore.getState();
    const { game, taskGroup, sg, wl, main } = seedRefs();
    const t1 = store().addItem(childInput(game.id, taskGroup.id, main.id, wl.id, { name: '武陵主线', price: 2000 }));
    const t2 = store().addItem(childInput(game.id, taskGroup.id, main.id, sg.id, { name: '谷地主线', price: 1000 }));
    if (!t1.ok || !t2.ok) throw new Error('add tasks failed');
    expect(store().items.find((i) => i.id === main.id)?.price).toBe(3000);
    const wlChildCount = store().items.filter((i) => i.parentId === wl.id).length;
    expect(wlChildCount).toBe(12);

    store().deleteItem(wl.id);
    expect(store().items.some((i) => i.id === wl.id)).toBe(false);
    expect(store().items.filter((i) => i.parentId === wl.id)).toHaveLength(0);
    const task1 = store().items.find((i) => i.id === t1.id)!;
    const task2 = store().items.find((i) => i.id === t2.id)!;
    expect(task1.mapId).toBeNull();
    expect(task2.mapId).toBe(sg.id);
    expect(task1.parentId).toBe(main.id);
    expect(store().items.find((i) => i.id === main.id)?.price).toBe(3000);
    expect(getMapOptions(store().items, store().groups).map((m) => m.name)).toEqual(['四号谷地']);

    // deleting the whole map group also clears map assignments of remaining tasks
    store().deleteGroup(store().groups.find((g) => g.name === '地图收集')!.id);
    expect(store().items.find((i) => i.id === t2.id)?.mapId).toBeNull();
    expect(store().items.find((i) => i.id === main.id)?.price).toBe(3000);
  });

  it('backup validation rejects dangling mapId and accepts valid task map assignments', () => {
    const data = buildBackup(useAppStore.getState()).data;
    const parsed = parseBackupObject(buildBackup(data));
    expect(parsed.ok).toBe(true);

    const store = () => useAppStore.getState();
    const { game, taskGroup, sg, main } = seedRefs();
    const added = store().addItem(childInput(game.id, taskGroup.id, main.id, sg.id, { name: '带地图任务', price: 500 }));
    expect(added.ok).toBe(true);
    const good = parseBackupObject(buildBackup(useAppStore.getState()));
    expect(good.ok).toBe(true);
    if (good.ok) {
      const it = good.data.items.find((i) => i.name === '带地图任务');
      expect(it?.mapId).toBe(sg.id);
    }

    const raw = JSON.parse(JSON.stringify(buildBackup(useAppStore.getState())));
    raw.data.items.find((i: { name: string }) => i.name === '带地图任务').mapId = 'missing-map';
    const bad = parseBackupObject(raw);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('地图');
  });
});
