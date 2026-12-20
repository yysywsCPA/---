import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { importManualSyncCode } from '@/domain/sync';

function resetStore() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

function androidCode(data: Record<string, unknown>, overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: 'daigan-mini-sync',
    schemaVersion: 1,
    savedAt: '2026-12-20T06:00:00.000Z',
    deviceName: '安卓端',
    data,
    ...overrides,
  });
}

function sampleAndroidData() {
  return {
    username: '安卓用户',
    orders: [
      {
        id: 'wf',
        customer: '晚风',
        gameKey: 'endfield',
        gameName: '终末地',
        status: 'pending',
        orderedAt: '2026-12-20T06:20:00.000Z',
        completedAt: null,
        items: [
          {
            name: '精托',
            groupName: '托管',
            qty: 1,
            unit: '月',
            unitPrice: 12800,
            amount: 12800,
            completed: true,
            completedAt: '2026-12-20T07:00:00.000Z',
            proofImages: ['data:image/jpeg;base64,PROOF'],
          },
          { name: '主线任务', groupName: '任务', qty: 1, unit: '进程', unitPrice: 6000, amount: 6000 },
        ],
        itemsTotal: 18800,
        rushFee: 0,
        discount: 0,
        total: 18800,
        note: '晚上清体力',
        hostingDays: 30,
        hostingStartAt: '2026-12-20T00:00:00.000Z',
        hostingEndAt: '2027-01-19T00:00:00.000Z',
        account: 'wanfeng_01',
        password: 'wf2026',
        hostingLogs: [
          { date: '2026-12-20', confirmedAt: '2026-12-20T07:10:00.000Z', images: ['data:image/jpeg;base64,DAY'] },
        ],
      },
      {
        id: 'kiko',
        customer: 'Kiko',
        gameKey: 'wuthering',
        gameName: '鸣潮',
        status: 'done',
        orderedAt: '2026-12-20T03:42:00.000Z',
        completedAt: '2026-12-20T04:10:00.000Z',
        items: [{ name: '声骸刷取', groupName: '常驻活动', qty: 2, unit: '套', unitPrice: 6000, amount: 12000 }],
        itemsTotal: 12000,
        rushFee: 0,
        discount: 0,
        total: 12000,
        note: '',
      },
    ],
    priceData: {
      endfield: [
        {
          id: 'care',
          title: '托管养护',
          kind: '',
          items: [{ id: 'jingtu', name: '精托', meta: '按月 · 清体力', price: '128', unit: '月', unitDefault: '月', free: false }],
        },
        {
          id: 'map',
          title: '地图收集',
          kind: 'map',
          parents: [
            {
              id: 'sihaogudi',
              name: '四号谷地',
              childUnit: '张',
              children: [
                { id: 'map-mine', name: '主矿区', price: '40', unit: '张' },
                { id: 'map-factory', name: '旧厂区', price: '30', unit: '张' },
              ],
            },
          ],
        },
        {
          id: 'task',
          title: '任务',
          kind: 'task',
          parents: [{ id: 'main', name: '主线任务', childUnit: '个', children: [{ id: 't1', name: '第一章', price: '25', unit: '个' }] }],
        },
        {
          id: 'base',
          title: '基建',
          kind: '',
          items: [{ id: 'blueprint', name: '基建毕业蓝图', meta: '', price: '', unit: '份', unitDefault: '份', free: true }],
        },
      ],
      wuthering: [],
      starrail: [],
    },
  };
}

describe('cross-platform sync code: browser imports Android daigan-mini-sync code', () => {
  beforeEach(resetStore);

  it('converts Android price groups, orders, hosting and credentials into valid browser AppData', () => {
    resetStore();
    const appTitleBefore = useAppStore.getState().settings.appTitle;
    const res = importManualSyncCode(androidCode(sampleAndroidData()));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.message).toContain('安卓端同步码');

    const state = useAppStore.getState();
    // 保留本机应用标题；游戏分类按安卓三游戏生成
    expect(state.settings.appTitle).toBe(appTitleBefore);
    expect(state.games.map((g) => g.name)).toEqual(['终末地', '鸣潮', '崩铁']);
    const endfield = state.games.find((g) => g.name === '终末地')!;

    // 价目分组与项目
    const groupNames = state.groups.filter((g) => g.gameId === endfield.id).sort((a, b) => a.sort - b.sort).map((g) => g.name);
    expect(groupNames).toEqual(['托管养护', '地图收集', '任务', '基建']);
    const priceGroup = state.groups.find((g) => g.name === '托管养护')!;
    const jingtu = state.items.find((it) => it.groupId === priceGroup.id && it.name === '精托')!;
    expect(jingtu).toMatchObject({ priceType: 'fixed', price: 12800, unit: '月', description: '按月 · 清体力' });

    const mapGroup = state.groups.find((g) => g.name === '地图收集')!;
    const parent = state.items.find((it) => it.groupId === mapGroup.id && it.name === '四号谷地')!;
    expect(parent).toMatchObject({ autoPrice: 'sum-children', price: 7000 });
    const children = state.items.filter((it) => it.parentId === parent.id);
    expect(children.map((c) => [c.name, c.price, c.unit])).toEqual([
      ['主矿区', 4000, '张'],
      ['旧厂区', 3000, '张'],
    ]);

    const baseGroup = state.groups.find((g) => g.name === '基建')!;
    const blueprint = state.items.find((it) => it.groupId === baseGroup.id)!;
    expect(blueprint).toMatchObject({ priceType: 'free', price: null, name: '基建毕业蓝图' });

    // 订单（含托管、账号密码、完成状态）
    expect(state.orders).toHaveLength(2);
    const pending = state.orders.find((o) => o.customerName === '晚风')!;
    expect(pending).toMatchObject({
      status: 'pending',
      gameId: endfield.id,
      gameName: '终末地',
      total: 18800,
      hostingDays: 30,
      hostingStartAt: '2026-12-20T00:00:00.000Z',
      hostingEndAt: '2027-01-19T00:00:00.000Z',
      account: 'wanfeng_01',
      password: 'wf2026',
    });
    expect(pending.items.map((it) => [it.name, it.groupName, it.quantity, it.actualUnitPrice, it.subtotal])).toEqual([
      ['精托', '托管', 1, 12800, 12800],
      ['主线任务', '任务', 1, 6000, 6000],
    ]);
    expect(pending.items[0]).toMatchObject({
      completed: true,
      completedAt: '2026-12-20T07:00:00.000Z',
      proofImages: ['data:image/jpeg;base64,PROOF'],
    });
    expect(pending.items[1]).toMatchObject({ completed: false, completedAt: null, proofImages: [] });
    expect(pending.hostingLogs).toEqual([
      { date: '2026-12-20', confirmedAt: '2026-12-20T07:10:00.000Z', images: ['data:image/jpeg;base64,DAY'] },
    ]);
    const done = state.orders.find((o) => o.customerName === 'Kiko')!;
    expect(done.status).toBe('done');
    expect(done.completedAt).toBe('2026-12-20T04:10:00.000Z');
    expect(state.games.find((g) => g.id === done.gameId)?.name).toBe('鸣潮');

    // 导入后的数据写入本地存储并可重新加载
    const persisted = JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}');
    expect(persisted.data.orders).toHaveLength(2);
    expect(persisted.data.meta.pristine).toBe(false);
    useAppStore.setState({ initialized: false });
    useAppStore.getState().init();
    expect(useAppStore.getState().orders.map((o) => o.customerName)).toEqual(['晚风', 'Kiko']);
  });

  it('rejects malformed or incompatible Android sync codes without changing local data', () => {
    resetStore();
    const before = useAppStore.getState().orders;
    expect(importManualSyncCode(androidCode(sampleAndroidData(), { schemaVersion: 2 })).ok).toBe(false);
    expect(importManualSyncCode(androidCode(sampleAndroidData(), { savedAt: 'bad' })).ok).toBe(false);
    const res = importManualSyncCode(JSON.stringify({ format: 'daigan-mini-sync', schemaVersion: 1, savedAt: '2026-12-20T06:00:00.000Z', data: null }));
    expect(res.ok).toBe(false);
    expect(useAppStore.getState().orders).toEqual(before);
  });
});
