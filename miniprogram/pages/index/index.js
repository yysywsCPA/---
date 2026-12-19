Page({
  data: {
    bars: [
      { label: '一', h: 56, today: false },
      { label: '二', h: 46, today: false },
      { label: '三', h: 82, today: false },
      { label: '四', h: 67, today: false },
      { label: '五', h: 100, today: false },
      { label: '六', h: 97, today: true },
      { label: '日', h: 0, today: false }
    ],
    pendingOrders: [
      {
        id: 'wf',
        name: '晚风',
        avatar: '晚',
        avatarTone: 'lime',
        title: '晚风 · 精托 + 主线',
        sub: '终末地 · 今天 14:20',
        price: '188.00',
        done: false
      },
      {
        id: 'xl',
        name: '小鹿',
        avatar: '小',
        avatarTone: 'amber',
        title: '小鹿 · 四号谷地全收集',
        sub: '终末地 · 昨天 21:10',
        price: '90.00',
        done: false
      }
    ],
    messages: [
      {
        id: 'm1',
        dot: 'xianyu',
        sender: '晚风',
        unread: true,
        todo: true,
        text: '闲鱼 · 终末地精托还接吗？今晚能开始吗？',
        time: '14:18'
      },
      {
        id: 'm2',
        dot: 'bili',
        sender: '阿彻',
        unread: false,
        todo: true,
        text: 'B站 · 问鸣潮声骸代刷，想刷两套',
        time: '12:40'
      }
    ]
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
  },

  completeOrder(e) {
    const index = Number(e.currentTarget.dataset.index);
    const item = this.data.pendingOrders[index];
    if (!item || item.done) return;
    const patch = {};
    patch['pendingOrders[' + index + '].done'] = true;
    this.setData(patch);
    this.selectComponent('#toast').show('已完成「' + item.name + '」的订单，计入今日收入', 1800);
  },

  goOrders() {
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  goMessages() {
    wx.switchTab({ url: '/pages/messages/messages' });
  },

  goOrderDetail() {
    wx.navigateTo({ url: '/pages/order-detail/order-detail' });
  }
});
