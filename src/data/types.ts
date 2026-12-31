export type Cents = number;
export type ISODate = string;
export type ID = string;

export type OpenMode = 'embed' | 'external' | 'manual';
export type PlatformPresetKey = 'bilibili' | 'xianyu' | 'xiaoheihe' | 'custom';

export interface PlatformReaderConfig {
  enabled: boolean;
  listUrl: string;
  itemSelector: string;
  titleSelector: string;
  contentSelector: string;
  linkSelector: string;
  timeSelector: string;
}

export interface Platform {
  id: ID;
  name: string;
  url: string;
  openMode: OpenMode;
  enabled: boolean;
  note: string;
  presetKey?: PlatformPresetKey;
  /** 自动读取配置：由本机读取窗口（Chrome/Edge）访问通知页并提取通知 */
  reader?: PlatformReaderConfig;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type MessageSource = 'web' | 'manual' | 'paste';

export interface Message {
  id: ID;
  platformId: ID | null;
  platformNameSnapshot: string;
  title: string;
  content: string;
  sourceUrl: string;
  receivedAt: ISODate;
  read: boolean;
  handled: boolean;
  pinned: boolean;
  sourceType: MessageSource;
  note: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface GameCategory {
  id: ID;
  name: string;
  sort: number;
  enabled: boolean;
  note: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface PriceGroup {
  id: ID;
  gameId: ID;
  name: string;
  sort: number;
  enabled: boolean;
  note: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type PriceType = 'fixed' | 'range' | 'free';

export type PriceItemTagType = 'timed' | 'category';

export interface TimedPriceItemTag {
  type: 'timed';
  /** 限时标签的到期时间（ISO 字符串） */
  expiresAt: ISODate;
}

export interface CategoryPriceItemTag {
  type: 'category';
  /** 类型标签名称：可自由填写（如 主线 / 支线 / 日常 / 周常 / 活动），用于灵活创建不同任务类型 */
  label: string;
}

export type PriceItemTag = TimedPriceItemTag | CategoryPriceItemTag;

export interface PriceItem {
  id: ID;
  gameId: ID;
  groupId: ID;
  /** 所属组合项（大区 / 任务分类等）的 id；为空表示顶层项目 */
  parentId?: ID | null;
  /** 组合项计价方式：sum-children = 价格由启用子项合计而来 */
  autoPrice?: 'sum-children' | null;
  /** 所属地图（引用地图收集分组中的大区项目 id），用于把具体任务归类到不同地图 */
  mapId?: ID | null;
  /** 关联的其他代肝项目 id 列表（仅子项可用）：价格自动等于所有已关联项目当前价格之和并随其同步 */
  linkedItemIds?: ID[];
  /** 旧版单关联字段（兼容早期数据）：新的多关联使用 linkedItemIds */
  linkedItemId?: ID | null;
  /** 关联数量：键为被关联项目 id，值为关联个数（仅被关联项目开启 allowLinkedQuantity 时生效，默认 1） */
  linkedItemQuantities?: Record<ID, number>;
  /** 关联项目在本项目内的独立设置（自定义价格 / 单位）；只影响当前关联，不修改被关联项目在原分组的设置 */
  linkedItemOverrides?: Record<ID, LinkedItemOverride>;
  /** 其他项目的子项关联本项目时，是否允许自由设置本项目的关联数量 */
  allowLinkedQuantity?: boolean;
  /** 关联子项目选择：键为被关联项目 id，值为所选的子项目 id 列表（仅被关联项目开启 allowLinkedChildSelection 时生效） */
  linkedItemChildIds?: Record<ID, ID[]>;
  /** 其他项目的子项关联本项目时，是否允许自由选择本项目的子项目 */
  allowLinkedChildSelection?: boolean;
  name: string;
  priceType: PriceType;
  price: Cents | null;
  minPrice: Cents | null;
  maxPrice: Cents | null;
  unit: string;
  description: string;
  note: string;
  /** 项目标签：不同标签提供不同功能（如限时到期自动停用、下移并折叠隐藏） */
  tags?: PriceItemTag[];
  enabled: boolean;
  sort: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface LinkedItemOverride {
  /** 自定义价格类型；未设置表示跟随被关联项目的当前价格 */
  priceType?: PriceType;
  price?: Cents | null;
  minPrice?: Cents | null;
  maxPrice?: Cents | null;
  /** 自定义单位；未设置表示跟随被关联项目的单位 */
  unit?: string;
}

export interface OrderItem {
  id: ID;
  priceItemId: ID | null;
  name: string;
  groupName: string;
  gameName: string;
  quantity: number;
  unit: string;
  referenceType: PriceType;
  referencePrice: Cents | null;
  referenceMinPrice: Cents | null;
  referenceMaxPrice: Cents | null;
  actualUnitPrice: Cents;
  actualPriceFilled: boolean;
  subtotal: Cents;
  subtotalOverridden: boolean;
  note: string;
  /** 完成进度确认：每个项目/子项可单独确认完成并保存凭证图片 */
  completed?: boolean;
  completedAt?: ISODate | null;
  proofImages?: string[];
}

/** 托管类订单的每日完成确认记录 */
export interface HostingDailyLog {
  /** 本地日期 YYYY-MM-DD */
  date: string;
  confirmedAt: ISODate;
  /** 完成凭证图片（压缩后的 data URL） */
  images: string[];
  note?: string;
}

export type OrderStatus = 'pending' | 'done';

export interface Order {
  id: ID;
  customerName: string;
  orderedAt: ISODate;
  gameId: ID | null;
  gameName: string;
  status: OrderStatus;
  completedAt: ISODate | null;
  items: OrderItem[];
  itemsTotal: Cents;
  rushFee: Cents;
  discount: Cents;
  total: Cents;
  totalOverridden: boolean;
  note: string;
  /** 托管类订单（包含「托管」分组项目）的托管天数与起止时间；非托管订单为 null */
  hostingDays?: number | null;
  hostingStartAt?: ISODate | null;
  hostingEndAt?: ISODate | null;
  /** 客户游戏账号与密码（方便完成订单；仅保存在本机并随备份导出） */
  account?: string;
  password?: string;
  /** 托管类订单的每日完成确认记录 */
  hostingLogs?: HostingDailyLog[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AppMeta {
  schemaVersion: 1;
  lastBackupAt: ISODate | null;
  /** 全新安装 / 重置后尚未被用户修改过的种子数据标记，用于首次同步时优先拉取云端数据 */
  pristine?: boolean;
}

export interface AppSettings {
  /** 页面左上角与浏览器标签页显示的项目标题 */
  appTitle: string;
  /** 自定义背景颜色（#RRGGBB）；为空表示使用默认渐变背景 */
  bgColor?: string;
  /** 自定义背景图片（压缩后的 data URL）；设置后优先于背景颜色显示 */
  bgImage?: string;
}

export interface AppData {
  platforms: Platform[];
  messages: Message[];
  games: GameCategory[];
  groups: PriceGroup[];
  items: PriceItem[];
  orders: Order[];
  meta: AppMeta;
  settings: AppSettings;
}

export type OrderItemInput = Omit<OrderItem, 'id'>;

export interface OrderDraft {
  customerName: string;
  orderedAt: ISODate;
  gameId: ID | null;
  gameName: string;
  status: OrderStatus;
  completedAt: ISODate | null;
  items: OrderItem[];
  rushFee: Cents;
  discount: Cents;
  total: Cents;
  totalOverridden: boolean;
  note: string;
  hostingDays?: number | null;
  hostingStartAt?: ISODate | null;
  hostingEndAt?: ISODate | null;
  account?: string;
  password?: string;
}
