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

function sampleAndroidData(): any {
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

  it('preserves Android tags, enabled state, bundle groups and linked-project settings when importing', () => {
    resetStore();
    const data = sampleAndroidData();
    data.priceData.endfield = [
      {
        id: 'care',
        title: '托管养护',
        kind: '',
        items: [
          {
            id: 'jingtu',
            name: '精托',
            meta: '按月',
            price: '128',
            unit: '月',
            unitDefault: '月',
            free: false,
            allowLinkedQuantity: true,
            allowLinkedChildSelection: true,
            tags: [
              { type: 'category', label: '月卡' },
              { type: 'timed', expiresAt: '2030-01-01T00:00:00.000Z' },
            ],
          },
          {
            id: 'putuo',
            name: '普托',
            meta: '',
            price: '68',
            unit: '月',
            unitDefault: '月',
            free: false,
            linkedItemIds: ['jingtu', 'sihaogudi'],
            linkedItemQuantities: { jingtu: 2 },
            linkedItemChildIds: { sihaogudi: ['map-mine'] },
            linkedItemOverrides: {
              jingtu: { priceType: 'fixed', price: '88', unit: '套' },
              sihaogudi: { unit: '份' },
            },
          },
          { id: 'off', name: '停用项目', meta: '', price: '10', unit: '次', unitDefault: '次', free: false, enabled: false },
        ],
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
            tags: [{ type: 'category', label: '主线' }],
            children: [
              { id: 'map-mine', name: '主矿区', price: '40', unit: '张', tags: [{ type: 'category', label: '日常' }] },
              { id: 'map-off', name: '停用子项', price: '30', unit: '张', enabled: false },
            ],
          },
        ],
      },
      {
        id: 'pack',
        title: '开荒套餐',
        kind: 'bundle',
        parents: [
          {
            id: 'pack-a',
            name: '开荒套餐A',
            childUnit: '个',
            children: [{ id: 'pack-a-1', name: '套餐子项', price: '50', unit: '个' }],
          },
        ],
      },
    ];
    const res = importManualSyncCode(androidCode(data));
    expect(res.ok).toBe(true);
    const state = useAppStore.getState();
    const endfield = state.games.find((g) => g.name === '终末地')!;
    const care = state.groups.find((g) => g.gameId === endfield.id && g.name === '托管养护')!;
    const jingtu = state.items.find((it) => it.groupId === care.id && it.name === '精托')!;
    expect(jingtu.tags).toEqual([
      { type: 'category', label: '月卡' },
      { type: 'timed', expiresAt: '2030-01-01T00:00:00.000Z' },
    ]);
    expect(jingtu.allowLinkedQuantity).toBe(true);
    expect(jingtu.allowLinkedChildSelection).toBe(true);

    const putuo = state.items.find((it) => it.groupId === care.id && it.name === '普托')!;
    expect(putuo.linkedItemIds).toEqual(['android-i-endfield-jingtu', 'android-i-endfield-sihaogudi']);
    expect(putuo.linkedItemQuantities).toEqual({ 'android-i-endfield-jingtu': 2 });
    expect(putuo.linkedItemChildIds).toEqual({ 'android-i-endfield-sihaogudi': ['android-i-endfield-map-mine'] });
    // 关联内独立设置随同步码保留：精托自定义 88 / 套 ×2，四号谷地只自定义单位（价格仍按所选子项 40）
    expect(putuo.linkedItemOverrides).toEqual({
      'android-i-endfield-jingtu': { priceType: 'fixed', price: 8800, unit: '套' },
      'android-i-endfield-sihaogudi': { unit: '份' },
    });
    expect(putuo.price).toBe(21600);

    const off = state.items.find((it) => it.groupId === care.id && it.name === '停用项目')!;
    expect(off.enabled).toBe(false);

    const mapGroup = state.groups.find((g) => g.gameId === endfield.id && g.name === '地图收集')!;
    const parent = state.items.find((it) => it.groupId === mapGroup.id && it.name === '四号谷地')!;
    expect(parent.tags).toEqual([{ type: 'category', label: '主线' }]);
    const mine = state.items.find((it) => it.parentId === parent.id && it.name === '主矿区')!;
    expect(mine.tags).toEqual([{ type: 'category', label: '日常' }]);
    const mapOff = state.items.find((it) => it.parentId === parent.id && it.name === '停用子项')!;
    expect(mapOff.enabled).toBe(false);
    // 停用子项不计入组合项价格
    expect(parent.price).toBe(4000);

    // 普通分组里的组合项（安卓 bundle 类型）也会转成浏览器端组合项 + 子项
    const packGroup = state.groups.find((g) => g.gameId === endfield.id && g.name === '开荒套餐')!;
    const packParent = state.items.find((it) => it.groupId === packGroup.id && it.name === '开荒套餐A')!;
    expect(packParent.autoPrice).toBe('sum-children');
    expect(packParent.price).toBe(5000);
    expect(state.items.filter((it) => it.parentId === packParent.id).map((it) => it.name)).toEqual(['套餐子项']);
  });
});
