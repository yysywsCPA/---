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

  // 解析缓存：避免每次读取都重新 JSON.parse 整个本地数据（订单 / 凭证图片较大时明显卡顿）
  var _storeCache = { raw: null, value: null };
  var _saveTimer = null;
  var _dirty = false;

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (_storeCache.value && raw === _storeCache.raw) return _storeCache.value;
      var obj = raw ? JSON.parse(raw) : {};
      if (!obj || typeof obj !== 'object') obj = {};
      _storeCache.raw = raw;
      _storeCache.value = obj;
      return obj;
    } catch (e) {
      return {};
    }
  }

  function saveStore(store) {
    try {
      var raw = JSON.stringify(store);
      localStorage.setItem(STORE_KEY, raw);
      _storeCache.raw = raw;
      _storeCache.value = store;
    } catch (e) {
      // 忽略存储失败（隐私模式等）
    }
  }

  function flushStore() {
    if (_saveTimer) {
      clearTimeout(_saveTimer);
      _saveTimer = null;
    }
    if (!_dirty) return;
    _dirty = false;
    if (_storeCache.value) saveStore(_storeCache.value);
  }

  /** 价目表连续输入时先写入内存缓存并合并保存，避免每次按键都序列化整个本地数据。 */
  function savePriceDataSoon(data) {
    var store = loadStore();
    writePriceData(store, data);
    store.dataUpdatedAt = new Date().toISOString();
    _dirty = true;
    if (_saveTimer) clearTimeout(_saveTimer);
    _saveTimer = setTimeout(function () {
      _saveTimer = null;
      flushStore();
    }, 180);
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', flushStore);
    window.addEventListener('beforeunload', flushStore);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') flushStore();
      });
      document.addEventListener('change', flushStore);
    }
  }

  function updateStore(mutator) {
    var store = loadStore();
    mutator(store);
    // 记录本机业务数据的最近修改时间，云端同步据此判断哪一端更新
    store.dataUpdatedAt = new Date().toISOString();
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
          { name: '精托', groupName: '托管', qty: 1, unit: '月', unitPrice: 12800, amount: 12800 },
          { name: '主线任务', groupName: '任务', qty: 1, unit: '进程', unitPrice: 6000, amount: 6000 }
        ],
        itemsTotal: 18800,
        rushFee: 0,
        discount: 0,
        total: 18800,
        note: '今晚 10 点前清完体力，主线做到第二章开头。',
        hostingDays: 30,
        hostingStartAt: startOfDayIso(now),
        hostingEndAt: addDaysIso(startOfDayIso(now), 30),
        account: 'wanfeng_01',
        password: 'wf2026'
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
        items: [{ name: '四号谷地全收集', groupName: '地图收集', qty: 1, unit: '次', unitPrice: 9000, amount: 9000 }],
        itemsTotal: 9000,
        rushFee: 0,
        discount: 0,
        total: 9000,
        note: '',
        account: 'xiaolu_88',
        password: 'xl2026'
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
        items: [{ name: '声骸刷取', groupName: '常驻活动', qty: 2, unit: '套', unitPrice: 6000, amount: 12000 }],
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
        items: [{ name: '角色任务', groupName: '任务', qty: 2, unit: '个', unitPrice: 3500, amount: 7000 }],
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
    // 订单完成后自动清除客户账号与密码，避免凭据长期留在本机/备份中
    order.account = '';
    order.password = '';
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

  /* ==================== 订单任务完成进度 / 完成凭证 / 每日托管确认 ==================== */
  var MAX_PROOF_IMAGES = 4;

  function ensureItemProgress(item) {
    if (typeof item.completed !== 'boolean') item.completed = false;
    if (typeof item.completedAt === 'undefined') item.completedAt = null;
    if (!Array.isArray(item.proofImages)) item.proofImages = [];
    return item;
  }

  function todayKey(nowDate) {
    return dayKey(nowDate || new Date());
  }

  function cleanProofImages(images) {
    return (images || []).filter(function (u) { return typeof u === 'string' && u.indexOf('data:image/') === 0; });
  }

  function setItemCompleted(store, orderId, index, completed) {
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order || !order.items || !order.items[index]) return null;
    var item = ensureItemProgress(order.items[index]);
    item.completed = !!completed;
    item.completedAt = completed ? new Date().toISOString() : null;
    writeOrders(store, list);
    return order;
  }

  function addItemProofImages(store, orderId, index, images) {
    var clean = cleanProofImages(images);
    if (!clean.length) return { ok: false, error: '没有有效的图片凭证' };
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order || !order.items || !order.items[index]) return { ok: false, error: '订单项目不存在' };
    var item = ensureItemProgress(order.items[index]);
    if (item.proofImages.length + clean.length > MAX_PROOF_IMAGES) {
      return { ok: false, error: '每个项目最多保存 ' + MAX_PROOF_IMAGES + ' 张完成凭证' };
    }
    item.proofImages = item.proofImages.concat(clean);
    writeOrders(store, list);
    return { ok: true, count: item.proofImages.length };
  }

  function removeItemProofImage(store, orderId, index, imgIndex) {
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order || !order.items || !order.items[index]) return false;
    var item = ensureItemProgress(order.items[index]);
    item.proofImages = item.proofImages.filter(function (_, i) { return i !== imgIndex; });
    writeOrders(store, list);
    return true;
  }

  function getHostingLogs(order) {
    if (!Array.isArray(order.hostingLogs)) order.hostingLogs = [];
    return order.hostingLogs;
  }

  function confirmHostingDay(store, orderId, date, images) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, error: '日期格式无效' };
    var clean = cleanProofImages(images);
    if (clean.length > MAX_PROOF_IMAGES) return { ok: false, error: '每天最多保存 ' + MAX_PROOF_IMAGES + ' 张完成凭证' };
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order) return { ok: false, error: '订单不存在' };
    if (!isHostingOrder(order)) return { ok: false, error: '非托管订单不支持每日托管确认' };
    var logs = getHostingLogs(order);
    for (var i = 0; i < logs.length; i++) {
      if (logs[i].date === date) return { ok: false, error: '当天托管任务已确认完成' };
    }
    logs.push({ date: date, confirmedAt: new Date().toISOString(), images: clean });
    logs.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    writeOrders(store, list);
    return { ok: true };
  }

  function removeHostingDayConfirmation(store, orderId, date) {
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order) return false;
    var logs = getHostingLogs(order);
    var next = logs.filter(function (l) { return l.date !== date; });
    if (next.length === logs.length) return false;
    order.hostingLogs = next;
    writeOrders(store, list);
    return true;
  }

  function addHostingDayProofImages(store, orderId, date, images) {
    var clean = cleanProofImages(images);
    if (!clean.length) return { ok: false, error: '没有有效的图片凭证' };
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order) return { ok: false, error: '订单不存在' };
    var logs = getHostingLogs(order);
    var log = null;
    for (var i = 0; i < logs.length; i++) {
      if (logs[i].date === date) { log = logs[i]; break; }
    }
    if (!log) return { ok: false, error: '请先确认当日托管完成' };
    if (!Array.isArray(log.images)) log.images = [];
    if (log.images.length + clean.length > MAX_PROOF_IMAGES) {
      return { ok: false, error: '每天最多保存 ' + MAX_PROOF_IMAGES + ' 张完成凭证' };
    }
    log.images = log.images.concat(clean);
    writeOrders(store, list);
    return { ok: true, count: log.images.length };
  }

  function removeHostingDayProofImage(store, orderId, date, imgIndex) {
    var list = getOrders(store);
    var order = findOrder(list, orderId);
    if (!order) return false;
    var logs = getHostingLogs(order);
    var log = null;
    for (var i = 0; i < logs.length; i++) {
      if (logs[i].date === date) { log = logs[i]; break; }
    }
    if (!log || !Array.isArray(log.images)) return false;
    log.images = log.images.filter(function (_, i) { return i !== imgIndex; });
    writeOrders(store, list);
    return true;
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

  /* ==================== 价目表数据（按游戏分类） ==================== */
  function emptyPriceData() {
    return { endfield: [], wuthering: [], starrail: [] };
  }

  function seedPriceData() {
    return {
      endfield: [
        {
          id: 'care',
          title: '托管养护',
          collapsed: true,
          kind: '',
          items: [
            { id: 'putuo', name: '普托', meta: '按月 · 每日清体力', price: '68', unit: '月', unitDefault: '月', free: false },
            { id: 'jingtu', name: '精托', meta: '按月 · 清体力 + 日常 + 周常', price: '128', unit: '月', unitDefault: '月', free: false },
            { id: 'quantuo', name: '全托', meta: '按月 · 含活动与养成规划', price: '248', unit: '月', unitDefault: '月', free: false }
          ]
        },
        {
          id: 'map',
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
                { id: 'map-mine', name: '四号谷地·主矿区', price: '40', unit: '张' },
                { id: 'map-factory', name: '四号谷地·旧厂区', price: '30', unit: '张' },
                { id: 'map-forest', name: '四号谷地·边缘林地', price: '20', unit: '张' }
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
                { id: 'map-outer', name: '武陵·外城', price: '35', unit: '张' },
                { id: 'map-inner', name: '武陵·内城', price: '25', unit: '张' }
              ]
            }
          ]
        },
        {
          id: 'task',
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
                { id: 'task-main-1', name: '主线·第一章矿脉', price: '25', unit: '个' },
                { id: 'task-main-2', name: '主线·第二章旧城', price: '35', unit: '个' }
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
                { id: 'task-side-1', name: '支线·失踪的向导', price: '15', unit: '个' },
                { id: 'task-side-2', name: '支线·矿石样本采集', price: '10', unit: '个' }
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
                { id: 'task-char-1', name: '角色·阿达希尔', price: '35', unit: '个' },
                { id: 'task-char-2', name: '角色·佩丽卡', price: '35', unit: '个' }
              ]
            }
          ]
        },
        {
          id: 'base',
          title: '基建',
          collapsed: true,
          kind: '',
          items: [
            { id: 'blueprint', name: '基建毕业蓝图', meta: '按图 · 需据点升满', price: '', unit: '', unitDefault: '', free: true }
          ]
        }
      ],
      wuthering: [],
      starrail: []
    };
  }

  function normalizePriceData(raw) {
    var out = emptyPriceData();
    if (!raw || typeof raw !== 'object') return out;
    GAMES.forEach(function (g) {
      if (Array.isArray(raw[g.key])) out[g.key] = raw[g.key];
    });
    return out;
  }

  function getPriceData(store) {
    var s = store || loadStore();
    if (s.priceData && typeof s.priceData === 'object') return normalizePriceData(s.priceData);
    var c = s.dataCleared || {};
    if (c.price) return emptyPriceData();
    return seedPriceData();
  }

  function writePriceData(store, data) {
    store.priceData = normalizePriceData(data);
    ensureCleared(store).price = false;
  }

  function priceDataCleared(store, priceData) {
    var c = (store && store.dataCleared) || {};
    var data = priceData || getPriceData(store);
    var total = 0;
    GAMES.forEach(function (g) { total += (data[g.key] || []).length; });
    return !!c.price && total === 0;
  }

  function gameByKey(key) {
    for (var i = 0; i < GAMES.length; i++) {
      if (GAMES[i].key === key) return GAMES[i];
    }
    return GAMES[0];
  }

  function countGroupItems(group) {
    var count = 0;
    if (!group) return 0;
    if (group.kind && Array.isArray(group.parents)) {
      group.parents.forEach(function (p) {
        count += 1 + (p.children ? p.children.length : 0);
      });
    } else if (Array.isArray(group.items)) {
      count += group.items.length;
    }
    return count;
  }

  function priceStats(groups) {
    var groupCount = 0;
    var itemCount = 0;
    (groups || []).forEach(function (g) {
      groupCount++;
      itemCount += countGroupItems(g);
    });
    return { groups: groupCount, items: itemCount };
  }

  /* ==================== 托管订单：天数与起止时间 / 每日提醒与进度 ==================== */
  function startOfDayIso(nowDate) {
    var d = nowDate || new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).toISOString();
  }

  function addDaysIso(iso, days) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    var next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    next.setDate(next.getDate() + Math.max(0, Math.round(days)));
    return next.toISOString();
  }

  function isHostingItem(item) {
    return !!item && typeof item.groupName === 'string' && item.groupName.indexOf('托管') >= 0;
  }

  function isHostingOrder(order) {
    if (!order) return false;
    if (Array.isArray(order.items) && order.items.some(isHostingItem)) return true;
    return typeof order.hostingDays === 'number' && !!order.hostingStartAt && !!order.hostingEndAt;
  }

  function hostingProgress(order, nowDate) {
    if (!order) return null;
    var days = order.hostingDays;
    var startAt = order.hostingStartAt;
    var endAt = order.hostingEndAt;
    if (typeof days !== 'number' || !isFinite(days) || days < 1 || !startAt || !endAt) return null;
    var start = new Date(startAt);
    var end = new Date(endAt);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;
    days = Math.round(days);
    var now = nowDate || new Date();
    var todayKey = dayKey(now);
    var startKey = dayKey(start);
    var endKey = dayKey(end);
    var base = { totalDays: days, startAt: startAt, endAt: endAt };
    if (todayKey < startKey) {
      return {
        status: 'upcoming',
        dayNumber: 0,
        remainingDays: days,
        percent: 0,
        totalDays: base.totalDays,
        startAt: base.startAt,
        endAt: base.endAt
      };
    }
    if (todayKey > endKey) {
      return {
        status: 'ended',
        dayNumber: days,
        remainingDays: 0,
        percent: 100,
        totalDays: base.totalDays,
        startAt: base.startAt,
        endAt: base.endAt
      };
    }
    var msPerDay = 24 * 3600 * 1000;
    var s = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var dayNumber = Math.max(1, Math.min(days, Math.floor((t - s) / msPerDay) + 1));
    return {
      status: 'active',
      dayNumber: dayNumber,
      remainingDays: Math.max(0, days - dayNumber),
      percent: Math.max(0, Math.min(100, Math.round((dayNumber / days) * 100))),
      totalDays: base.totalDays,
      startAt: base.startAt,
      endAt: base.endAt
    };
  }

  function todayHostingReminders(orders, nowDate) {
    var list = [];
    (orders || []).forEach(function (order) {
      if (order.status !== 'pending') return;
      if (!isHostingOrder(order)) return;
      var progress = hostingProgress(order, nowDate);
      if (progress && progress.status === 'active') list.push({ order: order, progress: progress });
    });
    return list;
  }

  /** 列出托管订单的每一天（第 1 天从托管开始日期起，共 hostingDays 天），标记确认状态 / 今天 / 未来日期。 */
  function hostingDayEntries(order, nowDate) {
    if (!order) return [];
    var logs = getHostingLogs(order);
    var logMap = {};
    logs.forEach(function (l) {
      if (l && l.date) logMap[l.date] = l;
    });
    var now = nowDate || new Date();
    var todayKey = dayKey(now);
    var entries = [];
    var seen = {};
    var makeEntry = function (date, dayNumber) {
      var log = logMap[date];
      return {
        date: date,
        dayNumber: dayNumber,
        confirmed: !!log,
        confirmedAt: log ? (log.confirmedAt || null) : null,
        imageCount: log && Array.isArray(log.images) ? log.images.length : 0,
        isToday: date === todayKey,
        isFuture: date > todayKey
      };
    };
    var days = order.hostingDays;
    var start = order.hostingStartAt ? new Date(order.hostingStartAt) : null;
    var end = order.hostingEndAt ? new Date(order.hostingEndAt) : null;
    if (typeof days === 'number' && isFinite(days) && days >= 1 && start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      days = Math.round(days);
      var cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      for (var i = 0; i < days; i++) {
        var date = dateInputFromDate(cursor);
        entries.push(makeEntry(date, i + 1));
        seen[date] = true;
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    logs.forEach(function (l) {
      if (!l || !l.date || seen[l.date]) return;
      entries.push(makeEntry(l.date, entries.length + 1));
      seen[l.date] = true;
    });
    entries.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    entries.forEach(function (e, idx) { e.dayNumber = idx + 1; });
    return entries;
  }

  function dateInputFromDate(nowDate) {
    var d = nowDate || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function dateInputFromIso(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return dateInputFromDate(d);
  }

  function dateInputToIso(value) {
    var parts = String(value || '').split('-');
    if (parts.length !== 3) return null;
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    if (!y || !m || !d) return null;
    var date = new Date(y, m - 1, d, 0, 0, 0, 0);
    return isNaN(date.getTime()) ? null : date.toISOString();
  }

  function addDaysToDateInput(value, days) {
    var iso = dateInputToIso(value);
    if (!iso) return value;
    return dateInputFromIso(addDaysIso(iso, days));
  }

  /* ==================== 价目标签：类型标签 / 限时标签 ==================== */
  function normalizePriceTags(tags) {
    if (!Array.isArray(tags)) return [];
    var out = [];
    var hasTimed = false;
    var hasCategory = false;
    tags.forEach(function (tag) {
      if (!tag || typeof tag !== 'object') return;
      if (tag.type === 'timed') {
        if (hasTimed) return;
        var ms = typeof tag.expiresAt === 'string' ? new Date(tag.expiresAt).getTime() : NaN;
        if (!isFinite(ms)) return;
        hasTimed = true;
        out.push({ type: 'timed', expiresAt: new Date(ms).toISOString() });
      } else if (tag.type === 'category') {
        if (hasCategory) return;
        var label = typeof tag.label === 'string' ? tag.label.trim().slice(0, 20) : '';
        if (!label) return;
        hasCategory = true;
        out.push({ type: 'category', label: label });
      }
    });
    return out;
  }

  function getCategoryTag(node) {
    var tags = node && Array.isArray(node.tags) ? node.tags : [];
    for (var i = 0; i < tags.length; i++) {
      if (tags[i] && tags[i].type === 'category' && tags[i].label) return tags[i];
    }
    return null;
  }

  function getTimedTag(node) {
    var tags = node && Array.isArray(node.tags) ? node.tags : [];
    for (var i = 0; i < tags.length; i++) {
      if (tags[i] && tags[i].type === 'timed' && tags[i].expiresAt) return tags[i];
    }
    return null;
  }

  function isTimedExpiredNode(node, now) {
    var tag = getTimedTag(node);
    if (!tag) return false;
    var ms = new Date(tag.expiresAt).getTime();
    var ts = typeof now === 'number' ? now : Date.now();
    return isFinite(ms) && ms <= ts;
  }

  function formatTagTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '');
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 类型标签 / 限时标签徽标 HTML（价目表与订单选择器共用）。 */
  function tagBadgesHtml(node, now) {
    var html = '';
    var cat = getCategoryTag(node);
    if (cat) html += '<span class="price-tag-badge price-tag-category">类型：' + esc(cat.label) + '</span>';
    var timed = getTimedTag(node);
    if (timed) {
      var expired = isTimedExpiredNode(node, now);
      html += '<span class="price-tag-badge price-tag-timed' + (expired ? ' is-expired' : '') + '">限时：' + esc(formatTagTime(timed.expiresAt)) + (expired ? '（已到期）' : '') + '</span>';
    }
    return html;
  }

  /** 将到期的限时项目自动停用，并移动到同级列表末尾（保持其余项目原顺序）。 */
  function expirePriceDataObject(data, now) {
    var ts = typeof now === 'number' ? now : Date.now();
    var changed = false;
    var newlyExpiredIds = [];
    function expireList(list) {
      if (!Array.isArray(list) || !list.length) return;
      var active = [];
      var expired = [];
      list.forEach(function (node) {
        if (node && getTimedTag(node) && isTimedExpiredNode(node, ts)) expired.push(node);
        else active.push(node);
      });
      if (!expired.length) return;
      expired.forEach(function (node) {
        if (node.enabled !== false) {
          node.enabled = false;
          newlyExpiredIds.push(node.id);
          changed = true;
        }
      });
      var desired = active.concat(expired);
      var orderChanged = desired.some(function (n, i) { return n !== list[i]; });
      if (orderChanged) {
        changed = true;
        list.length = 0;
        desired.forEach(function (n) { list.push(n); });
      }
    }
    GAMES.forEach(function (g) {
      (data[g.key] || []).forEach(function (group) {
        if (!group) return;
        if (group.kind) {
          expireList(group.parents);
          (group.parents || []).forEach(function (p) { expireList(p.children); });
        } else {
          expireList(group.items);
        }
      });
    });
    return { changed: changed, newlyExpiredIds: newlyExpiredIds };
  }

  /** 执行限时到期处理并写回本地存储；返回是否有变化。 */
  function expireTimedPriceData(now) {
    var ts = typeof now === 'number' ? now : Date.now();
    var store = loadStore();
    var data = getPriceData(store);
    var res = expirePriceDataObject(data, ts);
    if (!res.changed) return res;
    updateStore(function (s) {
      writePriceData(s, data);
    });
    return res;
  }

  /** 最近的未来限时到期时间戳（毫秒），没有未到期的限时标签时返回 null。 */
  function nextTimedExpiry(priceData, now) {
    var ts = typeof now === 'number' ? now : Date.now();
    var next = null;
    function scan(list) {
      (list || []).forEach(function (node) {
        var tag = node && getTimedTag(node);
        if (!tag) return;
        var ms = new Date(tag.expiresAt).getTime();
        if (!isFinite(ms) || ms <= ts) return;
        if (next === null || ms < next) next = ms;
      });
    }
    GAMES.forEach(function (g) {
      (priceData[g.key] || []).forEach(function (group) {
        if (!group) return;
        if (group.kind) {
          scan(group.parents);
          (group.parents || []).forEach(function (p) { scan(p.children); });
        } else {
          scan(group.items);
        }
      });
    });
    return next;
  }

  /* ==================== 关联其他代肝项目：价格联动引擎 ==================== */
  function priceToCents(value) {
    if (typeof value === 'number') return isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
    var n = parseFloat(String(value === undefined || value === null ? '' : value).replace(/[^\d.]/g, ''));
    return isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }

  function centsToPrice(cents) {
    var c = Math.max(0, Math.round(Number(cents) || 0));
    return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
  }

  function getLinkedIds(node) {
    if (!node || !Array.isArray(node.linkedItemIds)) return [];
    var out = [];
    var seen = {};
    node.linkedItemIds.forEach(function (id) {
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out;
  }

  /** 构建当前游戏所有顶层项目 / 组合项的索引：id -> { node, kind, group }。 */
  function buildLinkIndex(priceData, gameKey) {
    var index = {};
    (priceData[gameKey] || []).forEach(function (group) {
      if (!group) return;
      if (group.kind) {
        (group.parents || []).forEach(function (p) {
          if (p && p.id) index[p.id] = { node: p, kind: 'parent', group: group };
        });
      } else {
        (group.items || []).forEach(function (it) {
          if (it && it.id) index[it.id] = { node: it, kind: 'item', group: group };
        });
      }
    });
    return index;
  }

  function getLinkedQty(target, source) {
    if (!target || !target.allowLinkedQuantity) return 1;
    var raw = source && source.linkedItemQuantities ? source.linkedItemQuantities[target.id] : undefined;
    var n = Number(raw);
    if (raw === undefined || raw === null || !isFinite(n)) return 1;
    return Math.max(1, Math.min(999, Math.round(n)));
  }

  function getLinkedChildSelection(source, target) {
    var arr = source && source.linkedItemChildIds ? source.linkedItemChildIds[target.id] : undefined;
    return Array.isArray(arr) ? arr : null;
  }

  /** 关联项目在当前项目内的独立设置（自定义价格 / 单位），只影响当前关联。 */
  function getLinkedOverride(source, targetId) {
    var map = source && source.linkedItemOverrides;
    if (!map || typeof map !== 'object') return null;
    var o = map[targetId];
    return o && typeof o === 'object' ? o : null;
  }

  function hasOverridePrice(o) {
    return !!o && (o.priceType === 'fixed' || o.priceType === 'range' || o.priceType === 'free');
  }

  function overridePriceCents(o) {
    if (!o) return 0;
    if (o.priceType === 'free') return 0;
    if (o.priceType === 'range') return priceToCents(o.minPrice);
    return priceToCents(o.price);
  }

  function linkedOverrideUnit(source, targetId) {
    var o = getLinkedOverride(source, targetId);
    if (!o || typeof o.unit !== 'string') return null;
    // 空字符串表示这次关联明确不显示单位；null 表示跟随被关联项目的单位
    return o.unit.trim().slice(0, 10);
  }

  function nodeOwnPriceCents(node) {
    if (!node || node.free) return 0;
    return priceToCents(node.price);
  }

  /** 关联目标的全部可计价叶子单元（子项 + 嵌套关联内容，最多 3 层）。 */
  function getTargetUnits(index, target, depth, visited, selectedIds) {
    if (!target || (visited && visited[target.id])) return [];
    var nextVisited = {};
    if (visited) {
      for (var k in visited) nextVisited[k] = visited[k];
    }
    nextVisited[target.id] = true;
    var raw = [];
    (target.children || []).filter(isEnabledNode).forEach(function (c) {
      raw.push({ id: c.id, cents: nodeOwnPriceCents(c), multiplier: 1 });
    });
    if (getLinkedIds(target).length > 0 && depth < 3) {
      getLinkedIds(target).forEach(function (lid) {
        var entry = index[lid];
        if (!entry || nextVisited[lid] || !isEnabledNode(entry.node)) return;
        var nested = entry.node;
        var nestedQty = getLinkedQty(nested, target);
        var nestedSelected = getLinkedChildSelection(target, nested);
        var sub = getTargetUnits(index, nested, depth + 1, nextVisited, nestedSelected);
        sub.forEach(function (u) {
          raw.push({ id: u.id, cents: u.cents, multiplier: u.multiplier * nestedQty });
        });
      });
    }
    if (raw.length === 0) {
      raw.push({ id: target.id, cents: getEffectivePriceCents(index, target, visited), multiplier: 1 });
    }
    if (selectedIds !== null) {
      var set = {};
      selectedIds.forEach(function (id) { set[id] = true; });
      raw = raw.filter(function (u) { return set[u.id]; });
    }
    return raw;
  }

  function getLinkedTargetCents(index, source, target, visited) {
    if (!target || !isEnabledNode(target)) return 0;
    if (visited && visited[target.id]) return 0;
    var qty = getLinkedQty(target, source);
    var override = getLinkedOverride(source, target.id);
    if (hasOverridePrice(override)) return overridePriceCents(override) * qty;
    var selected = getLinkedChildSelection(source, target);
    var units = getTargetUnits(index, target, 1, visited || {}, selected);
    var base = units.reduce(function (s, u) { return s + u.cents * u.multiplier; }, 0);
    return base * qty;
  }

  function isEnabledNode(node) {
    return !node || node.enabled !== false;
  }

  /** 单个项目 / 组合项的有效价格（分）：关联合计 + 子项合计，或自身价格。 */
  function getEffectivePriceCents(index, node, visited) {
    if (!node) return 0;
    if (visited && visited[node.id]) return 0;
    var nextVisited = {};
    if (visited) {
      for (var k in visited) nextVisited[k] = visited[k];
    }
    nextVisited[node.id] = true;
    var childrenSum = (node.children || []).filter(isEnabledNode).reduce(function (s, c) {
      return s + nodeOwnPriceCents(c);
    }, 0);
    var linkedIds = getLinkedIds(node).filter(function (id) {
      return index[id] && isEnabledNode(index[id].node) && !nextVisited[id];
    });
    if (linkedIds.length > 0) {
      var total = childrenSum;
      linkedIds.forEach(function (lid) {
        total += getLinkedTargetCents(index, node, index[lid].node, nextVisited);
      });
      return total;
    }
    if (node.children && node.children.length > 0) return childrenSum;
    return nodeOwnPriceCents(node);
  }

  /** 关联摘要文字：如「普托、四号谷地（已选 2/6 子项）×2」。 */
  function linkedSummaryText(index, node) {
    var ids = getLinkedIds(node);
    if (!ids.length) return '';
    return ids.map(function (id) {
      var entry = index[id];
      if (!entry) return '已失效';
      var target = entry.node;
      var qty = getLinkedQty(target, node);
      var label = target.name || id;
      if (qty > 1) label += ' ×' + qty;
      var override = getLinkedOverride(node, id);
      if (override) {
        if (hasOverridePrice(override)) {
          var ovText = override.priceType === 'free'
            ? '免费'
            : override.priceType === 'range'
              ? '¥' + (override.minPrice || '0') + '–' + (override.maxPrice || '0')
              : '¥' + (override.price || '0');
          label += '（自定义价 ' + ovText + (override.unit ? ' / ' + override.unit : '') + '）';
        } else if (typeof override.unit === 'string') {
          label += override.unit.trim() ? '（自定义单位 ' + override.unit.trim() + '）' : '（无单位）';
        }
      }
      var selected = getLinkedChildSelection(node, target);
      if (selected !== null) {
        var leafIds = [];
        getTargetUnits(index, target, 1, {}, null).forEach(function (u) { if (leafIds.indexOf(u.id) < 0) leafIds.push(u.id); });
        var set = {};
        selected.forEach(function (sid) { set[sid] = true; });
        var count = leafIds.filter(function (lid) { return set[lid]; }).length;
        if (leafIds.length > 0) label += '（已选 ' + count + '/' + leafIds.length + ' 子项）';
      }
      return label;
    }).join('、');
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
    flushStore: flushStore,
    savePriceDataSoon: savePriceDataSoon,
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
    MAX_PROOF_IMAGES: MAX_PROOF_IMAGES,
    todayKey: todayKey,
    setItemCompleted: setItemCompleted,
    addItemProofImages: addItemProofImages,
    removeItemProofImage: removeItemProofImage,
    confirmHostingDay: confirmHostingDay,
    removeHostingDayConfirmation: removeHostingDayConfirmation,
    addHostingDayProofImages: addHostingDayProofImages,
    removeHostingDayProofImage: removeHostingDayProofImage,
    orderStats: orderStats,
    gameCounts: gameCounts,
    formatOrderTime: formatOrderTime,
    formatDetailTime: formatDetailTime,
    formatClock: formatClock,
    orderTitle: orderTitle,
    computeRevenue: computeRevenue,
    emptyPriceData: emptyPriceData,
    seedPriceData: seedPriceData,
    getPriceData: getPriceData,
    writePriceData: writePriceData,
    priceDataCleared: priceDataCleared,
    gameByKey: gameByKey,
    countGroupItems: countGroupItems,
    priceStats: priceStats,
    startOfDayIso: startOfDayIso,
    addDaysIso: addDaysIso,
    isHostingItem: isHostingItem,
    isHostingOrder: isHostingOrder,
    hostingProgress: hostingProgress,
    todayHostingReminders: todayHostingReminders,
    hostingDayEntries: hostingDayEntries,
    dateInputFromDate: dateInputFromDate,
    dateInputFromIso: dateInputFromIso,
    dateInputToIso: dateInputToIso,
    addDaysToDateInput: addDaysToDateInput,
    normalizePriceTags: normalizePriceTags,
    getCategoryTag: getCategoryTag,
    getTimedTag: getTimedTag,
    isTimedExpiredNode: isTimedExpiredNode,
    formatTagTime: formatTagTime,
    tagBadgesHtml: tagBadgesHtml,
    expirePriceDataObject: expirePriceDataObject,
    expireTimedPriceData: expireTimedPriceData,
    nextTimedExpiry: nextTimedExpiry,
    priceToCents: priceToCents,
    centsToPrice: centsToPrice,
    getLinkedIds: getLinkedIds,
    buildLinkIndex: buildLinkIndex,
    getLinkedQty: getLinkedQty,
    getLinkedChildSelection: getLinkedChildSelection,
    getLinkedOverride: getLinkedOverride,
    hasOverridePrice: hasOverridePrice,
    overridePriceCents: overridePriceCents,
    linkedOverrideUnit: linkedOverrideUnit,
    getTargetUnits: getTargetUnits,
    getLinkedTargetCents: getLinkedTargetCents,
    getEffectivePriceCents: getEffectivePriceCents,
    linkedSummaryText: linkedSummaryText
  };
})();
