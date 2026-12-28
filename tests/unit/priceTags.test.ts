import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import {
  expireTimedPriceItems,
  formatTagTime,
  fromLocalDateTimeInput,
  getTimedTag,
  isTimedExpired,
  normalizeItemTags,
  toLocalDateTimeInput,
} from '@/domain/priceTags';
import { parseBackupText } from '@/domain/backup';
import { makePriceItem } from '../factories';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('price item timed tags', () => {
  beforeEach(reset);

  it('normalizes, reads and formats timed tags and local datetime inputs', () => {
    const expiresAt = '2030-01-01T00:00:00.000Z';
    expect(
      normalizeItemTags([
        { type: 'timed', expiresAt },
        { type: 'timed', expiresAt: '2031-01-01T00:00:00.000Z' },
        { type: 'timed', expiresAt: 'not-a-date' },
        { type: 'other' as never, expiresAt },
      ]),
    ).toEqual([{ type: 'timed', expiresAt }]);
    expect(normalizeItemTags(undefined)).toEqual([]);
    expect(normalizeItemTags(null)).toEqual([]);

    const item = makePriceItem({ tags: [{ type: 'timed', expiresAt }] });
    expect(getTimedTag(item)).toEqual({ type: 'timed', expiresAt });
    expect(isTimedExpired(item, Date.parse(expiresAt) - 1)).toBe(false);
    expect(isTimedExpired(item, Date.parse(expiresAt))).toBe(true);
    expect(isTimedExpired(makePriceItem({ tags: [] }), Date.parse(expiresAt))).toBe(false);
    expect(formatTagTime(expiresAt)).toMatch(/^2030-01-01 \d{2}:\d{2}$/);

    const local = toLocalDateTimeInput(expiresAt);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    expect(Date.parse(fromLocalDateTimeInput(local)!)).toBe(Date.parse(expiresAt));
    expect(fromLocalDateTimeInput('')).toBeNull();
  });

  it('disables expired projects, moves them below active siblings and stays stable on repeat ticks', () => {
    const now = Date.parse('2030-01-01T00:00:00.000Z');
    const past = '2029-12-31T23:59:59.000Z';
    const future = '2030-01-02T00:00:00.000Z';
    const base = { gameId: 'g', groupId: 'grp', parentId: null };
    const items = [
      makePriceItem({ ...base, id: 'a', name: 'A限时', sort: 1, tags: [{ type: 'timed', expiresAt: past }] }),
      makePriceItem({ ...base, id: 'b', name: 'B常驻', sort: 2, price: 100 }),
      makePriceItem({ ...base, id: 'c', name: 'C常驻', sort: 3, price: 200 }),
      makePriceItem({ ...base, id: 'd', name: 'D未来限时', sort: 4, tags: [{ type: 'timed', expiresAt: future }] }),
      makePriceItem({ ...base, id: 'e', name: 'E停用', sort: 5, enabled: false, price: 300 }),
      // sub-items in a different parent scope are handled separately
      makePriceItem({ ...base, groupId: 'grp2', id: 'p', name: '父项', sort: 1, autoPrice: 'sum-children', price: 0 }),
      makePriceItem({ ...base, groupId: 'grp2', id: 's1', parentId: 'p', name: '子项限时', sort: 1, price: 50, tags: [{ type: 'timed', expiresAt: past }] }),
      makePriceItem({ ...base, groupId: 'grp2', id: 's2', parentId: 'p', name: '子项常驻', sort: 2, price: 60 }),
    ];
    const res = expireTimedPriceItems(items, now);
    expect(res.changed).toBe(true);
    expect(res.newlyExpiredIds.sort()).toEqual(['a', 's1']);
    const byId = new Map(res.items.map((it) => [it.id, it]));
    expect(byId.get('a')?.enabled).toBe(false);
    expect(byId.get('s1')?.enabled).toBe(false);
    expect(byId.get('d')?.enabled).toBe(true);
    // expired top-level item moved to the end, keeping original relative order of others
    const activeOrOther = res.items
      .filter((it) => !it.parentId && it.id !== 'p')
      .sort((x, y) => x.sort - y.sort)
      .map((it) => it.id);
    expect(activeOrOther).toEqual(['b', 'c', 'd', 'e', 'a']);
    expect(byId.get('a')?.sort).toBe(5);
    // child scope is independent: 限时 child moves after 常驻 child and parent price updates
    const childOrder = res.items
      .filter((it) => it.parentId === 'p')
      .sort((x, y) => x.sort - y.sort)
      .map((it) => it.id);
    expect(childOrder).toEqual(['s2', 's1']);
    // second tick makes no further changes
    const again = expireTimedPriceItems(res.items, now);
    expect(again.changed).toBe(false);
    expect(again.newlyExpiredIds).toEqual([]);
  });

  it('stores tags through add/update, expires items via the store action and preserves tags in backups', () => {
    const store = () => useAppStore.getState();
    const game = store().addGame({ name: '标签测试游戏' });
    if (!game.ok) throw new Error(game.error);
    const group = store().addGroup({ gameId: game.id, name: '开荒套餐' });
    if (!group.ok) throw new Error(group.error);
    const base = {
      gameId: game.id,
      groupId: group.id,
      priceType: 'fixed' as const,
      minPrice: null,
      maxPrice: null,
      unit: '套',
      description: '',
      note: '',
    };
    const past = '2029-12-31T23:59:59.000Z';
    const future = '2030-01-02T00:00:00.000Z';
    const timed = store().addItem({ ...base, name: '限时项目', price: 100, tags: [{ type: 'timed', expiresAt: past }] });
    const normal = store().addItem({ ...base, name: '常驻项目', price: 200, tags: [] });
    const futureItem = store().addItem({ ...base, name: '未来限时', price: 300, tags: [{ type: 'timed', expiresAt: future }] });
    if (!timed.ok || !normal.ok || !futureItem.ok) throw new Error('add failed');
    expect(store().items.find((i) => i.id === timed.id)?.tags).toEqual([{ type: 'timed', expiresAt: past }]);
    expect(store().items.find((i) => i.id === normal.id)?.tags).toEqual([]);

    // before expiry nothing changes
    expect(store().expireTimedItems(Date.parse('2029-12-31T23:59:58.000Z'))).toBe(0);
    expect(store().items.find((i) => i.id === timed.id)?.enabled).toBe(true);

    const now = Date.parse('2030-01-01T00:00:00.000Z');
    expect(store().expireTimedItems(now)).toBe(1);
    const expired = store().items.find((i) => i.id === timed.id)!;
    expect(expired.enabled).toBe(false);
    const ordered = store()
      .items.filter((i) => i.groupId === group.id && !i.parentId)
      .sort((a, b) => a.sort - b.sort)
      .map((i) => i.name);
    expect(ordered).toEqual(['常驻项目', '未来限时', '限时项目']);
    expect(store().items.find((i) => i.id === futureItem.id)?.enabled).toBe(true);
    expect(store().expireTimedItems(now)).toBe(0);

    // editing tags via updateItem persists normalized tags; backups round-trip them
    expect(
      store().updateItem(normal.id, {
        tags: [{ type: 'timed', expiresAt: '2030-05-01T00:00:00.000Z' }],
      }).ok,
    ).toBe(true);
    expect(store().items.find((i) => i.id === normal.id)?.tags).toEqual([
      { type: 'timed', expiresAt: '2030-05-01T00:00:00.000Z' },
    ]);
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.items.find((i) => i.id === normal.id)?.tags).toEqual([
        { type: 'timed', expiresAt: '2030-05-01T00:00:00.000Z' },
      ]);
    }
  });
});
