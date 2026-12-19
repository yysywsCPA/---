const GAME_CARDS = [
  { key: 'endfield', name: '终末地', meta: '4 组 · 15 项' },
  { key: 'wuthering', name: '鸣潮', meta: '2 组 · 6 项' },
  { key: 'starrail', name: '崩铁', meta: '2 组 · 5 项' }
];

const RAW_GROUPS = [
  {
    key: 'care',
    title: '托管养护',
    collapsed: true,
    kind: '',
    meta: '3 项',
    items: [
      { id: 'putuo', name: '普托', meta: '按月 · 每日清体力', price: '68', unit: '月', free: false },
      { id: 'jingtu', name: '精托', meta: '按月 · 清体力 + 日常 + 周常', price: '128', unit: '月', free: false },
      { id: 'quantuo', name: '全托', meta: '按月 · 含活动与养成规划', price: '248', unit: '月', free: false }
    ]
  },
  {
    key: 'map',
    title: '地图收集',
    collapsed: false,
    kind: 'map',
    parents: [
      {
        id: 'sihaogudi',
        name: '四号谷地',
        kindLabel: '大地图',
        childLabel: '小地图',
        childUnit: '张',
        collapsed: false,
        children: [
          { id: 'map-mine', name: '四号谷地·主矿区', price: '40' },
          { id: 'map-factory', name: '四号谷地·旧厂区', price: '30' },
          { id: 'map-forest', name: '四号谷地·边缘林地', price: '20' }
        ]
      },
      {
        id: 'wuling',
        name: '武陵',
        kindLabel: '大地图',
        childLabel: '小地图',
        childUnit: '张',
        collapsed: false,
        children: [
          { id: 'map-outer', name: '武陵·外城', price: '35' },
          { id: 'map-inner', name: '武陵·内城', price: '25' }
        ]
      }
    ]
  },
  {
    key: 'task',
    title: '任务',
    collapsed: false,
    kind: 'task',
    parents: [
      {
        id: 'main',
        name: '主线任务',
        kindLabel: '任务类型',
        childLabel: '具体任务',
        childUnit: '个',
        collapsed: false,
        children: [
          { id: 'task-main-1', name: '主线·第一章矿脉', price: '25' },
          { id: 'task-main-2', name: '主线·第二章旧城', price: '35' }
        ]
      },
      {
        id: 'side',
        name: '支线任务',
        kindLabel: '任务类型',
        childLabel: '具体任务',
        childUnit: '个',
        collapsed: false,
        children: [
          { id: 'task-side-1', name: '支线·失踪的向导', price: '15' },
          { id: 'task-side-2', name: '支线·矿石样本采集', price: '10' }
        ]
      },
      {
        id: 'char',
        name: '角色任务',
        kindLabel: '任务类型',
        childLabel: '具体任务',
        childUnit: '个',
        collapsed: false,
        children: [
          { id: 'task-char-1', name: '角色·阿达希尔', price: '35' },
          { id: 'task-char-2', name: '角色·佩丽卡', price: '35' }
        ]
      }
    ]
  },
  {
    key: 'base',
    title: '基建',
    collapsed: true,
    kind: '',
    meta: '2 项',
    items: [
      { id: 'blueprint', name: '基建毕业蓝图', meta: '按图 · 需据点升满', price: '', unit: '', free: true }
    ]
  }
];

function cloneGroups() {
  return RAW_GROUPS.map(function (g) {
    const copy = {
      key: g.key,
      title: g.title,
      collapsed: g.collapsed,
      kind: g.kind
    };
    if (g.kind) {
      copy.parents = g.parents.map(function (p) {
        return {
          id: p.id,
          name: p.name,
          kindLabel: p.kindLabel,
          childLabel: p.childLabel,
          childUnit: p.childUnit,
          collapsed: p.collapsed,
          children: p.children.map(function (c) {
            return { id: c.id, name: c.name, price: c.price };
          })
        };
      });
    } else {
      copy.meta = g.meta;
      copy.items = g.items.map(function (it) {
        return { id: it.id, name: it.name, meta: it.meta, price: it.price, unit: it.unit, free: it.free };
      });
    }
    return copy;
  });
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function sumChildren(children) {
  let sum = 0;
  children.forEach(function (c) {
    sum += Math.max(0, parseFloat(c.price) || 0);
  });
  return sum;
}

Page({
  data: {
    gameCards: GAME_CARDS,
    activeGame: 'endfield',
    groups: [],
    focusKey: ''
  },

  onLoad() {
    this.groups = cloneGroups();
    this._uid = 0;
    this.sync();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
  },

  sync() {
    const view = this.groups.map(function (g) {
      if (!g.kind) {
        return {
          key: g.key,
          title: g.title,
          collapsed: g.collapsed,
          kind: '',
          meta: g.meta,
          items: g.items.map(function (it) {
            return { id: it.id, name: it.name, meta: it.meta, price: it.price, unit: it.unit, free: it.free };
          })
        };
      }
      let count = 0;
      const parents = g.parents.map(function (p) {
        count += p.children.length;
        return {
          id: p.id,
          name: p.name,
          kindLabel: p.kindLabel,
          childLabel: p.childLabel,
          childUnit: p.childUnit,
          collapsed: p.collapsed,
          sumText: fmt(sumChildren(p.children)),
          children: p.children.map(function (c) {
            return { id: c.id, name: c.name, price: c.price };
          })
        };
      });
      const meta = g.kind === 'map'
        ? '2 张大地图 · ' + count + ' 个小地图'
        : '3 类任务 · ' + count + ' 个具体任务';
      return {
        key: g.key,
        title: g.title,
        collapsed: g.collapsed,
        kind: g.kind,
        meta: meta,
        parents: parents
      };
    });
    this.setData({ groups: view });
  },

  findGroup(key) {
    let target = null;
    this.groups.forEach(function (g) {
      if (g.key === key) target = g;
    });
    return target;
  },

  findParent(group, parentId) {
    let target = null;
    if (!group || !group.parents) return null;
    group.parents.forEach(function (p) {
      if (p.id === parentId) target = p;
    });
    return target;
  },

  findChild(parent, childId) {
    let target = null;
    if (!parent) return null;
    parent.children.forEach(function (c) {
      if (c.id === childId) target = c;
    });
    return target;
  },

  onGame(e) {
    const ds = e.currentTarget.dataset;
    if (ds.key === this.data.activeGame) return;
    this.selectComponent('#toast').show('切换游戏分类：' + ds.name, 1600);
  },

  editGame() {
    this.selectComponent('#toast').show('编辑游戏分类：终末地', 1600);
  },

  editHint(e) {
    this.selectComponent('#toast').show('编辑提示：' + e.currentTarget.dataset.name, 1600);
  },

  addGroup() {
    this.selectComponent('#toast').show('新增价目分组', 1600);
  },

  toggleGroup(e) {
    const group = this.findGroup(e.currentTarget.dataset.key);
    if (!group) return;
    group.collapsed = !group.collapsed;
    this.sync();
  },

  toggleParent(e) {
    const ds = e.currentTarget.dataset;
    const group = this.findGroup(ds.key);
    const parent = this.findParent(group, ds.id);
    if (!parent) return;
    parent.collapsed = !parent.collapsed;
    this.sync();
  },

  onSubName(e) {
    const ds = e.currentTarget.dataset;
    const child = this.findChild(this.findParent(this.findGroup(ds.key), ds.parent), ds.id);
    if (!child) return;
    child.name = e.detail.value;
    this.sync();
  },

  onSubPrice(e) {
    const ds = e.currentTarget.dataset;
    const child = this.findChild(this.findParent(this.findGroup(ds.key), ds.parent), ds.id);
    if (!child) return;
    child.price = e.detail.value;
    this.sync();
  },

  onSubFocus(e) {
    const ds = e.currentTarget.dataset;
    this.setData({ focusKey: ds.key + '|' + ds.parent + '|' + ds.id });
  },

  onSubBlur() {
    if (this.data.focusKey) this.setData({ focusKey: '' });
  },

  delSub(e) {
    const ds = e.currentTarget.dataset;
    const parent = this.findParent(this.findGroup(ds.key), ds.parent);
    if (!parent) return;
    let index = -1;
    parent.children.forEach(function (c, i) {
      if (c.id === ds.id) index = i;
    });
    if (index < 0) return;
    const label = (parent.children[index].name || '').trim() || '子项';
    parent.children.splice(index, 1);
    this.sync();
    this.selectComponent('#toast').show('已删除「' + label + '」，合计已更新', 1600);
  },

  addSub(e) {
    const ds = e.currentTarget.dataset;
    const group = this.findGroup(ds.key);
    const parent = this.findParent(group, ds.parent);
    if (!parent) return;
    const isMap = group.kind === 'map';
    const label = isMap ? '小地图' : '具体任务';
    this._uid += 1;
    parent.children.push({
      id: 'sub-' + this._uid,
      name: isMap ? '新小地图' : '新具体任务',
      price: '0'
    });
    this.sync();
    this.selectComponent('#toast').show('已添加' + label + '，填写名称与价格', 1600);
  }
});
