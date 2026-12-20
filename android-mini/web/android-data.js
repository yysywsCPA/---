/* 代肝台 · 安卓端数据层（订单 / 收入 / 日后价目数据）——设计目录只读，本文件仅在安卓端注入 */
(function () {
  var STORE_KEY = 'daigan.android.v1';

  var GAMES = [
    { key: 'endfield', name: '终末地' },
    { key: 'wuthering', name: '鸣潮' },
    { key: 'starrail', name: '崩铁' }
  ];

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function addDays(date, n) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
  }

  function isoAt(base, daysAgo, h, m) {
    var d = addDays(base, -daysAgo);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  }

  function dayKey(input) {
    var d = input instanceof Date ? input : new Date(input);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function moneyPlain(cents) {
    var value = Math.round(Number(cents) || 0);
    return (value / 100).toFixed(2);
  }

  function moneyText(cents) {
    var sign = cents < 0 ? '-' : '';
    var value = Math.abs(Math.round(Number(cents) || 0));
    var whole = Math.floor(value / 100);
    var frac = pad2(value % 100);
    var grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + '¥' + grouped + '.' + frac;
  }

  function moneyParts(cents) {
    var value = Math.max(0, Math.round(Number(cents) || 0));
    var whole = Math.floor(value / 100);
    return {
      whole: String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
      frac: '.' + pad2(value % 100)
    };
  }

  function esc(value) {
    return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) {
      // 忽略存储失败（隐私模式等）
    }
  }

  function updateStore(mutator) {
    var store = loadStore();
    mutator(store);
    saveStore(store);
    return store;
  }

  function ensureCleared(store) {
    if (!store.dataCleared || typeof store.dataCleared !== 'object') store.dataCleared = {};
    return store.dataCleared;
  }

  /* ==================== 订单种子与读写 ==================== */
  function seedOrders(nowDate) {
    var now = nowDate || new Date();
    return [
      {
        id: 'wf',
        customer: '晚风',
        avatar: '晚',
        avatarTone: 'lime',
        gameKey: 'endfield',
        gameName: '终末地',
        status: 'pending',
        orderedAt: isoAt(now, 0, 14, 20),
        completedAt: null,
        items: [
          { name: '精托', qty: 1, unit: '月', unitPrice: 12800, amount: 12800 },
          { name: '主线任务', qty: 1, unit: '进程', unitPrice: 6000, amount: 6000 }
        ],
        itemsTotal: 18800,
        rushFee: 0,
        discount: 0,
        total: 18800,
        note: '今晚 10 点前清完体力，主线做到第二章开头。'
      },
      {
        id: 'xl',
        customer: '小鹿',
        avatar: '小',
        avatarTone: 'amber',
        gameKey: 'endfield',
        gameName: '终末地',
        status: 'pending',
        orderedAt: isoAt(now, 1, 21, 10),
        completedAt: null,
        items: [{ name: '四号谷地全收集', qty: 1, unit: '次', unitPrice: 9000, amount: 9000 }],
        itemsTotal: 9000,
        rushFee: 0,
        discount: 0,
        total: 9000,
        note: ''
      },
      {
        id: 'kiko',
        customer: 'Kiko',
        avatar: 'K',
        avatarTone: 'blue',
        gameKey: 'wuthering',
        gameName: '鸣潮',
        status: 'done',
        orderedAt: isoAt(now, 0, 11, 42),
        completedAt: isoAt(now, 0, 12, 10),
        items: [{ name: '声骸刷取', qty: 2, unit: '套', unitPrice: 6000, amount: 12000 }],
        itemsTotal: 12000,
        rushFee: 0,
        discount: 0,
        total: 12000,
        note: ''
      },
      {
        id: 'ache',
        customer: '阿彻',
        avatar: '阿',
        avatarTone: 'pink',
        gameKey: 'endfield',
        gameName: '终末地',
        status: 'done',
        orderedAt: isoAt(now, 0, 9, 20),
        completedAt: isoAt(now, 0, 9, 50),
        items: [{ name: '角色任务', qty: 2, unit: '个', unitPrice: 3500, amount: 7000 }],
        itemsTotal: 7000,
        rushFee: 0,
        discount: 0,
        total: 7000,
        note: ''
      }
    ];
  }

  function cloneOrders(list) {
    return (list || []).map(function (o) {
      var copy = {};
      Object.keys(o).forEach(function (k) { copy[k] = o[k]; });
      copy.items = (o.items || []).map(function (it) {
        var c = {};
        Object.keys(it).forEach(function (k) { c[k] = it[k]; });
        return c;
      });
      return copy;
    });
  }

  function ordersAreCleared(store) {
    var c = (store && store.dataCleared) || {};
    var list = store && Array.isArray(store.orders) ? store.orders : [];
    return !!c.orders && list.length === 0;
  }

  function getOrders(store) {
    var s = store || loadStore();
    if (Array.isArray(s.orders)) return cloneOrders(s.orders);
    var c = (s.dataCleared) || {};
    if (c.orders) return [];
    return seedOrders();
  }

  function writeOrders(store, list) {
    store.orders = cloneOrders(list);
    var c = ensureCleared(store);
    c.orders = false;
  }

  function findOrder(orders, id) {
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].id === id) return orders[i];
    }
    return null;
  }

  function clearOrders(store) {
    store.orders = [];
    ensureCleared(store).orders = true;
  }

  function resetOrders(store) {
    delete store.orders;
    ensureCleared(store).orders = false;
  }

  function completeOrder(store, id, nowDate) {
    var list = getOrders(store);
    var order = findOrder(list, id);
    if (!order || order.status === 'done') return null;
    order.status = 'done';
    order.completedAt = (nowDate || new Date()).toISOString();
    writeOrders(store, list);
    return order;
  }

  function deleteOrder(store, id) {
    var list = getOrders(store);
    var next = list.filter(function (o) { return o.id !== id; });
    if (next.length === list.length) return false;
    writeOrders(store, next);
    return true;
  }

  function addOrder(store, order) {
    var list = getOrders(store);
    list.push(order);
    writeOrders(store, list);
    return order;
  }

  /* ==================== 订单统计与时间显示 ==================== */
  function orderStats(orders, nowDate) {
    var now = nowDate || new Date();
    var todayKey = dayKey(now);
    var total = orders.length;
    var pending = 0;
    var done = 0;
    var todayDone = 0;
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      if (o.status === 'done') {
        done++;
        if (o.completedAt && dayKey(o.completedAt) === todayKey) todayDone++;
      } else {
        pending++;
      }
    }
    return { total: total, pending: pending, done: done, todayDone: todayDone };
  }

  function gameCounts(orders, gameKey) {
    var total = 0;
    var pending = 0;
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      var match = gameKey === null ? !o.gameKey : o.gameKey === gameKey;
      if (!match) continue;
      total++;
      if (o.status !== 'done') pending++;
    }
    return { total: total, pending: pending };
  }

  function formatOrderTime(iso, nowDate) {
    var now = nowDate || new Date();
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var time = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    var k = dayKey(d);
    if (k === dayKey(now)) return '今天 ' + time;
    if (k === dayKey(addDays(now, -1))) return '昨天 ' + time;
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + time;
  }

  function formatDetailTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatClock(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function orderTitle(order) {
    var names = (order.items || []).map(function (it) { return it.name; }).join(' + ');
    return order.customer + (names ? ' · ' + names : '');
  }

  /* ==================== 收入统计（按完成日期） ==================== */
  function computeRevenue(orders, nowDate) {
    var now = nowDate || new Date();
    var todayKey = dayKey(now);
    var yesterdayKey = dayKey(addDays(now, -1));
    var weekStartKey = dayKey(addDays(now, -(now.getDay() + 6) % 7));
    var monthPrefix = now.getFullYear() + '-' + pad2(now.getMonth() + 1);
    var today = 0;
    var yesterday = 0;
    var week = 0;
    var month = 0;
    var todayCount = 0;
    var byDay = {};
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      if (o.status !== 'done' || !o.completedAt) continue;
      var k = dayKey(o.completedAt);
      if (!k) continue;
      byDay[k] = (byDay[k] || 0) + o.total;
      if (k === todayKey) {
        today += o.total;
        todayCount++;
      }
      if (k === yesterdayKey) yesterday += o.total;
      if (k >= weekStartKey && k <= todayKey) week += o.total;
      if (k.slice(0, 7) === monthPrefix) month += o.total;
    }
    var bars = [];
    var max = 0;
    var labels = '日一二三四五六';
    for (var d = 6; d >= 0; d--) {
      var day = addDays(now, -d);
      var key = dayKey(day);
      var rev = byDay[key] || 0;
      if (rev > max) max = rev;
      bars.push({ key: key, label: labels.charAt(day.getDay()), revenue: rev, today: d === 0, height: 0 });
    }
    for (var b = 0; b < bars.length; b++) {
      bars[b].height = bars[b].revenue > 0 ? Math.max(4, Math.round((bars[b].revenue / max) * 100)) : 0;
    }
    var delta = null;
    if (today > 0 || yesterday > 0) {
      if (yesterday > 0) {
        var pct = Math.round(((today - yesterday) / yesterday) * 100);
        delta = pct > 0 ? '↑ ' + pct + '% 较昨日' : pct < 0 ? '↓ ' + Math.abs(pct) + '% 较昨日' : '与昨日持平';
      } else {
        delta = '↑ 100% 较昨日';
      }
    }
    return {
      today: today,
      yesterday: yesterday,
      week: week,
      month: month,
      todayCount: todayCount,
      delta: delta,
      bars: bars
    };
  }

  window.DaiganData = {
    STORE_KEY: STORE_KEY,
    GAMES: GAMES,
    pad2: pad2,
    addDays: addDays,
    dayKey: dayKey,
    moneyPlain: moneyPlain,
    moneyText: moneyText,
    moneyParts: moneyParts,
    esc: esc,
    loadStore: loadStore,
    saveStore: saveStore,
    updateStore: updateStore,
    ensureCleared: ensureCleared,
    seedOrders: seedOrders,
    getOrders: getOrders,
    ordersAreCleared: ordersAreCleared,
    writeOrders: writeOrders,
    findOrder: findOrder,
    clearOrders: clearOrders,
    resetOrders: resetOrders,
    completeOrder: completeOrder,
    deleteOrder: deleteOrder,
    addOrder: addOrder,
    orderStats: orderStats,
    gameCounts: gameCounts,
    formatOrderTime: formatOrderTime,
    formatDetailTime: formatDetailTime,
    formatClock: formatClock,
    orderTitle: orderTitle,
    computeRevenue: computeRevenue
  };
})();
