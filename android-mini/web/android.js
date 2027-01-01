/* 代肝台 · 安卓端增强脚本（由构建脚本注入每个页面，设计目录只读） */
(function () {
  var STORE_KEY = 'daigan.android.v1';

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
    if (window.DaiganData && typeof window.DaiganData.updateStore === 'function') {
      return window.DaiganData.updateStore(mutator);
    }
    var store = loadStore();
    mutator(store);
    saveStore(store);
    return store;
  }

  function showToast(text) {
    var el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('is-show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.classList.remove('is-show');
    }, 1600);
  }

  window.DaiganAndroid = {
    STORE_KEY: STORE_KEY,
    loadStore: loadStore,
    saveStore: saveStore,
    updateStore: updateStore,
    showToast: showToast,
    applyAppearance: applyAppearance,
    applyUsername: applyUsername
  };

  function pageName() {
    return location.pathname.split('/').pop() || 'home.html';
  }

  var ordersView = { game: 'all', status: 'all' };
  // 首页待完成订单展开确认面板状态（订单 id -> 是否展开）
  var homeExpand = {};

  /* ==================== 个人设置：用户名 ==================== */
  function currentUsername() {
    var store = loadStore();
    var name = typeof store.username === 'string' ? store.username.trim() : '';
    return name || '阿澈';
  }

  function applyUsername() {
    var name = currentUsername();
    var title = document.querySelector('.home-title') || document.querySelector('.home-hello h1');
    if (title) title.textContent = '晚上好，' + name;
    var pName = document.querySelector('.p-name');
    if (pName) pName.textContent = name;
    var avatar = document.querySelector('.p-avatar');
    if (avatar) avatar.textContent = name.slice(-1);
  }

  /* ==================== 外观：自定义背景颜色 / 背景图片 ==================== */
  function applyAppearance() {
    var body = document.body;
    if (!body) return;
    var store = loadStore();
    var theme = store.theme === 'light' || store.theme === 'eye' ? store.theme : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    if (store.bgImage) {
      var overlay = 'rgba(0, 0, 0, 0.42)';
      body.style.backgroundImage = 'linear-gradient(' + overlay + ', ' + overlay + '), url("' + store.bgImage + '")';
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center';
      body.style.backgroundAttachment = 'fixed';
      body.style.backgroundRepeat = 'no-repeat';
      body.style.backgroundColor = '';
      document.documentElement.setAttribute('data-bg-image', '1');
    } else if (store.bgColor) {
      body.style.backgroundImage = 'none';
      body.style.backgroundColor = store.bgColor;
      body.style.backgroundSize = '';
      body.style.backgroundPosition = '';
      body.style.backgroundAttachment = '';
      body.style.backgroundRepeat = '';
      document.documentElement.removeAttribute('data-bg-image');
    } else {
      body.style.backgroundImage = '';
      body.style.backgroundColor = '';
      body.style.backgroundSize = '';
      body.style.backgroundPosition = '';
      body.style.backgroundAttachment = '';
      body.style.backgroundRepeat = '';
      document.documentElement.removeAttribute('data-bg-image');
    }
  }

  // 返回按钮：有历史记录时返回上一页，否则走链接目标
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-back]') : null;
    if (!el) return;
    if (window.history.length > 1) {
      e.preventDefault();
      window.history.back();
    }
  }, true);

  /* ==================== 设置入口 & 数据删除/重置状态 ==================== */
  function wireSettingsEntry() {
    var gear = document.querySelector('.profile .icon-btn[aria-label="设置"]');
    if (!gear) return;
    var link = document.createElement('a');
    link.className = gear.className;
    link.setAttribute('href', 'settings.html');
    link.setAttribute('aria-label', '设置');
    link.innerHTML = gear.innerHTML;
    gear.parentNode.replaceChild(link, gear);
  }

  function clearedState() {
    var store = loadStore();
    var c = store.dataCleared || {};
    return { orders: !!c.orders, price: !!c.price };
  }

  function applyDataState() {
    // 订单 / 价目表 / 详情 / 新建订单页均已改为数据驱动渲染，各自在对应脚本中处理清空状态
  }

  applyDataState();
  wireSettingsEntry();
  applyAppearance();
  applyUsername();
  // 限时标签到期处理：进入任意页面前先把已到期的项目自动停用并下移
  if (window.DaiganData && typeof window.DaiganData.expireTimedPriceData === 'function') {
    try {
      window.DaiganData.expireTimedPriceData();
    } catch (e) {
      // ignore
    }
  }
  if (window.DaiganPrice) window.DaiganPrice.init();
  initHome();
  initOrders();
  renderMe();
  applyTabBadge();

  /* ==================== 我的页：收入与本地数据统计（与首页同一数据源） ==================== */
  function renderMe() {
    if (pageName() !== 'me.html' || !window.DaiganData) return;
    var data = window.DaiganData;
    var store = data.loadStore();
    var orders = data.getOrders(store);
    var revenue = data.computeRevenue(orders);
    var stats = data.orderStats(orders);
    var priceData = data.getPriceData(store);

    var values = [revenue.today, revenue.week, revenue.month];
    Array.prototype.slice.call(document.querySelectorAll('.stats-row .stat')).forEach(function (stat, idx) {
      if (idx >= values.length) return;
      var val = stat.querySelector('.val');
      if (val) val.innerHTML = '<span class="yen">¥</span>' + data.moneyText(values[idx]).replace('¥', '');
    });

    // 每日收入菜单副标题：近 7 天汇总与日均
    var week7 = 0;
    revenue.bars.forEach(function (b) { week7 += b.revenue; });
    var avg = Math.round(week7 / 7);
    Array.prototype.slice.call(document.querySelectorAll('.menu-row')).forEach(function (row) {
      if (!row.textContent || row.textContent.indexOf('每日收入') < 0) return;
      var sub = row.querySelector('.menu-sub');
      if (sub) sub.textContent = '近 7 天 ' + data.moneyText(week7) + ' · 日均 ' + data.moneyText(avg);
    });

    // 本地数据统计卡片：订单 / 游戏分类 / 价目项目数量
    var priceItems = 0;
    data.GAMES.forEach(function (g) {
      priceItems += data.priceStats(priceData[g.key] || []).items;
    });
    var cells = {
      '订单': stats.total + '单',
      '游戏分类': data.GAMES.length + '个',
      '价目项目': priceItems + '项'
    };
    Array.prototype.slice.call(document.querySelectorAll('.data-cell')).forEach(function (cell) {
      var lbl = cell.querySelector('.lbl');
      var val = cell.querySelector('.val');
      if (!lbl || !val) return;
      var key = lbl.textContent.trim();
      if (!Object.prototype.hasOwnProperty.call(cells, key)) return;
      var unit = cells[key].replace(/^\d+/, '');
      val.innerHTML = cells[key].replace(unit, '') + '<small>' + unit + '</small>';
    });
  }

  /* ==================== 首页：收入与订单完成情况联动 ==================== */
  function renderHome() {
    if (pageName() !== 'home.html' || !window.DaiganData) return;
    var data = window.DaiganData;
    var store = data.loadStore();
    var orders = data.getOrders(store);
    var stats = data.orderStats(orders);
    var revenue = data.computeRevenue(orders);
    var now = new Date();

    var sub = document.querySelector('.home-hello p');
    if (sub) {
      sub.textContent = (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 周' + '日一二三四五六'.charAt(now.getDay()) +
        ' · 今天已完成 ' + stats.todayDone + ' 单 · 本机已保存';
    }

    var label = document.querySelector('.hero-label');
    if (label) {
      var deltaHtml = revenue.delta ? '<span class="hero-delta">' + data.esc(revenue.delta) + '</span>' : '';
      label.innerHTML = '今日进账 ' + deltaHtml;
    }
    var amount = document.querySelector('.hero-amount');
    if (amount) {
      var parts = data.moneyParts(revenue.today);
      amount.innerHTML = '<span class="yen">¥</span>' + parts.whole + '<span class="frac">' + parts.frac + '</span>';
    }
    var heroSub = document.querySelector('.hero-sub');
    if (heroSub) {
      heroSub.innerHTML = '本周 <b>' + data.moneyText(revenue.week) + '</b> · 本月 <b>' + data.moneyText(revenue.month) + '</b>';
    }
    var bars = document.querySelector('.bars');
    if (bars) {
      var aria = '近 7 天收入：' + revenue.bars.map(function (b) {
        return '周' + b.label + ' ' + data.moneyPlain(b.revenue) + ' 元';
      }).join('、');
      bars.setAttribute('aria-label', aria);
      var barsHtml = '';
      for (var i = 0; i < revenue.bars.length; i++) {
        var bar = revenue.bars[i];
        barsHtml += '<div class="bar-col' + (bar.today ? ' is-today' : '') + '">' +
          '<div class="bar-track">' +
          (bar.revenue > 0
            ? '<span class="bar' + (bar.today ? ' bar--today' : '') + '" style="--h:' + bar.height + '%"></span>'
            : '<span class="bar-placeholder"></span>') +
          '</div>' +
          '<span class="bar-label">' + bar.label + '</span>' +
          '</div>';
      }
      bars.innerHTML = barsHtml;
    }

    var quickNum = document.querySelector('.quick[href="orders.html"] .quick-num');
    if (quickNum) quickNum.innerHTML = stats.pending + '<small>单</small>';

    var pendingList = document.querySelector('[aria-label="待完成订单"]');
    if (pendingList) {
      var pendingOrders = orders.filter(function (o) { return o.status !== 'done'; });
      if (pendingOrders.length === 0) {
        var clearedText = data.ordersAreCleared(store) ? '（订单数据已清空）' : '';
        pendingList.innerHTML = '<div class="android-empty">暂无待完成订单' + clearedText + '</div>';
      } else {
        pendingList.innerHTML = pendingOrders.map(function (o, idx) {
          var oItems = Array.isArray(o.items) ? o.items : [];
          var oDone = 0;
          oItems.forEach(function (it) { if (it && it.completed) oDone += 1; });
          var oTotal = oItems.length;
          var oPct = oTotal > 0 ? Math.round((oDone / oTotal) * 100) : 0;
          var oAccount = String(o.account || '').trim();
          var oOpen = !!homeExpand[o.id];
          var oHp = data.hostingProgress ? data.hostingProgress(o) : null;
          var oPanel = '';
          if (oOpen) {
            var checkSvg = '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>';
            var oDayEntries = oHp && data.hostingDayEntries ? data.hostingDayEntries(o) : [];
            var oLogs = Array.isArray(o.hostingLogs) ? o.hostingLogs : [];
            var itemChecks = oItems.length
              ? '<div class="mo-check-list" data-testid="home-item-check-list">' + oItems.map(function (it, i) {
                  var proofCount = it && Array.isArray(it.proofImages) ? it.proofImages.length : 0;
                  return '<button class="mo-check-item' + (it.completed ? ' is-done' : '') + '" type="button" role="checkbox" aria-checked="' + (it.completed ? 'true' : 'false') + '" aria-label="确认完成 ' + data.esc(it.name) + '" data-home-item="' + data.esc(o.id) + '" data-item-index="' + i + '">' +
                    '<span class="mo-check-box" aria-hidden="true">' + (it.completed ? checkSvg : '') + '</span>' +
                    '<span class="mo-check-main"><span class="mo-check-name">' + data.esc(it.name) + '</span>' +
                    '<span class="mo-check-meta">' + data.esc(it.groupName || '项目') + ' · ' + (it.completed ? '已完成' : '待确认') + (proofCount ? ' · 凭证 ' + proofCount + ' 张' : '') + '</span></span>' +
                    '</button>';
                }).join('') + '</div>'
              : '<div class="mo-check-meta">订单没有可确认的项目</div>';
            var dayChecks = '';
            if (oHp) {
              dayChecks = '<div class="mo-expand-title"><span>每日托管确认</span><span class="mo-expand-sub">已确认 ' + oLogs.length + '/' + oHp.totalDays + ' 天</span></div>' +
                '<div class="mo-check-list mo-day-list" data-testid="home-hosting-check-list">' + oDayEntries.map(function (d) {
                  var disabled = d.isFuture && !d.confirmed;
                  return '<button class="mo-check-item mo-check-day' + (d.confirmed ? ' is-done' : '') + (d.isToday ? ' is-today' : '') + '" type="button" role="checkbox" aria-checked="' + (d.confirmed ? 'true' : 'false') + '" aria-label="确认托管第 ' + d.dayNumber + ' 天 ' + d.date + '" data-home-day="' + data.esc(o.id) + '" data-date="' + data.esc(d.date) + '"' + (disabled ? ' disabled' : '') + '>' +
                    '<span class="mo-check-box" aria-hidden="true">' + (d.confirmed ? checkSvg : '') + '</span>' +
                    '<span class="mo-check-main"><span class="mo-check-name">第 ' + d.dayNumber + ' 天 · ' + data.esc(d.date) + (d.isToday ? ' · 今日' : '') + '</span>' +
                    '<span class="mo-check-meta">' + (d.confirmed ? '已确认' + (d.confirmedAt ? ' · ' + data.esc(data.formatDetailTime ? data.formatDetailTime(d.confirmedAt) : d.confirmedAt) : '') + (d.imageCount > 0 ? ' · 凭证 ' + d.imageCount + ' 张' : '') : disabled ? '未到日期' : '待确认') + '</span></span>' +
                    '</button>';
                }).join('') + '</div>';
            }
            oPanel = '<div class="mo-expand-panel" data-testid="home-order-expand">' +
              '<div class="mo-expand-title"><span>代肝项目情况</span><span class="mo-expand-sub">已完成 ' + oDone + '/' + oTotal + ' 项</span></div>' +
              itemChecks + dayChecks +
              '</div>';
          }
          return '<div class="mini-order' + (idx === 0 ? ' mini-order--first' : '') + '" data-order-id="' + data.esc(o.id) + '">' +
            '<a class="mini-link" href="order-detail.html?id=' + encodeURIComponent(o.id) + '">' +
            '<span class="avatar avatar--' + data.esc(o.avatarTone || 'lime') + '">' + data.esc(o.avatar || o.customer.charAt(0)) + '</span>' +
            '<span class="mo-main">' +
            '<div class="mo-title">' + data.esc(data.orderTitle(o)) + '</div>' +
            '<div class="mo-sub">' + data.esc(o.gameName || '未分类') + ' · ' + data.esc(data.formatOrderTime(o.orderedAt)) +
            (oAccount ? ' · <span class="mo-account" data-testid="home-order-account">账号：' + data.esc(oAccount) + '</span>' : '') + '</div>' +
            '<div class="mo-progress-row">' +
            '<div class="mo-progress" role="progressbar" aria-label="订单完成进度 ' + data.esc(o.customer) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + oPct + '" title="已完成 ' + oDone + '/' + oTotal + ' 项">' +
            '<div class="mo-progress-fill" style="width:' + oPct + '%"></div>' +
            '</div>' +
            '<span class="mo-progress-text">已完成 ' + oDone + '/' + oTotal + ' 项 · ' + oPct + '%</span>' +
            '</div>' +
            '</span>' +
            '<span class="mo-side"><div class="mo-price"><span class="yen">¥</span>' + data.moneyPlain(o.total) + '</div></span>' +
            '</a>' +
            '<button class="mo-expand" type="button" data-home-expand="' + data.esc(o.id) + '" aria-expanded="' + (oOpen ? 'true' : 'false') + '" aria-label="' + (oOpen ? '收起' : '展开') + '确认 ' + data.esc(o.customer) + '"><svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-chevron-' + (oOpen ? 'up' : 'down') + '-outline"></use></svg></button>' +
            '<button class="mo-check" type="button" aria-label="标记' + data.esc(o.customer) + '的订单完成" data-complete="' + data.esc(o.id) + '">' +
            '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>' +
            '</button>' +
            oPanel +
            '</div>';
        }).join('');
      }
    }
    renderHomeHosting(orders);
    applyTabBadge();
  }

  function renderHomeHosting(orders) {
    var data = window.DaiganData;
    var reminders = data.todayHostingReminders(orders);
    var existing = document.getElementById('home-hosting-reminders');
    if (!reminders.length) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      var anchor = document.querySelector('.quick-grid');
      if (!anchor || !anchor.parentNode) return;
      existing = document.createElement('div');
      existing.id = 'home-hosting-reminders';
      existing.className = 'home-hosting-reminders';
      existing.setAttribute('data-testid', 'home-hosting-reminders');
      anchor.parentNode.insertBefore(existing, anchor.nextSibling);
    }
    var html = '<div class="sec"><h2>今日托管提醒</h2><span class="android-host-count">' + reminders.length + ' 单进行中</span></div>' +
      '<section class="card mini-list">';
    reminders.forEach(function (r) {
      html += '<a class="hosting-reminder-item" href="order-detail.html?id=' + encodeURIComponent(r.order.id) + '">' +
        '<div class="hosting-reminder-top">' +
        '<span class="hosting-reminder-customer">' + data.esc(r.order.customer) + '</span>' +
        '<span class="tag tag--lime">第 ' + r.progress.dayNumber + ' / ' + r.progress.totalDays + ' 天</span>' +
        '<span class="hosting-reminder-remain">剩余 ' + r.progress.remainingDays + ' 天</span>' +
        '</div>' +
        '<div class="hosting-progress-track"><div class="hosting-progress-fill" style="width:' + r.progress.percent + '%"></div></div>' +
        '<div class="hosting-reminder-sub">' + data.esc(r.order.gameName || '未分类') + ' · 至 ' + data.esc(data.dateInputFromIso(r.progress.endAt)) + '</div>' +
        '</a>';
    });
    html += '</section>';
    existing.innerHTML = html;
  }

  function initHome() {
    if (pageName() !== 'home.html' || !window.DaiganData) return;
    renderHome();
    document.addEventListener('click', function (e) {
      var expandBtn = e.target && e.target.closest ? e.target.closest('[data-home-expand]') : null;
      if (expandBtn) {
        var eid = expandBtn.getAttribute('data-home-expand');
        homeExpand[eid] = !homeExpand[eid];
        renderHome();
        return;
      }
      var homeItemBtn = e.target && e.target.closest ? e.target.closest('[data-home-item]') : null;
      if (homeItemBtn) {
        var hiId = homeItemBtn.getAttribute('data-home-item');
        var hiIdx = parseInt(homeItemBtn.getAttribute('data-item-index'), 10);
        var hiOrder = window.DaiganData.findOrder(window.DaiganData.getOrders(window.DaiganData.loadStore()), hiId);
        var hiItem = hiOrder && hiOrder.items ? hiOrder.items[hiIdx] : null;
        if (!hiItem) return;
        var hiNext = !hiItem.completed;
        window.DaiganData.updateStore(function (store) {
          window.DaiganData.setItemCompleted(store, hiId, hiIdx, hiNext);
        });
        renderHome();
        showToast(hiNext ? '已确认完成「' + hiItem.name + '」' : '已取消完成「' + hiItem.name + '」');
        return;
      }
      var homeDayBtn = e.target && e.target.closest ? e.target.closest('[data-home-day]') : null;
      if (homeDayBtn) {
        var hdId = homeDayBtn.getAttribute('data-home-day');
        var hdDate = homeDayBtn.getAttribute('data-date') || '';
        var hdConfirmed = homeDayBtn.getAttribute('aria-checked') === 'true';
        var hdRes = null;
        window.DaiganData.updateStore(function (store) {
          if (hdConfirmed) {
            window.DaiganData.removeHostingDayConfirmation(store, hdId, hdDate);
            hdRes = { ok: true, removed: true };
          } else {
            hdRes = window.DaiganData.confirmHostingDay(store, hdId, hdDate);
          }
        });
        if (hdRes && hdRes.ok) {
          renderHome();
          showToast(hdRes.removed ? '已取消 ' + hdDate + ' 的托管确认' : hdDate + ' 托管已完成确认');
        } else {
          showToast((hdRes && hdRes.error) || '确认失败');
        }
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('.mo-check[data-complete]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-complete');
      var completed = null;
      window.DaiganData.updateStore(function (store) {
        completed = window.DaiganData.completeOrder(store, id);
      });
      if (!completed) return;
      renderHome();
      showToast('已完成「' + completed.customer + '」的订单，计入今日收入');
    });
  }

  /* ==================== 底栏订单角标（待完成订单数） ==================== */
  function applyTabBadge() {
    if (!window.DaiganData) return;
    var orders = window.DaiganData.getOrders(window.DaiganData.loadStore());
    var stats = window.DaiganData.orderStats(orders);
    var tab = document.querySelector('.mp-tab-orders');
    if (!tab) return;
    tab.setAttribute('aria-label', '订单，' + stats.pending + ' 单待完成');
    var badge = tab.querySelector('.mp-tab-badge');
    if (!badge) {
      if (stats.pending > 0) {
        var ic = tab.querySelector('.mp-tab-ic');
        if (ic) {
          badge = document.createElement('span');
          badge.className = 'mp-tab-badge';
          ic.appendChild(badge);
        }
      }
    }
    if (badge) {
      badge.textContent = String(stats.pending);
      badge.style.display = stats.pending > 0 ? '' : 'none';
    }
  }

  /* ==================== 代肝订单页：按订单数据渲染 ==================== */
  function orderCardHtml(o) {
    var data = window.DaiganData;
    var isDone = o.status === 'done';
    var itemsHtml = (o.items || []).map(function (it) {
      return '<div class="oc-item"><span>' + data.esc(it.name) +
        '<span class="qty">× ' + data.esc(it.qty) + ' ' + data.esc(it.unit || '') + '</span></span>' +
        '<span class="amt">' + data.moneyText(it.amount) + '</span></div>';
    }).join('');
    var actions =
      '<button class="btn btn--ghost" type="button" data-copy>复制摘要</button>' +
      (isDone
        ? '<a class="btn btn--ghost" href="order-detail.html?id=' + encodeURIComponent(o.id) + '">查看详情</a>'
        : '<button class="btn btn--primary" type="button" data-finish="' + data.esc(o.id) + '">' +
          '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>标记完成</button>') +
      '<button class="btn btn--ghost order-delete-btn" type="button" data-delete="' + data.esc(o.id) + '" aria-label="删除订单' + data.esc(o.customer) + '">删除</button>';
    return '<article class="order-card' + (isDone ? ' is-done' : '') + '" data-status="' + (isDone ? 'done' : 'pending') + '" data-order-id="' + data.esc(o.id) + '">' +
      '<a class="oc-link" href="order-detail.html?id=' + encodeURIComponent(o.id) + '">' +
      '<div class="oc-top">' +
      '<span class="avatar avatar--' + data.esc(o.avatarTone || 'lime') + '">' + data.esc(o.avatar || o.customer.charAt(0)) + '</span>' +
      '<span class="grow">' +
      '<div class="oc-name">' + data.esc(o.customer) + '</div>' +
      '<div class="oc-meta">' + data.esc(data.formatOrderTime(o.orderedAt)) + ' <span class="game-badge">' + data.esc(o.gameName || '未分类') + '</span></div>' +
      '</span>' +
      '<span class="tag ' + (isDone ? 'tag--done' : 'tag--todo') + ' oc-status">' + (isDone ? '已完成' : '待完成') + '</span>' +
      '</div>' +
      '<div class="oc-items">' + itemsHtml + '</div>' +
      '<div class="oc-foot"><span class="oc-total"><span class="lbl">实收</span><span class="val"><span class="yen">¥</span>' + data.moneyPlain(o.total) + '</span></span></div>' +
      '</a>' +
      '<div class="oc-actions">' + actions + '</div>' +
      '</article>';
  }

  function renderOrders() {
    if (pageName() !== 'orders.html' || !window.DaiganData) return;
    var data = window.DaiganData;
    var store = data.loadStore();
    var orders = data.getOrders(store);
    var stats = data.orderStats(orders);

    var summary = document.querySelector('.order-toolbar .grow p');
    if (summary) {
      summary.textContent = '共 ' + stats.total + ' 单 · ' + stats.pending + ' 单待完成 · 今日已完成 ' + stats.todayDone + ' 单';
    }

    // 游戏分类卡片：始终可点击（清空后仍可切换，显示 0 单）
    var scroll = document.querySelector('.hscroll');
    if (scroll) {
      var cardsHtml = '';
      cardsHtml += '<a class="game-card' + (ordersView.game === 'all' ? ' is-active' : '') + '" href="orders.html" data-game="all"' +
        (ordersView.game === 'all' ? ' aria-current="page"' : '') + '>' +
        '<span class="gc-name">全部订单</span>' +
        '<span class="gc-meta">' + stats.total + ' 单 · ' + stats.pending + ' 待完成</span></a>';
      data.GAMES.forEach(function (g) {
        var c = data.gameCounts(orders, g.key);
        cardsHtml += '<a class="game-card' + (ordersView.game === g.key ? ' is-active' : '') + '" href="orders.html?game=' + g.key + '" data-game="' + g.key + '"' +
          (ordersView.game === g.key ? ' aria-current="page"' : '') + '>' +
          '<span class="gc-name">' + data.esc(g.name) + '</span>' +
          '<span class="gc-meta">' + c.total + ' 单 · ' + c.pending + ' 待完成</span></a>';
      });
      var none = data.gameCounts(orders, null);
      if (none.total > 0 || ordersView.game === 'none') {
        cardsHtml += '<a class="game-card' + (ordersView.game === 'none' ? ' is-active' : '') + '" href="orders.html?game=none" data-game="none"' +
          (ordersView.game === 'none' ? ' aria-current="page"' : '') + '>' +
          '<span class="gc-name">未分类</span>' +
          '<span class="gc-meta">' + none.total + ' 单 · ' + none.pending + ' 待完成</span></a>';
      }
      scroll.innerHTML = cardsHtml;
    }

    // 状态分段
    var seg = document.querySelector('.seg');
    if (seg) {
      var segDefs = [
        { key: 'all', label: '全部 ' + stats.total },
        { key: 'pending', label: '待完成 ' + stats.pending },
        { key: 'done', label: '已完成 ' + stats.done }
      ];
      seg.innerHTML = segDefs.map(function (def) {
        var active = ordersView.status === def.key;
        return '<button class="' + (active ? 'is-active' : '') + '" type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-status="' + def.key + '">' + def.label + '</button>';
      }).join('');
    }

    var cleared = data.ordersAreCleared(store);
    var visible = orders.filter(function (o) {
      var gameOk = ordersView.game === 'all' ||
        (ordersView.game === 'none' ? !o.gameKey : o.gameKey === ordersView.game);
      var statusOk = ordersView.status === 'all' || o.status === ordersView.status;
      return gameOk && statusOk;
    });
    var list = document.querySelector('.order-list');
    var empty = document.querySelector('.order-empty');
    if (list) {
      if (cleared) {
        list.hidden = true;
        list.innerHTML = '';
      } else {
        list.hidden = false;
        list.innerHTML = visible.map(orderCardHtml).join('');
      }
    }
    if (empty) {
      if (cleared) {
        empty.textContent = '订单数据已清空，可在设置中重置恢复。';
        empty.classList.add('is-show');
      } else if (visible.length === 0) {
        empty.textContent = '这个状态下暂时没有订单。';
        empty.classList.add('is-show');
      } else {
        empty.classList.remove('is-show');
      }
    }
    applyTabBadge();
  }

  function initOrders() {
    if (pageName() !== 'orders.html' || !window.DaiganData) return;
    renderOrders();
    document.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      if (target.closest('[data-confirm-cancel]')) {
        closeDeleteConfirm();
        return;
      }
      var confirmSheet = document.getElementById('android-confirm-sheet');
      if (confirmSheet && target === confirmSheet) {
        closeDeleteConfirm();
        return;
      }
      if (target.closest('[data-confirm-ok]')) {
        var pendingDelete = deleteConfirmState;
        closeDeleteConfirm();
        if (!pendingDelete) return;
        var removed = null;
        window.DaiganData.updateStore(function (store) {
          removed = pendingDelete.order;
          window.DaiganData.deleteOrder(store, pendingDelete.order.id);
        });
        renderOrders();
        if (removed) showToast('已删除订单「' + removed.customer + '」', 1700);
        return;
      }
      var deleteBtn = target.closest('[data-delete]');
      if (deleteBtn) {
        var delId = deleteBtn.getAttribute('data-delete');
        var list = window.DaiganData.getOrders(window.DaiganData.loadStore());
        var order = window.DaiganData.findOrder(list, delId);
        if (order) askDeleteOrder(order);
        return;
      }
      var gameCard = target.closest('.hscroll .game-card');
      if (gameCard) {
        e.preventDefault();
        ordersView.game = gameCard.getAttribute('data-game') || 'all';
        renderOrders();
        return;
      }
      var tab = target.closest('.seg button[data-status]');
      if (tab) {
        ordersView.status = tab.getAttribute('data-status') || 'all';
        renderOrders();
        return;
      }
      var finish = target.closest('[data-finish]');
      if (finish) {
        var completed = null;
        window.DaiganData.updateStore(function (store) {
          completed = window.DaiganData.completeOrder(store, finish.getAttribute('data-finish'));
        });
        if (!completed) return;
        renderOrders();
        showToast('已完成「' + completed.customer + '」的订单，计入今日收入');
        return;
      }
      var copy = target.closest('[data-copy]');
      if (copy) {
        showToast('已复制订单摘要，可直接发给客户', 1700);
      }
    });
  }

  var deleteConfirmState = null;

  function ensureConfirmSheet() {
    var sheet = document.getElementById('android-confirm-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'sheet-mask';
    sheet.id = 'android-confirm-sheet';
    sheet.hidden = true;
    sheet.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="android-confirm-title">' +
      '<div class="sheet-title" id="android-confirm-title">确认操作</div>' +
      '<p class="sheet-desc" id="android-confirm-desc"></p>' +
      '<div class="sheet-actions">' +
      '<button class="btn btn--ghost" type="button" data-confirm-cancel>取消</button>' +
      '<button class="btn order-delete-confirm" type="button" data-confirm-ok>确认删除</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(sheet);
    return sheet;
  }

  function askDeleteOrder(order) {
    var sheet = ensureConfirmSheet();
    var title = document.getElementById('android-confirm-title');
    var desc = document.getElementById('android-confirm-desc');
    if (title) title.textContent = '删除订单「' + order.customer + '」？';
    if (desc) desc.textContent = '删除后该订单及其明细将从订单列表移除，不可恢复；可在设置中重置订单恢复默认数据。';
    deleteConfirmState = { order: order };
    sheet.hidden = false;
  }

  function closeDeleteConfirm() {
    var sheet = document.getElementById('android-confirm-sheet');
    if (sheet) sheet.hidden = true;
    deleteConfirmState = null;
  }

})();
