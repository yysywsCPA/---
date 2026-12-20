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
    var c = clearedState();
    var page = location.pathname.split('/').pop() || 'home.html';

    if (c.price) {
      if (page === 'price.html') {
        Array.prototype.slice.call(document.querySelectorAll('.group')).forEach(function (g) { g.remove(); });
        var add = document.querySelector('.add-group');
        if (add) add.hidden = true;
        var sub = document.querySelector('.price-head .sub');
        if (sub) sub.textContent = '0 个分组 · 0 个项目';
        var head = document.querySelector('.price-head');
        if (head && head.parentNode) {
          var card = document.createElement('div');
          card.className = 'android-empty-card';
          card.textContent = '价目表数据已清空，可在设置中重置恢复。';
          head.parentNode.insertBefore(card, head.nextSibling);
        }
      } else if (page === 'order-new.html') {
        var pkBody = document.getElementById('pk-body');
        if (pkBody) pkBody.innerHTML = '<div class="pk-empty">价目表数据已清空，可在设置中重置恢复。</div>';
      }
    }
  }

  /* ==================== 价目表：单位可编辑 ==================== */
  function textOf(root, selector) {
    var el = root ? root.querySelector(selector) : null;
    if (!el) return '';
    return el.textContent.replace(/\s+/g, ' ').trim();
  }

  function parentNameOf(parentRow) {
    var nameEl = parentRow ? parentRow.querySelector('.pi-name') : null;
    if (!nameEl) return '';
    var clone = nameEl.cloneNode(true);
    Array.prototype.slice.call(clone.querySelectorAll('.kind-badge')).forEach(function (b) { b.remove(); });
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }

  function groupTitleOf(el) {
    var group = el ? el.closest('.group') : null;
    return textOf(group, '.group-title');
  }

  function indexAmong(list, el) {
    for (var i = 0; i < list.length; i++) {
      if (list[i] === el) return i;
    }
    return -1;
  }

  function normalUnitKey(itemEl) {
    return 'normal|' + groupTitleOf(itemEl) + '|' + textOf(itemEl, '.pi-name');
  }

  function childUnitKey(subItemEl) {
    var parentRow = null;
    var list = subItemEl.closest('.sub-list');
    if (list) parentRow = list.previousElementSibling;
    var nameInput = subItemEl.querySelector('.sub-name');
    var childName = nameInput ? nameInput.value.trim() : '';
    return 'child|' + parentNameOf(parentRow) + '|' + childName;
  }

  function makeUnitInput(className, key, fallback, ariaLabel) {
    var store = loadStore();
    var units = store.priceUnits || {};
    var current = typeof units[key] === 'string' && units[key] !== '' ? units[key] : fallback;
    var wrap = document.createElement('span');
    wrap.className = 'unit-edit';
    var sep = document.createElement('span');
    sep.className = className === 'unit-input' ? 'unit-sep' : 'sub-unit-sep';
    sep.textContent = '/';
    var input = document.createElement('input');
    input.className = className;
    input.type = 'text';
    input.maxLength = 4;
    input.value = current;
    input.setAttribute('aria-label', ariaLabel);
    input.setAttribute('data-default', fallback);
    input.setAttribute('data-unit-key', key);
    wrap.appendChild(sep);
    wrap.appendChild(input);
    return wrap;
  }

  function bindUnitInput(input) {
    var sync = function (showFeedback) {
      var key = input.getAttribute('data-unit-key');
      var def = input.getAttribute('data-default') || '';
      var val = input.value.replace(/\s+/g, '').slice(0, 4);
      if (val === '') {
        val = def;
        input.value = val;
      }
      updateStore(function (store) {
        if (!store.priceUnits) store.priceUnits = {};
        store.priceUnits[key] = val;
      });
      if (showFeedback) showToast('单位已更新：/' + val);
    };
    input.addEventListener('input', function () { sync(false); });
    input.addEventListener('change', function () { sync(true); });
  }

  function upgradeNormalUnits() {
    var items = document.querySelectorAll('.price-item:not(.price-item--parent)');
    Array.prototype.slice.call(items).forEach(function (item) {
      var price = item.querySelector('.pi-price');
      if (!price || price.querySelector('.unit-input')) return;
      var unitSpan = price.querySelector('.unit');
      if (!unitSpan) return;
      var fallback = unitSpan.textContent.replace(/^\/\s*/, '').trim() || '月';
      var key = normalUnitKey(item);
      var name = textOf(item, '.pi-name');
      var wrap = makeUnitInput('unit-input', key, fallback, name + ' 单位');
      unitSpan.parentNode.replaceChild(wrap, unitSpan);
      bindUnitInput(wrap.querySelector('.unit-input'));
    });
  }

  function upgradeSubUnits() {
    var subs = document.querySelectorAll('.sub-item');
    Array.prototype.slice.call(subs).forEach(function (sub) {
      if (sub.querySelector('.sub-unit-input')) return;
      var unitSpan = sub.querySelector('.sub-unit');
      if (!unitSpan) return;
      var fallback = unitSpan.textContent.replace(/^\/\s*/, '').trim() || '张';
      var key = childUnitKey(sub);
      var nameInput = sub.querySelector('.sub-name');
      var childName = nameInput ? nameInput.value.trim() : '';
      var wrap = makeUnitInput('sub-unit-input', key, fallback, childName + ' 单位');
      unitSpan.parentNode.replaceChild(wrap, unitSpan);
      bindUnitInput(wrap.querySelector('.sub-unit-input'));
    });
  }

  function upgradePriceUnits() {
    if (!document.querySelector('.price-head')) return;
    upgradeNormalUnits();
    upgradeSubUnits();
  }

  applyDataState();
  wireSettingsEntry();
  applyAppearance();
  applyUsername();
  upgradePriceUnits();
  initHome();
  initOrders();
  applyTabBadge();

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
          return '<div class="mini-order' + (idx === 0 ? ' mini-order--first' : '') + '" data-order-id="' + data.esc(o.id) + '">' +
            '<a class="mini-link" href="order-detail.html?id=' + encodeURIComponent(o.id) + '">' +
            '<span class="avatar avatar--' + data.esc(o.avatarTone || 'lime') + '">' + data.esc(o.avatar || o.customer.charAt(0)) + '</span>' +
            '<span class="mo-main">' +
            '<div class="mo-title">' + data.esc(data.orderTitle(o)) + '</div>' +
            '<div class="mo-sub">' + data.esc(o.gameName || '未分类') + ' · ' + data.esc(data.formatOrderTime(o.orderedAt)) + '</div>' +
            '</span>' +
            '<span class="mo-side"><div class="mo-price"><span class="yen">¥</span>' + data.moneyPlain(o.total) + '</div></span>' +
            '</a>' +
            '<button class="mo-check" type="button" aria-label="标记' + data.esc(o.customer) + '的订单完成" data-complete="' + data.esc(o.id) + '">' +
            '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>' +
            '</button>' +
            '</div>';
        }).join('');
      }
    }
    applyTabBadge();
  }

  function initHome() {
    if (pageName() !== 'home.html' || !window.DaiganData) return;
    renderHome();
    document.addEventListener('click', function (e) {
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
          '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>标记完成</button>');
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

  if (document.querySelector('.price-head') && !clearedState().price) {
    // 新增子项后，设计稿脚本会插入带 /张、/个 的 span，这里自动升级为单位输入框
    var observer = new MutationObserver(function (mutations) {
      var need = false;
      for (var i = 0; i < mutations.length && !need; i++) {
        var m = mutations[i];
        if (m.addedNodes && m.addedNodes.length) {
          for (var j = 0; j < m.addedNodes.length; j++) {
            var node = m.addedNodes[j];
            if (node.nodeType !== 1) continue;
            if (node.matches && (node.matches('.sub-item') || node.matches('.price-item')) ||
                node.querySelector && node.querySelector('.sub-unit, .unit')) {
              need = true;
              break;
            }
          }
        }
      }
      if (need) {
        upgradeNormalUnits();
        upgradeSubUnits();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();
