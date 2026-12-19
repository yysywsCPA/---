const TAB_PAGES = [
  '/pages/index/index',
  '/pages/messages/messages',
  '/pages/orders/orders',
  '/pages/price/price',
  '/pages/me/me'
];

Component({
  options: {
    styleIsolation: 'isolated'
  },
  properties: {
    title: { type: String, value: '' },
    brand: { type: String, value: '' },
    back: { type: Boolean, value: false },
    fallback: { type: String, value: '/pages/orders/orders' }
  },
  data: {
    statusBarHeight: 20,
    navHeight: 44,
    rightPad: 101,
    totalHeight: 64
  },
  lifetimes: {
    attached() {
      this.measure();
    }
  },
  methods: {
    measure() {
      let info = { statusBarHeight: 20, windowWidth: 375 };
      try {
        info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      } catch (e) {
        // 保留默认值
      }
      const statusBarHeight = info.statusBarHeight || 20;
      let navHeight = 44;
      let rightPad = 101;
      try {
        const rect = wx.getMenuButtonBoundingClientRect();
        if (rect && rect.height) {
          const gap = Math.max(4, rect.top - statusBarHeight);
          navHeight = rect.height + gap * 2;
          rightPad = (info.windowWidth || 375) - rect.left + 8;
        }
      } catch (e) {
        // 保留默认值
      }
      this.setData({
        statusBarHeight,
        navHeight,
        rightPad,
        totalHeight: statusBarHeight + navHeight
      });
    },
    onBack() {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack();
        return;
      }
      const url = this.data.fallback;
      if (TAB_PAGES.indexOf(url) >= 0) {
        wx.switchTab({ url });
      } else {
        wx.redirectTo({ url });
      }
    }
  }
});
