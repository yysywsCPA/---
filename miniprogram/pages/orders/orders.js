const GAME_CARDS = [
  { key: 'all', name: '全部订单', meta: '8 单 · 2 待完成' },
  { key: 'endfield', name: '终末地', meta: '4 单 · 2 待完成' },
  { key: 'wuthering', name: '鸣潮', meta: '3 单 · 1 待完成' },
  { key: 'none', name: '未分类', meta: '1 单 · 待处理' }
];

const TABS = [
  { key: 'all', label: '全部 8' },
  { key: 'pending', label: '待完成 2' },
  { key: 'done', label: '已完成 6' }
];

const RAW_ORDERS = [
  {
    id: 'wf',
    name: '晚风',
    avatar: '晚',
    avatarTone: 'lime',
    time: '今天 14:20',
    game: 'endfield',
    gameName: '终末地',
    status: 'pending',
    finished: false,
    items: [
      { name: '精托', qty: '× 1 月', amt: '¥128.00' },
      { name: '主线任务', qty: '× 1 进程', amt: '¥60.00' }
    ],
    total: '188.00'
  },
  {
    id: 'xl',
    name: '小鹿',
    avatar: '小',
    avatarTone: 'amber',
    time: '昨天 21:10',
    game: 'endfield',
    gameName: '终末地',
    status: 'pending',
    finished: false,
    items: [{ name: '四号谷地全收集', qty: '× 1 次', amt: '¥90.00' }],
    total: '90.00'
  },
  {
    id: 'kiko',
    name: 'Kiko',
    avatar: 'K',
    avatarTone: 'blue',
    time: '今天 11:42',
    game: 'wuthering',
    gameName: '鸣潮',
    status: 'done',
    finished: false,
    items: [{ name: '声骸刷取', qty: '× 2 套', amt: '¥120.00' }],
    total: '120.00'
  },
  {
    id: 'ache',
    name: '阿彻',
    avatar: '阿',
    avatarTone: 'pink',
    time: '今天 09:20',
    game: 'endfield',
    gameName: '终末地',
    status: 'done',
    finished: false,
    items: [{ name: '角色任务', qty: '× 2 个', amt: '¥70.00' }],
    total: '70.00'
  }
];

function cloneOrders() {
  return RAW_ORDERS.map(function (o) {
    return {
      id: o.id,
      name: o.name,
      avatar: o.avatar,
      avatarTone: o.avatarTone,
      time: o.time,
      game: o.game,
      gameName: o.gameName,
      status: o.status,
      finished: o.finished,
      items: o.items.map(function (it) {
        return { name: it.name, qty: it.qty, amt: it.amt };
      }),
      total: o.total
    };
  });
}

Page({
  data: {
    gameCards: GAME_CARDS,
    tabs: TABS,
    activeGame: 'all',
    activeStatus: 'all',
    visibleOrders: [],
    empty: false
  },

  onLoad() {
    this.orders = cloneOrders();
    this.refresh();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
  },

  refresh() {
    const game = this.data.activeGame;
    const status = this.data.activeStatus;
    const list = this.orders
      .filter(function (o) {
        const gameOk = game === 'all' || o.game === game;
        const statusOk = status === 'all' || o.status === status;
        return gameOk && statusOk;
      })
      .map(function (o) {
        return {
          id: o.id,
          name: o.name,
          avatar: o.avatar,
          avatarTone: o.avatarTone,
          time: o.time,
          gameName: o.gameName,
          status: o.status,
          statusText: o.status === 'done' ? '已完成' : '待完成',
          finished: o.finished,
          items: o.items,
          total: o.total
        };
      });
    this.setData({ visibleOrders: list, empty: list.length === 0 });
  },

  onGame(e) {
    const key = e.currentTarget.dataset.game;
    if (!key || key === this.data.activeGame) return;
    this.setData({ activeGame: key });
    this.refresh();
  },

  onStatus(e) {
    const key = e.currentTarget.dataset.status;
    if (!key || key === this.data.activeStatus) return;
    this.setData({ activeStatus: key });
    this.refresh();
  },

  findOrder(id) {
    let target = null;
    this.orders.forEach(function (o) {
      if (o.id === id) target = o;
    });
    return target;
  },

  copySummary() {
    this.selectComponent('#toast').show('已复制订单摘要，可直接发给客户', 1700);
  },

  finishOrder(e) {
    const id = e.currentTarget.dataset.id;
    const order = this.findOrder(id);
    if (!order || order.status === 'done') return;
    order.status = 'done';
    order.finished = true;
    this.refresh();
    this.selectComponent('#toast').show('已完成「' + order.name + '」的订单，计入今日收入', 1700);
  },

  goDetail() {
    wx.navigateTo({ url: '/pages/order-detail/order-detail' });
  },

  goNew() {
    wx.navigateTo({ url: '/pages/order-new/order-new' });
  }
});
