import type {
  AppData,
  GameCategory,
  Message,
  Order,
  Platform,
  PriceGroup,
  PriceItem,
  PriceType,
  PlatformReaderConfig,
} from './types';
import { uid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import { DEFAULT_APP_TITLE } from './appInfo';

export interface PlatformPreset {
  key: 'bilibili' | 'xianyu' | 'xiaoheihe';
  name: string;
  url: string;
  openMode: Platform['openMode'];
  note: string;
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  { key: 'bilibili', name: 'B站', url: 'https://message.bilibili.com/', openMode: 'embed', note: '哔哩哔哩网页版消息中心' },
  { key: 'xianyu', name: '闲鱼', url: 'https://www.goofish.com/', openMode: 'embed', note: '闲鱼网页版' },
  { key: 'xiaoheihe', name: '小黑盒', url: 'https://www.xiaoheihe.cn/', openMode: 'embed', note: '小黑盒网页版' },
];

export function makeDefaultReader(url: string, enabled = true): PlatformReaderConfig {
  return {
    enabled: enabled && !!url,
    listUrl: url || '',
    itemSelector: '',
    titleSelector: '',
    contentSelector: '',
    linkSelector: '',
    timeSelector: '',
  };
}

interface SeedItemDef {
  name: string;
  priceType: PriceType;
  unit: string;
  description?: string;
  note?: string;
  price?: number; // 元；未给出时为 0 占位
  minPrice?: number;
  maxPrice?: number;
  autoPrice?: 'sum-children';
  children?: SeedItemDef[];
}

interface SeedGroupDef {
  name: string;
  note?: string;
  items: SeedItemDef[];
}

// 终末地种子结构：金额以报价图片为准，默认 0 占位并带「待按报价图片录入」备注。
const ENDFIELD_GROUPS: SeedGroupDef[] = [
  {
    name: '托管',
    note: '按月计价，包含内容说明待按报价图片补充',
    items: [
      { name: '普托', priceType: 'fixed', unit: '月', description: '包含内容：待按报价图片填写', note: '待按报价图片录入' },
      { name: '精托', priceType: 'fixed', unit: '月', description: '包含内容：待按报价图片填写', note: '待按报价图片录入' },
      { name: '全托', priceType: 'fixed', unit: '月', description: '包含内容：待按报价图片填写', note: '待按报价图片录入' },
    ],
  },
  {
    name: '地图收集',
    note: '大区价格 = 启用的子区域价格合计；子区域价格按报价图片录入',
    items: [
      {
        name: '四号谷地',
        priceType: 'fixed',
        unit: '图',
        autoPrice: 'sum-children',
        description: '大区套餐：包含下列子区域，价格由启用的子区域自动合计',
        note: '子区域价格按报价图片录入',
        children: [
          { name: '枢纽区', priceType: 'fixed', unit: '图', price: 40, note: '按报价图片录入' },
          { name: '供能高地', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '阿伯莉采石场', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
          { name: '谷地通道', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '源石研究园', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '矿脉园区', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
        ],
      },
      {
        name: '武陵',
        priceType: 'fixed',
        unit: '图',
        autoPrice: 'sum-children',
        description: '大区套餐：包含下列子区域，价格由启用的子区域自动合计',
        note: '子区域价格按报价图片录入；名称按图片识别，可在此修改',
        children: [
          { name: '景玉谷', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '首墩', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
          { name: '藏剑谷', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '北部禁区', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
          { name: '遂明', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '祀的画', priceType: 'fixed', unit: '图', price: 50, note: '名称按报价图片识别，可修改' },
          { name: '武陵城', priceType: 'fixed', unit: '图', price: 50, note: '按报价图片录入' },
          { name: '清波寨', priceType: 'fixed', unit: '图', price: 20, note: '按报价图片录入' },
          { name: '实验园区', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
          { name: '应龙关', priceType: 'fixed', unit: '图', price: 25, note: '按报价图片录入' },
          { name: '雪松林', priceType: 'fixed', unit: '图', price: 30, note: '按报价图片录入' },
          { name: '旧水坝', priceType: 'fixed', unit: '图', price: 40, note: '按报价图片录入' },
        ],
      },
    ],
  },
  {
    name: '任务',
    note: '主线 / 支线 / 角色任务均为组合项：具体任务清单价格合计 = 任务总价；点击「添加具体任务」维护清单',
    items: [
      {
        name: '主线任务',
        priceType: 'fixed',
        unit: '进程',
        autoPrice: 'sum-children',
        description: '具体主线任务清单价格合计',
        note: '点击「添加具体任务」维护清单；待按报价图片录入',
      },
      {
        name: '支线任务',
        priceType: 'fixed',
        unit: '个',
        autoPrice: 'sum-children',
        description: '具体支线任务清单价格合计',
        note: '点击「添加具体任务」维护清单；待按报价图片录入',
      },
      {
        name: '角色任务',
        priceType: 'fixed',
        unit: '个',
        autoPrice: 'sum-children',
        description: '具体角色任务清单价格合计',
        note: '点击「添加具体任务」维护清单；待按报价图片录入',
      },
    ],
  },
  {
    name: '常驻活动',
    items: [
      { name: '蚀像寻遗', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '挽弓试炼', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '阵列建设', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '秘境行者', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '影拓丰碑', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '战争回响', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
      { name: '烟火生缘', priceType: 'fixed', unit: '次', note: '单位与价格按报价图片确认' },
    ],
  },
  {
    name: '基建',
    items: [
      { name: '矿点', priceType: 'fixed', unit: '图', note: '按图计价；待按报价图片录入' },
      { name: '拉线', priceType: 'fixed', unit: '图', note: '按图计价；待按报价图片录入' },
      { name: '基建毕业蓝图', priceType: 'free', unit: '份', description: '免费项目', note: '需据点升满' },
    ],
  },
];

export function buildSeed(now = nowIso()): AppData {
  const platforms: Platform[] = PLATFORM_PRESETS.map((p) => ({
    id: uid(),
    name: p.name,
    url: p.url,
    openMode: p.openMode,
    enabled: true,
    note: p.note,
    presetKey: p.key,
    reader: makeDefaultReader(p.url),
    createdAt: now,
    updatedAt: now,
  }));

  const game: GameCategory = {
    id: uid(),
    name: '终末地',
    sort: 1,
    enabled: true,
    note: '《明日方舟：终末地》代肝价目；金额待按报价图片录入',
    createdAt: now,
    updatedAt: now,
  };
  const groups: PriceGroup[] = [];
  const items: PriceItem[] = [];
  ENDFIELD_GROUPS.forEach((g, gi) => {
    const group: PriceGroup = {
      id: uid(),
      gameId: game.id,
      name: g.name,
      sort: gi + 1,
      enabled: true,
      note: g.note ?? '',
      createdAt: now,
      updatedAt: now,
    };
    groups.push(group);
    const toCents = (v: number | undefined) => Math.round((v ?? 0) * 100);
    const makeItem = (it: SeedItemDef, parentId: string | null, sort: number): PriceItem => {
      const isSum = it.autoPrice === 'sum-children';
      const childSum = (it.children ?? [])
        .filter((c) => c.priceType !== 'free')
        .reduce((sum, c) => sum + toCents(c.price), 0);
      return {
        id: uid(),
        gameId: game.id,
        groupId: group.id,
        parentId,
        autoPrice: isSum ? 'sum-children' : null,
        name: it.name,
        priceType: isSum ? 'fixed' : it.priceType,
        price: isSum ? childSum : it.priceType === 'fixed' ? toCents(it.price) : null,
        minPrice: it.priceType === 'range' ? toCents(it.minPrice) : null,
        maxPrice: it.priceType === 'range' ? toCents(it.maxPrice) : null,
        unit: it.unit,
        description: it.description ?? '',
        note: it.note ?? '',
        enabled: true,
        sort,
        createdAt: now,
        updatedAt: now,
      };
    };
    g.items.forEach((it, ii) => {
      const parent = makeItem(it, null, ii + 1);
      items.push(parent);
      (it.children ?? []).forEach((child, ci) => {
        items.push(makeItem(child, parent.id, ci + 1));
      });
    });
  });

  const messages: Message[] = [];
  const orders: Order[] = [];
  return {
    platforms,
    messages,
    games: [game],
    groups,
    items,
    orders,
    meta: { schemaVersion: 1, lastBackupAt: null, pristine: true },
    settings: { appTitle: DEFAULT_APP_TITLE },
  };
}
