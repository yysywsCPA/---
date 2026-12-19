Component({
  data: {
    selected: 0,
    list: [
      { path: '/pages/index/index', text: '首页', icon: 'home', badge: '' },
      { path: '/pages/messages/messages', text: '消息', icon: 'message', badge: '2' },
      { path: '/pages/orders/orders', text: '订单', icon: 'clipboard', badge: '2' },
      { path: '/pages/price/price', text: '价目', icon: 'tag', badge: '' },
      { path: '/pages/me/me', text: '我的', icon: 'user', badge: '' }
    ]
  },
  methods: {
    onTab(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.list[index];
      if (!item || index === this.data.selected) return;
      wx.switchTab({ url: item.path });
    }
  }
});
