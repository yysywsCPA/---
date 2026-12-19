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
    note: '支持大区套餐价和子区域单项价，具体子区域按报价图片补充',
    items: [
      { name: '四号谷地（大区套餐）', priceType: 'fixed', unit: '图', note: '大区套餐价；待按报价图片录入', price: 0 },
      { name: '四号谷地·子区域', priceType: 'fixed', unit: '图', note: '子区域单项价；按图片拆分为具体子区域；待录入' },
      { name: '武陵（大区套餐）', priceType: 'fixed', unit: '图', note: '大区套餐价；待按报价图片录入' },
      { name: '武陵·子区域', priceType: 'fixed', unit: '图', note: '子区域单项价；按图片拆分为具体子区域；待录入' },
    ],
  },
  {
    name: '任务',
    items: [
      { name: '主线任务', priceType: 'range', unit: '进程', note: '范围价，实际价格可手改；待按报价图片录入', minPrice: 0, maxPrice: 0 },
      { name: '支线任务', priceType: 'fixed', unit: '个', note: '待按报价图片录入' },
      { name: '角色任务', priceType: 'fixed', unit: '个', note: '待按报价图片录入' },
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
    g.items.forEach((it, ii) => {
      const toCents = (v: number | undefined) => Math.round((v ?? 0) * 100);
      items.push({
        id: uid(),
        gameId: game.id,
        groupId: group.id,
        name: it.name,
        priceType: it.priceType,
        price: it.priceType === 'fixed' ? toCents(it.price) : null,
        minPrice: it.priceType === 'range' ? toCents(it.minPrice) : null,
        maxPrice: it.priceType === 'range' ? toCents(it.maxPrice) : null,
        unit: it.unit,
        description: it.description ?? '',
        note: it.note ?? '',
        enabled: true,
        sort: ii + 1,
        createdAt: now,
        updatedAt: now,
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
    meta: { schemaVersion: 1, lastBackupAt: null },
  };
}
