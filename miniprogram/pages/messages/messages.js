const RAW_GROUPS = [
  {
    key: 'xianyu',
    title: '闲鱼',
    badge: '闲',
    collapsed: false,
    items: [
      {
        id: 'x1',
        sender: '晚风',
        time: '14:18',
        text: '问一下终末地精托还接吗？今晚能开始吗？',
        unread: true,
        todo: true,
        readDisabled: false,
        todoDisabled: false
      },
      {
        id: 'x2',
        sender: '小鹿',
        time: '13:52',
        text: '四号谷地全收集下单了，麻烦尽快上号～',
        unread: true,
        todo: true,
        readDisabled: false,
        todoDisabled: false
      }
    ]
  },
  {
    key: 'bili',
    title: 'B站',
    badge: 'B',
    collapsed: false,
    items: [
      {
        id: 'b1',
        sender: '阿彻',
        time: '12:40',
        text: '私信问鸣潮声骸代刷价格，想刷两套。',
        unread: false,
        todo: true,
        readDisabled: false,
        todoDisabled: false
      },
      {
        id: 'b2',
        sender: '路人甲',
        time: '11:05',
        text: '预约下周三的终末地支线，先帮我留个位置。',
        unread: false,
        todo: false,
        readDisabled: false,
        todoDisabled: false
      }
    ]
  },
  {
    key: 'heybox',
    title: '小黑盒',
    badge: '盒',
    collapsed: true,
    items: [
      {
        id: 'h1',
        sender: 'Kiko',
        time: '09:30',
        text: '订单已完成，体验很好，下次还来！',
        unread: false,
        todo: false,
        readDisabled: false,
        todoDisabled: false
      }
    ]
  }
];

const CHIP_DEFS = [
  { key: 'all', label: '全部' },
  { key: 'unread', label: '未读' },
  { key: 'todo', label: '待处理' },
  { key: 'xianyu', label: '闲鱼', dot: 'xianyu' },
  { key: 'bili', label: 'B站', dot: 'bili' },
  { key: 'heybox', label: '小黑盒', dot: 'heybox' }
];

function cloneGroups() {
  return RAW_GROUPS.map(function (g) {
    return {
      key: g.key,
      title: g.title,
      badge: g.badge,
      collapsed: g.collapsed,
      items: g.items.map(function (m) {
        return {
          id: m.id,
          sender: m.sender,
          time: m.time,
          text: m.text,
          unread: m.unread,
          todo: m.todo,
          readDisabled: m.readDisabled,
          todoDisabled: m.todoDisabled
        };
      })
    };
  });
}

function matches(msg, groupKey, filter) {
  if (filter === 'all') return true;
  if (filter === 'unread') return msg.unread;
  if (filter === 'todo') return msg.todo;
  return groupKey === filter;
}

function toViewItem(msg) {
  return {
    id: msg.id,
    sender: msg.sender,
    time: msg.time,
    text: msg.text,
    unread: msg.unread,
    tagTodo: msg.todo,
    tagDone: !msg.todo,
    showRead: msg.unread || msg.readDisabled,
    readDisabled: msg.readDisabled,
    readLabel: msg.readDisabled ? '已读' : '标已读',
    showTodo: msg.todo || msg.todoDisabled,
    todoDisabled: msg.todoDisabled,
    todoLabel: msg.todoDisabled ? '已处理' : '标已处理'
  };
}

Page({
  data: {
    keyword: '',
    filter: 'all',
    chips: [],
    groups: [],
    empty: false
  },

  onLoad() {
    this.groups = cloneGroups();
    this.refresh();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
  },

  refresh() {
    const filter = this.data.filter;
    const groups = this.groups;

    const all = [];
    groups.forEach(function (g) {
      g.items.forEach(function (m) {
        all.push(m);
      });
    });

    const chips = CHIP_DEFS.map(function (def) {
      let count = 0;
      if (def.key === 'all') count = all.length;
      else if (def.key === 'unread') count = all.filter(function (m) { return m.unread; }).length;
      else if (def.key === 'todo') count = all.filter(function (m) { return m.todo; }).length;
      else {
        groups.forEach(function (g) {
          if (g.key === def.key) count = g.items.length;
        });
      }
      return { key: def.key, label: def.label, dot: def.dot || '', count: count };
    });

    const viewGroups = [];
    let visibleCount = 0;
    groups.forEach(function (g) {
      const items = g.items.filter(function (m) {
        return matches(m, g.key, filter);
      });
      if (!items.length) return;
      visibleCount += items.length;
      viewGroups.push({
        key: g.key,
        title: g.title,
        badge: g.badge,
        collapsed: g.collapsed,
        total: g.items.length,
        unread: g.items.filter(function (m) { return m.unread; }).length,
        todo: g.items.filter(function (m) { return m.todo; }).length,
        items: items.map(toViewItem)
      });
    });

    this.setData({
      chips: chips,
      groups: viewGroups,
      empty: visibleCount === 0
    });
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value });
  },

  onChip(e) {
    const filter = e.currentTarget.dataset.filter;
    if (!filter || filter === this.data.filter) return;
    this.setData({ filter: filter });
    this.refresh();
  },

  onToggleGroup(e) {
    const key = e.currentTarget.dataset.key;
    this.groups.forEach(function (g) {
      if (g.key === key) g.collapsed = !g.collapsed;
    });
    this.refresh();
  },

  findItem(groupKey, id) {
    let target = null;
    this.groups.forEach(function (g) {
      if (g.key !== groupKey) return;
      g.items.forEach(function (m) {
        if (m.id === id) target = m;
      });
    });
    return target;
  },

  onMarkRead(e) {
    const ds = e.currentTarget.dataset;
    const msg = this.findItem(ds.group, ds.id);
    if (!msg || msg.readDisabled || !msg.unread) return;
    msg.unread = false;
    msg.readDisabled = true;
    this.refresh();
    this.selectComponent('#toast').show('已标为已读', 1600);
  },

  onMarkTodo(e) {
    const ds = e.currentTarget.dataset;
    const msg = this.findItem(ds.group, ds.id);
    if (!msg || msg.todoDisabled || !msg.todo) return;
    msg.todo = false;
    msg.todoDisabled = true;
    this.refresh();
    this.selectComponent('#toast').show('已标为已处理', 1600);
  },

  onOpenPlatform(e) {
    const title = e.currentTarget.dataset.title || '';
    this.selectComponent('#toast').show('在' + title + '打开原平台', 1600);
  },

  onEntry() {
    this.selectComponent('#toast').show('打开手动录入：粘贴客户消息即可归档', 1600);
  }
});
