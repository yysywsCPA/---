/* 代肝台 · 安卓端价目表页（按游戏分类的数据驱动渲染与编辑） */
(function () {
  if (!window.DaiganData) return;
  var D = window.DaiganData;

  var view = { game: 'endfield' };
  var collapseState = {};
  var expiryTimer = null;

  var ICONS = {
    chevronDown: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-chevron-down-outline"></use></svg>',
    pencil: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-pencil-outline"></use></svg>',
    plus: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-plus-outline"></use></svg>',
    trash: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-trash-outline"></use></svg>'
  };

  function currentPage() {
    return location.pathname.split('/').pop() || '';
  }

  function isPricePage() {
    return currentPage() === 'price.html';
  }

  function showToast(text, duration) {
    if (window.DaiganAndroid && window.DaiganAndroid.showToast) {
      window.DaiganAndroid.showToast(text, duration);
      return;
    }
    var el = document.querySelector('.toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-show');
  }

  function fmtPrice(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
  }

  function localDateTimeValue(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + D.pad2(d.getMonth() + 1) + '-' + D.pad2(d.getDate()) + 'T' + D.pad2(d.getHours()) + ':' + D.pad2(d.getMinutes()) + ':' + D.pad2(d.getSeconds());
  }

  function sumChildren(children) {
    var sum = 0;
    (children || []).forEach(function (c) {
      if (c && c.enabled === false) return;
      sum += Math.max(0, parseFloat(c.price) || 0);
    });
    return sum;
  }

  function isEnabled(node) {
    return !node || node.enabled !== false;
  }

  function isExpiredTagNode(node, now) {
    return !!(D.getTimedTag && D.getTimedTag(node)) && D.isTimedExpiredNode(node, now);
  }

  function splitExpiredNodes(list, now) {
    var active = [];
    var expired = [];
    (list || []).forEach(function (node) {
      if (isExpiredTagNode(node, now)) expired.push(node);
      else active.push(node);
    });
    return { active: active, expired: expired };
  }

  function findGroup(groups, id) {
    for (var i = 0; i < (groups || []).length; i++) {
      if (groups[i].id === id) return groups[i];
    }
    return null;
  }

  function findParent(group, id) {
    var parents = (group && group.parents) || [];
    for (var i = 0; i < parents.length; i++) {
      if (parents[i].id === id) return parents[i];
    }
    return null;
  }

  function findChild(parent, id) {
    var children = (parent && parent.children) || [];
    for (var i = 0; i < children.length; i++) {
      if (children[i].id === id) return children[i];
    }
    return null;
  }

  function findItem(group, id) {
    var items = (group && group.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) return items[i];
    }
    return null;
  }

  function isCollapsed(key, def) {
    return typeof collapseState[key] === 'boolean' ? collapseState[key] : !!def;
  }

  function loadPriceData() {
    return D.getPriceData(D.loadStore());
  }

  function savePriceData(data) {
    if (D.savePriceDataSoon) {
      D.savePriceDataSoon(data);
      return;
    }
    D.updateStore(function (store) {
      D.writePriceData(store, data);
    });
  }

  function unitEditHtml(className, value, def, aria) {
    return '<span class="unit-edit"><span class="unit-sep">/</span>' +
      '<input class="' + className + '" type="text" maxlength="4" value="' + D.esc(value) + '" data-default="' + D.esc(def) + '" aria-label="' + D.esc(aria) + '"></span>';
  }

  function groupMeta(group) {
    if (group.kind === 'map') {
      var mapChildren = 0;
      (group.parents || []).forEach(function (p) { mapChildren += (p.children || []).length; });
      return (group.parents || []).length + ' 张大地图 · ' + mapChildren + ' 个小地图';
    }
    if (group.kind === 'task') {
      var taskChildren = 0;
      (group.parents || []).forEach(function (p) { taskChildren += (p.children || []).length; });
      return (group.parents || []).length + ' 类任务 · ' + taskChildren + ' 个具体任务';
    }
    return (group.items || []).length + ' 项';
  }

  function normalItemHtml(group, item, linkIndex) {
    var enabled = isEnabled(item);
    var linked = D.getLinkedIds(item).length > 0;
    var priceHtml;
    if (linked) {
      // 关联项目行只展示关联后的合计价格（数量 > 1 时显示总价、不再附带单位）；单位在关联设置里独立配置，不改本分组项目
      var linkedIdsI = D.getLinkedIds(item);
      var linkedDisplayUnit = '';
      if (linkedIdsI.length === 1 && linkIndex && linkIndex[linkedIdsI[0]]) {
        var tgtI = linkIndex[linkedIdsI[0]].node;
        var qtyI = D.getLinkedQty(tgtI, item);
        if (qtyI <= 1) {
          var ovUnitI = D.linkedOverrideUnit(item, linkedIdsI[0]);
          if (ovUnitI !== null) linkedDisplayUnit = ovUnitI;
          else linkedDisplayUnit = typeof tgtI.unit === 'string' ? tgtI.unit : (tgtI.childUnit || '');
        }
      }
      priceHtml = '<div class="pi-price pi-price--auto"><span class="auto-lbl">合计</span><span class="yen">¥</span><span data-linked-price>' +
        D.centsToPrice(D.getEffectivePriceCents(linkIndex || {}, item)) + '</span>' +
        (linkedDisplayUnit ? '<span class="price-unit"> / ' + D.esc(linkedDisplayUnit) + '</span>' : '') + '</div>';
    } else if (item.free) {
      priceHtml = '<div class="pi-price pi-price--free">免费</div>';
    } else {
      var unitDefault = item.unitDefault || item.unit || '月';
      var itemUnitValue = typeof item.unit === 'string' ? item.unit : unitDefault;
      priceHtml = '<div class="pi-price"><span class="yen">¥</span>' + D.esc(item.price || '0') +
        unitEditHtml('unit-input', itemUnitValue, unitDefault, item.name + ' 单位') + '</div>';
    }
    return '<div class="price-item' + (enabled ? '' : ' is-disabled') + '" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' +
      '<input class="price-enable-check" type="checkbox" ' + (enabled ? 'checked ' : '') + 'aria-label="启用项目 ' + D.esc(item.name) + '" data-role="toggle-enabled" data-kind="item" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' +
      '<div class="pi-main"><div class="pi-name">' + D.esc(item.name) + (linked ? '<span class="kind-badge">关联</span>' : '') + (enabled ? '' : '<span class="price-disabled-badge">已停用</span>') + D.tagBadgesHtml(item) + '</div><div class="pi-meta">' + D.esc(item.meta || '') + (linked ? (item.meta ? ' · ' : '') + '关联：' + D.esc(D.linkedSummaryText(linkIndex || {}, item)) : '') + '</div></div>' +
      priceHtml +
      '<button class="icon-btn" type="button" aria-label="编辑项目' + D.esc(item.name) + '" data-role="edit-item" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' + ICONS.pencil + '</button>' +
      '<button class="icon-btn price-del-btn" type="button" aria-label="删除项目' + D.esc(item.name) + '" data-role="del-item" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' + ICONS.trash + '</button>' +
      '</div>';
  }

  function subItemHtml(group, parent, child) {
    var unitDefault = parent.childUnit || (group.kind === 'map' ? '张' : '个');
    var childUnitValue = typeof child.unit === 'string' ? child.unit : unitDefault;
    var enabled = isEnabled(child);
    return '<div class="sub-item' + (enabled ? '' : ' is-disabled') + '" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '" data-id="' + D.esc(child.id) + '">' +
      '<input class="sub-enable-check" type="checkbox" ' + (enabled ? 'checked ' : '') + 'aria-label="启用子项 ' + D.esc(child.name) + '" data-role="toggle-enabled" data-kind="child" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '" data-id="' + D.esc(child.id) + '">' +
      '<input class="sub-name" type="text" value="' + D.esc(child.name) + '" aria-label="' + D.esc(parent.childLabel || '子项') + '名称" data-role="sub-name">' +
      '<div class="sub-price-wrap"><span class="yen">¥</span>' +
      '<input class="sub-price" type="digit" value="' + D.esc(child.price || '0') + '" aria-label="' + D.esc(child.name) + ' 价格" data-role="sub-price">' +
      unitEditHtml('sub-unit-input', childUnitValue, unitDefault, child.name + ' 单位') +
      '</div>' +
      (D.getCategoryTag(child) ? '<span class="price-tag-badge price-tag-category">类型：' + D.esc(D.getCategoryTag(child).label) + '</span>' : '') +
      '<button class="icon-btn" type="button" aria-label="编辑子项' + D.esc(child.name) + '" data-role="edit-child" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '" data-id="' + D.esc(child.id) + '">' + ICONS.pencil + '</button>' +
      '<button class="icon-btn sub-del" type="button" aria-label="删除' + D.esc(child.name) + '" data-role="sub-del">' + ICONS.trash + '</button>' +
      '</div>';
  }

  function parentHtml(group, parent, pi, linkIndex) {
    var collapsed = isCollapsed('p:' + parent.id, parent.collapsed);
    var children = parent.children || [];
    var enabled = isEnabled(parent);
    var linked = D.getLinkedIds(parent).length > 0;
    var effectiveCents = D.getEffectivePriceCents(linkIndex || {}, parent);
    var childLabel = parent.childLabel || (group.kind === 'map' ? '小地图' : '具体任务');
    var subsHtml = '';
    if (!collapsed) {
      subsHtml = '<div class="sub-list" data-kind="' + D.esc(group.kind) + '" data-parent-id="' + D.esc(parent.id) + '">' +
        children.map(function (child) { return subItemHtml(group, parent, child); }).join('') +
        '<button class="add-sub" type="button" data-role="add-sub" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
        ICONS.plus + '添加' + D.esc(childLabel) + '</button>' +
        '</div>';
    }
    return '<div class="price-item price-item--parent' + (pi === 0 ? ' price-item--first' : '') + (enabled ? '' : ' is-disabled') + '" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
      '<button class="pi-toggle" type="button" aria-expanded="' + (!collapsed) + '" aria-label="展开或收起' + D.esc(parent.name) + '的' + D.esc(childLabel) + '" data-role="toggle-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
      ICONS.chevronDown + '</button>' +
      '<input class="price-enable-check" type="checkbox" ' + (enabled ? 'checked ' : '') + 'aria-label="启用组合项 ' + D.esc(parent.name) + '" data-role="toggle-enabled" data-kind="parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
      '<div class="pi-main">' +
      '<div class="pi-name">' + D.esc(parent.name) + '<span class="kind-badge">' + D.esc(parent.kindLabel || '组合项') + '</span>' + (linked ? '<span class="kind-badge">关联</span>' : '') + (enabled ? '' : '<span class="price-disabled-badge">已停用</span>') + D.tagBadgesHtml(parent) + '</div>' +
      '<div class="pi-meta"><span data-count>' + children.filter(isEnabled).length + '</span> 个' + D.esc(childLabel) + ' · 自动合计' + (linked ? ' · 关联：' + D.esc(D.linkedSummaryText(linkIndex || {}, parent)) : '') + '</div>' +
      '</div>' +
      '<div class="pi-price pi-price--auto"><span class="auto-lbl">合计</span><span class="yen">¥</span><span data-sum>' + D.centsToPrice(effectiveCents) + '</span></div>' +
      '<button class="icon-btn" type="button" aria-label="编辑组合项' + D.esc(parent.name) + '" data-role="edit-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' + ICONS.pencil + '</button>' +
      '<button class="icon-btn price-del-btn" type="button" aria-label="删除组合项' + D.esc(parent.name) + '" data-role="del-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' + ICONS.trash + '</button>' +
      '</div>' + subsHtml;
  }

  function groupHtml(group, linkIndex) {
    var collapsed = isCollapsed('g:' + group.id, group.collapsed);
    var body = '';
    var now = Date.now();
    if (group.kind) {
      var splitParents = splitExpiredNodes(group.parents || [], now);
      body = splitParents.active.map(function (parent, pi) {
        return parentHtml(group, parent, pi, linkIndex);
      }).join('');
      if (splitParents.expired.length) {
        var expOpenP = !!collapseState['e:' + group.id];
        body += '<button class="expired-toggle" type="button" data-role="toggle-expired" data-group-id="' + D.esc(group.id) + '" aria-expanded="' + expOpenP + '">' + (expOpenP ? '收起' : '展开') + '已到期项目（' + splitParents.expired.length + '）</button>';
        if (expOpenP) {
          body += splitParents.expired.map(function (parent, pi) { return parentHtml(group, parent, pi, linkIndex); }).join('');
        }
      }
    } else {
      var splitItems = splitExpiredNodes(group.items || [], now);
      body = splitItems.active.map(function (item) {
        return normalItemHtml(group, item, linkIndex);
      }).join('');
      if (splitItems.expired.length) {
        var expOpenI = !!collapseState['e:' + group.id];
        body += '<button class="expired-toggle" type="button" data-role="toggle-expired" data-group-id="' + D.esc(group.id) + '" aria-expanded="' + expOpenI + '">' + (expOpenI ? '收起' : '展开') + '已到期项目（' + splitItems.expired.length + '）</button>';
        if (expOpenI) {
          body += splitItems.expired.map(function (item) { return normalItemHtml(group, item, linkIndex); }).join('');
        }
      }
    }
    var metaAttr = group.kind ? ' data-group-meta' : '';
    return '<section class="group' + (collapsed ? ' is-collapsed' : '') + '" data-group-id="' + D.esc(group.id) + '"' +
      (group.kind ? ' data-kind="' + D.esc(group.kind) + '"' : '') + ' aria-label="' + D.esc(group.title) + '分组">' +
      '<div class="group-head-wrap">' +
      '<button class="group-head" type="button" aria-expanded="' + (!collapsed) + '" data-role="toggle-group" data-group-id="' + D.esc(group.id) + '">' +
      '<span class="group-title">' + D.esc(group.title) + '</span>' +
      '<span class="group-meta"' + metaAttr + '>' + D.esc(groupMeta(group)) + '</span>' +
      '<span class="group-chevron">' + ICONS.chevronDown + '</span>' +
      '</button>' +
      '<div class="group-tools">' +
      '<button class="icon-btn" type="button" aria-label="编辑分组' + D.esc(group.title) + '" data-role="edit-group" data-group-id="' + D.esc(group.id) + '">' + ICONS.pencil + '</button>' +
      '<button class="icon-btn price-del-btn" type="button" aria-label="删除分组' + D.esc(group.title) + '" data-role="del-group" data-group-id="' + D.esc(group.id) + '">' + ICONS.trash + '</button>' +
      '</div>' +
      '</div>' +
      '<div class="group-body">' + body +
      '<button class="add-sub add-item-btn" type="button" data-role="add-item" data-group-id="' + D.esc(group.id) + '">' +
      ICONS.plus + '添加项目</button>' +
      '</div>' +
      '</section>';
  }

  function render() {
    if (!isPricePage()) return;
    if (D.expireTimedPriceData) {
      try {
        D.expireTimedPriceData(Date.now());
      } catch (e) {
        // 忽略到期处理异常，避免影响价目表渲染
      }
    }
    var store = D.loadStore();
    var data = D.getPriceData(store);
    var cleared = D.priceDataCleared(store, data);
    var game = D.gameByKey(view.game);
    var groups = data[game.key] || [];

    var scroll = document.querySelector('.hscroll');
    if (scroll) {
      scroll.innerHTML = D.GAMES.map(function (g) {
        var st = D.priceStats(data[g.key] || []);
        var active = g.key === view.game;
        return '<a class="game-card' + (active ? ' is-active' : '') + '" href="price.html?game=' + g.key + '" data-price-game="' + g.key + '"' +
          (active ? ' aria-current="page"' : '') + '>' +
          '<span class="gc-name">' + D.esc(g.name) + '</span>' +
          '<span class="gc-meta">' + st.groups + ' 组 · ' + st.items + ' 项</span></a>';
      }).join('');
    }

    var head = document.querySelector('.price-head');
    var stat = D.priceStats(groups);
    if (head) {
      head.innerHTML = '<div class="grow">' +
        '<h1>' + D.esc(game.name) + '</h1>' +
        '<div class="sub">' + stat.groups + ' 个分组 · ' + stat.items + ' 个项目</div>' +
        '</div>' +
        '<button class="icon-btn" type="button" aria-label="编辑' + D.esc(game.name) + '游戏分类" data-price-edit-game>' + ICONS.pencil + '</button>';
    }

    Array.prototype.slice.call(document.querySelectorAll('.wrap > .group, .wrap > .android-empty-card')).forEach(function (el) { el.remove(); });

    var html = '';
    var linkIndex = D.buildLinkIndex ? D.buildLinkIndex(data, game.key) : {};
    if (cleared) {
      html += '<div class="android-empty-card">价目表数据已清空，可点击「新增分组」添加，或在设置中重置恢复。</div>';
    } else if (groups.length === 0) {
      html += '<div class="android-empty-card">该游戏还没有价目分组，点击「新增分组」创建。</div>';
    } else {
      html += groups.map(function (g) { return groupHtml(g, linkIndex); }).join('');
    }
    var addGroup = document.querySelector('.add-group');
    if (addGroup && addGroup.parentNode) {
      addGroup.hidden = false;
      addGroup.insertAdjacentHTML('beforebegin', html);
    }
    scheduleExpiry(data);
  }

  function scheduleExpiry(data) {
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
    if (!D.nextTimedExpiry) return;
    var next = D.nextTimedExpiry(data, Date.now());
    if (next === null) return;
    expiryTimer = setTimeout(function () {
      expiryTimer = null;
      render();
    }, Math.max(0, next - Date.now() + 50));
  }

  /* ==================== 编辑操作 ==================== */
  function withPriceData(mutator) {
    var data = loadPriceData();
    var groups = data[view.game] || [];
    var result = mutator(groups, data);
    if (result === false) return;
    savePriceData(data);
  }

  function onSubNameInput(input) {
    var subEl = input.closest('.sub-item');
    if (!subEl) return;
    withPriceData(function (groups) {
      var group = findGroup(groups, subEl.getAttribute('data-group-id'));
      var parent = findParent(group, subEl.getAttribute('data-parent-id'));
      var child = findChild(parent, subEl.getAttribute('data-id'));
      if (!child) return false;
      child.name = String(input.value);
    });
  }

  function onSubPriceInput(input) {
    var subEl = input.closest('.sub-item');
    if (!subEl) return;
    withPriceData(function (groups) {
      var group = findGroup(groups, subEl.getAttribute('data-group-id'));
      var parent = findParent(group, subEl.getAttribute('data-parent-id'));
      var child = findChild(parent, subEl.getAttribute('data-id'));
      if (!child) return false;
      child.price = String(input.value);
    });
    var list = input.closest('.sub-list');
    if (!list) return;
    var sum = 0;
    Array.prototype.slice.call(list.querySelectorAll('.sub-item')).forEach(function (row) {
      if (row.classList.contains('is-disabled')) return;
      var inp = row.querySelector('.sub-price');
      if (inp) sum += Math.max(0, parseFloat(inp.value) || 0);
    });
    var parentRow = list.previousElementSibling;
    var sumEl = parentRow ? parentRow.querySelector('[data-sum]') : null;
    if (sumEl) sumEl.textContent = fmtPrice(sum);
  }

  /** 子项价格变化后只刷新各项目 / 组合项的价格文字（含关联项目合计），不重建整个价目表 DOM。 */
  function refreshComputedPrices() {
    if (!isPricePage() || !D.buildLinkIndex) return;
    var data = loadPriceData();
    var index = D.buildLinkIndex(data, view.game);
    Array.prototype.slice.call(document.querySelectorAll('.price-item')).forEach(function (row) {
      var id = row.getAttribute('data-item-id') || row.getAttribute('data-parent-id');
      if (!id || !index[id]) return;
      var node = index[id].node;
      var linkedEl = row.querySelector('[data-linked-price]');
      if (linkedEl) linkedEl.textContent = D.centsToPrice(D.getEffectivePriceCents(index, node));
      var sumEl = row.querySelector('[data-sum]');
      if (sumEl) sumEl.textContent = D.centsToPrice(D.getEffectivePriceCents(index, node));
    });
  }

  function onUnitInput(input, feedback) {
    var def = input.getAttribute('data-default') || '';
    var val = String(input.value || '').replace(/\s+/g, '').slice(0, 4);
    var subEl = input.closest('.sub-item');
    var itemEl = input.closest('.price-item');
    var changed = false;
    withPriceData(function (groups) {
      if (subEl) {
        var group = findGroup(groups, subEl.getAttribute('data-group-id'));
        var parent = findParent(group, subEl.getAttribute('data-parent-id'));
        var child = findChild(parent, subEl.getAttribute('data-id'));
        if (!child) return false;
        child.unit = val;
        if (!child.unitDefault) child.unitDefault = def;
        changed = true;
      } else if (itemEl) {
        var g = findGroup(groups, itemEl.getAttribute('data-group-id'));
        var item = findItem(g, itemEl.getAttribute('data-item-id'));
        if (!item) return false;
        item.unit = val;
        if (!item.unitDefault) item.unitDefault = def;
        changed = true;
      } else {
        return false;
      }
    });
    if (changed && feedback) showToast(val ? '单位已更新：/' + val : '单位已清除', 1600);
  }

  /** 启用 / 停用项目、组合项或子项：停用后不参与合计、不出现在新建订单的价目选择器中。 */
  function toggleEnabled(el) {
    var kind = el.getAttribute('data-kind');
    var checked = !!el.checked;
    var changed = false;
    withPriceData(function (groups) {
      var group = findGroup(groups, el.getAttribute('data-group-id'));
      if (!group) return false;
      if (kind === 'item') {
        var item = findItem(group, el.getAttribute('data-item-id'));
        if (!item) return false;
        item.enabled = checked;
        changed = true;
      } else if (kind === 'parent') {
        var parent = findParent(group, el.getAttribute('data-parent-id'));
        if (!parent) return false;
        parent.enabled = checked;
        changed = true;
      } else if (kind === 'child') {
        var parentForChild = findParent(group, el.getAttribute('data-parent-id'));
        var child = findChild(parentForChild, el.getAttribute('data-id'));
        if (!child) return false;
        child.enabled = checked;
        changed = true;
      }
    });
    if (!changed) return;
    render();
    showToast(checked ? '已启用' : '已停用', 1400);
  }

  function deleteSub(subEl) {
    var label = '';
    withPriceData(function (groups) {
      var group = findGroup(groups, subEl.getAttribute('data-group-id'));
      var parent = findParent(group, subEl.getAttribute('data-parent-id'));
      var child = findChild(parent, subEl.getAttribute('data-id'));
      if (!child) return false;
      label = (child.name || '').trim() || '子项';
      parent.children = (parent.children || []).filter(function (c) { return c !== child; });
    });
    if (!label) return;
    render();
    showToast('已删除「' + label + '」，合计已更新', 1600);
  }

  function addSub(groupId, parentId) {
    var label = '';
    withPriceData(function (groups) {
      var group = findGroup(groups, groupId);
      var parent = findParent(group, parentId);
      if (!parent) return false;
      parent.children = parent.children || [];
      var isMap = group.kind === 'map';
      label = isMap ? '小地图' : '具体任务';
      var unit = parent.childUnit || (isMap ? '张' : '个');
      parent.children.push({
        id: 'sub-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        name: isMap ? '新小地图' : '新具体任务',
        price: '0',
        unit: unit
      });
      collapseState['p:' + parent.id] = false;
    });
    if (!label) return;
    render();
    showToast('已添加' + label + '，填写名称与价格', 1600);
  }

  /* ==================== 新增分组 / 新增价目项目 ==================== */
  var formState = null;

  function ensureFormSheet() {
    var sheet = document.getElementById('price-form-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'sheet-mask';
    sheet.id = 'price-form-sheet';
    sheet.hidden = true;
    sheet.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="price-form-title">' +
      '<div class="sheet-title" id="price-form-title">新增价目</div>' +
      '<div class="pf-form">' +
      '<label class="pf-field"><span class="pf-label" id="pf-name-label">名称</span>' +
      '<input class="pf-input" id="pf-name" type="text" maxlength="30" autocomplete="off"></label>' +
      '<div class="pf-row" id="pf-price-row">' +
      '<label class="pf-field" id="pf-price-field"><span class="pf-label">价格（元）</span>' +
      '<input class="pf-input" id="pf-price" type="text" inputmode="decimal" value="0"></label>' +
      '<label class="pf-field" id="pf-unit-field"><span class="pf-label" id="pf-unit-label">单位</span>' +
      '<input class="pf-input" id="pf-unit" type="text" maxlength="4" value="个"></label>' +
      '</div>' +
      '<label class="pf-check" id="pf-free-field"><input type="checkbox" id="pf-free"> 免费项目</label>' +
      '<label class="pf-field" id="pf-meta-field"><span class="pf-label">说明（选填）</span>' +
      '<input class="pf-input" id="pf-meta" type="text" maxlength="30" placeholder="例如：按月 · 每日清体力"></label>' +
      '<label class="pf-field" id="pf-tag-category-field"><span class="pf-label">类型标签（选填）</span>' +
      '<input class="pf-input" id="pf-tag-category" type="text" maxlength="20" placeholder="如：主线 / 支线 / 日常 / 周常 / 活动" autocomplete="off"></label>' +
      '<div class="pf-field" id="pf-tag-timed-field"><span class="pf-label">限时标签</span>' +
      '<label class="pf-check pf-timed-check"><input type="checkbox" id="pf-tag-timed"> 到期后自动停用并下移折叠</label>' +
      '<input class="pf-input" id="pf-tag-expires" type="datetime-local" step="1"></div>' +
      '<div class="pf-link-section" id="pf-link-section" hidden>' +
      '<div class="pf-label">关联其他代肝项目（可多选）</div>' +
      '<div class="pf-link-tools">' +
      '<input class="pf-input" id="pf-link-search" type="search" placeholder="搜索项目 / 分组 / 子项" aria-label="搜索关联项目" autocomplete="off">' +
      '<select class="pf-input pf-link-sort" id="pf-link-sort" aria-label="关联项目排序">' +
      '<option value="group">按分组</option><option value="price">按价格</option><option value="alpha">按字母</option>' +
      '</select>' +
      '</div>' +
      '<div class="pf-link-picker" id="pf-link-picker"></div>' +
      '<div class="pf-link-summary" id="pf-link-summary"></div>' +
      '<label class="pf-check"><input type="checkbox" id="pf-allow-linked-qty"> 关联时允许设置数量</label>' +
      '<label class="pf-check"><input type="checkbox" id="pf-allow-linked-child"> 关联时允许选择子项目</label>' +
      '</div>' +
      '<div class="pf-error" id="pf-error" role="alert"></div>' +
      '</div>' +
      '<div class="sheet-actions">' +
      '<button class="btn btn--ghost" type="button" data-pf-cancel>取消</button>' +
      '<button class="btn btn--primary" type="button" data-pf-ok>保存</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(sheet);
    return sheet;
  }

  function openPriceForm(mode, groupId) {
    var sheet = ensureFormSheet();
    var target = groupId && typeof groupId === 'object' ? groupId : { groupId: groupId || null };
    var gid = target.groupId || null;
    formState = { mode: mode, groupId: gid, itemId: target.itemId || null, parentId: target.parentId || null, childId: target.childId || null };
    var groupsNow = loadPriceData()[view.game] || [];
    var groupNow = gid ? findGroup(groupsNow, gid) : null;
    var isEditGroup = mode === 'edit-group';
    var isEditItem = mode === 'edit-item';
    var isEditParent = mode === 'edit-parent';
    var isEditChild = mode === 'edit-child';
    var isGroupForm = mode === 'group' || isEditGroup;
    var isParentForm = isEditParent || (mode === 'item' && !!(groupNow && groupNow.kind));
    var title = document.getElementById('price-form-title');
    var err = document.getElementById('pf-error');
    var nameLabel = document.getElementById('pf-name-label');
    var priceRow = document.getElementById('pf-price-row');
    var priceField = document.getElementById('pf-price-field');
    var unitLabel = document.getElementById('pf-unit-label');
    var freeField = document.getElementById('pf-free-field');
    var metaField = document.getElementById('pf-meta-field');
    var nameInput = document.getElementById('pf-name');
    var priceInput = document.getElementById('pf-price');
    var unitInput = document.getElementById('pf-unit');
    var metaInput = document.getElementById('pf-meta');
    var freeInput = document.getElementById('pf-free');
    var defaultUnit = isParentForm && groupNow ? (groupNow.kind === 'map' ? '张' : '个') : '个';
    var prefillName = '';
    var prefillPrice = '0';
    var prefillUnit = defaultUnit;
    var prefillMeta = '';
    var prefillFree = false;
    var prefillTags = [];
    var linkNode = null;
    if (isEditGroup) {
      if (!groupNow) return;
      prefillName = groupNow.title || '';
    } else if (isEditItem) {
      var editItem = findItem(groupNow, formState.itemId);
      if (!editItem) return;
      prefillName = editItem.name || '';
      prefillPrice = editItem.free ? '' : editItem.price || '0';
      prefillUnit = typeof editItem.unit === 'string' ? editItem.unit : editItem.unitDefault || '个';
      prefillMeta = editItem.meta || '';
      prefillFree = !!editItem.free;
      prefillTags = D.normalizePriceTags(editItem.tags || []);
      linkNode = editItem;
    } else if (isEditParent) {
      var editParent = findParent(groupNow, formState.parentId);
      if (!editParent) return;
      prefillName = editParent.name || '';
      prefillUnit = editParent.childUnit || defaultUnit;
      prefillTags = D.normalizePriceTags(editParent.tags || []);
      linkNode = editParent;
    } else if (isEditChild) {
      var editParentForChild = findParent(groupNow, formState.parentId);
      var editChild = findChild(editParentForChild, formState.childId);
      if (!editChild) return;
      prefillName = editChild.name || '';
      prefillPrice = editChild.price !== undefined && editChild.price !== null ? String(editChild.price) : '0';
      prefillUnit = typeof editChild.unit === 'string' ? editChild.unit : editParentForChild.childUnit || defaultUnit;
      prefillTags = D.normalizePriceTags(editChild.tags || []);
    }
    if (title) {
      title.textContent = mode === 'group'
        ? '新增价目分组'
        : isEditGroup
          ? '编辑价目分组'
          : isEditParent
            ? '编辑组合项'
            : isEditChild
              ? '编辑子项目'
            : isEditItem
              ? '编辑价目项目'
              : '新增价目项目';
    }
    if (nameLabel) nameLabel.textContent = isGroupForm ? '分组名称' : isEditParent ? '组合项名称' : isEditChild ? '子项名称' : '项目名称';
    if (priceRow) priceRow.hidden = isGroupForm;
    if (priceField) priceField.hidden = isParentForm || prefillFree;
    if (unitLabel) unitLabel.textContent = isParentForm ? '子项单位' : '单位';
    if (freeField) freeField.hidden = isGroupForm || isParentForm || isEditChild;
    if (metaField) metaField.hidden = isGroupForm || isParentForm || isEditChild;
    if (nameInput) nameInput.value = prefillName;
    if (priceInput) priceInput.value = prefillPrice;
    if (unitInput) unitInput.value = prefillUnit;
    if (metaInput) metaInput.value = prefillMeta;
    if (freeInput) freeInput.checked = prefillFree;
    var tagCategoryField = document.getElementById('pf-tag-category-field');
    var tagTimedField = document.getElementById('pf-tag-timed-field');
    var tagCategoryInput = document.getElementById('pf-tag-category');
    var tagTimedInput = document.getElementById('pf-tag-timed');
    var tagExpiresInput = document.getElementById('pf-tag-expires');
    var tagCat = D.getCategoryTag({ tags: prefillTags });
    var tagTimed = D.getTimedTag({ tags: prefillTags });
    var allowTimedTag = !isGroupForm && !isEditChild;
    if (tagCategoryField) tagCategoryField.hidden = isGroupForm;
    if (tagTimedField) tagTimedField.hidden = !allowTimedTag;
    if (tagCategoryInput) tagCategoryInput.value = tagCat ? tagCat.label : '';
    if (tagTimedInput) tagTimedInput.checked = !!tagTimed;
    if (tagExpiresInput) {
      tagExpiresInput.value = tagTimed ? localDateTimeValue(tagTimed.expiresAt) : '';
      tagExpiresInput.hidden = !tagTimed;
    }
    var allowLinkSection = !isGroupForm && !isEditChild;
    formState.linked = {
      ids: linkNode ? D.getLinkedIds(linkNode).slice() : [],
      quantities: linkNode && linkNode.linkedItemQuantities ? JSON.parse(JSON.stringify(linkNode.linkedItemQuantities)) : {},
      childIds: linkNode && linkNode.linkedItemChildIds ? JSON.parse(JSON.stringify(linkNode.linkedItemChildIds)) : {},
      expanded: {},
      keyword: '',
      sort: 'group'
    };
    var existingOverrides = linkNode && linkNode.linkedItemOverrides ? JSON.parse(JSON.stringify(linkNode.linkedItemOverrides)) : {};
    var overrideInputs = {};
    Object.keys(existingOverrides).forEach(function (oid) {
      var ov = existingOverrides[oid] || {};
      var priceVal = ov.priceType === 'fixed' ? String(ov.price || '') : ov.priceType === 'free' ? '0' : ov.priceType === 'range' ? String(ov.minPrice || '') : '';
      overrideInputs[oid] = { price: priceVal, unit: typeof ov.unit === 'string' ? ov.unit : '' };
      overrideInputs[oid].followUnit = !(typeof ov.unit === 'string');
    });
    formState.linked.overrides = existingOverrides;
    formState.linked.overrideInputs = overrideInputs;
    formState.allowLinkedQuantity = linkNode ? !!linkNode.allowLinkedQuantity : false;
    formState.allowLinkedChildSelection = linkNode ? !!linkNode.allowLinkedChildSelection : false;
    var linkSection = document.getElementById('pf-link-section');
    if (linkSection) linkSection.hidden = !allowLinkSection;
    var linkSearchEl = document.getElementById('pf-link-search');
    if (linkSearchEl) linkSearchEl.value = '';
    var linkSortEl = document.getElementById('pf-link-sort');
    if (linkSortEl) linkSortEl.value = 'group';
    var allowQtyEl = document.getElementById('pf-allow-linked-qty');
    if (allowQtyEl) allowQtyEl.checked = !!formState.allowLinkedQuantity;
    var allowChildEl = document.getElementById('pf-allow-linked-child');
    if (allowChildEl) allowChildEl.checked = !!formState.allowLinkedChildSelection;
    if (allowLinkSection) renderLinkSection();
    if (err) err.textContent = '';
    sheet.hidden = false;
    // 立即聚焦名称输入框：不再延迟 30ms，避免用户（或自动化输入）刚点到其他输入框时焦点被抢走、文字输到名称框
    if (nameInput) {
      try { nameInput.focus({ preventScroll: true }); } catch (eFocus) { nameInput.focus(); }
    }
  }

  function closePriceForm() {
    var sheet = document.getElementById('price-form-sheet');
    if (sheet) sheet.hidden = true;
    formState = null;
  }

  function linkLinksBackTo(index, startId, sourceId) {
    var stack = [startId];
    var seen = {};
    while (stack.length) {
      var id = stack.pop();
      if (!id || seen[id]) continue;
      seen[id] = true;
      if (id === sourceId) return true;
      var entry = index[id];
      if (!entry) continue;
      D.getLinkedIds(entry.node).forEach(function (lid) { stack.push(lid); });
    }
    return false;
  }

  function linkLeafName(index, target, leafId) {
    var name = '';
    (target.children || []).forEach(function (c) { if (c.id === leafId) name = c.name; });
    if (!name && index[leafId]) name = index[leafId].node.name || '';
    return name || leafId;
  }

  function linkTargetLeaves(index, target) {
    var out = [];
    var seen = {};
    D.getTargetUnits(index, target, 1, {}, null).forEach(function (u) {
      if (seen[u.id]) return;
      seen[u.id] = true;
      out.push({ id: u.id, name: linkLeafName(index, target, u.id), cents: u.cents * u.multiplier });
    });
    return out;
  }

  function linkTargetHasContent(target) {
    return (target.children && target.children.length > 0) || D.getLinkedIds(target).length > 0;
  }

  function currentLinkSource() {
    var lk = formState && formState.linked ? formState.linked : { ids: [], quantities: {}, childIds: {} };
    var overrides = {};
    (lk.ids || []).forEach(function (id) {
      var inp = lk.overrideInputs && lk.overrideInputs[id];
      if (!inp) return;
      var o = {};
      var priceRaw = String(inp.price === undefined || inp.price === null ? '' : inp.price).trim();
      if (priceRaw !== '') {
        o.priceType = 'fixed';
        o.price = D.centsToPrice(D.priceToCents(priceRaw));
      }
      if (inp.followUnit === false) o.unit = String(inp.unit === undefined || inp.unit === null ? '' : inp.unit).trim().slice(0, 10);
      if (o.priceType || o.unit !== undefined) overrides[id] = o;
    });
    return {
      linkedItemIds: lk.ids || [],
      linkedItemQuantities: lk.quantities || {},
      linkedItemChildIds: lk.childIds || {},
      linkedItemOverrides: overrides
    };
  }

  function updateLinkSummary() {
    var el = document.getElementById('pf-link-summary');
    if (!el || !formState || !formState.linked) return;
    var data = loadPriceData();
    var index = D.buildLinkIndex(data, view.game);
    var lk = formState.linked;
    var source = currentLinkSource();
    var total = 0;
    lk.ids.forEach(function (id) {
      var entry = index[id];
      if (entry) total += D.getLinkedTargetCents(index, source, entry.node, {});
    });
    if (!lk.ids.length) {
      el.textContent = '未关联项目：可手动填写价格或添加子项。';
      return;
    }
    el.innerHTML = '已关联 ' + lk.ids.length + ' 个项目：' + D.esc(D.linkedSummaryText(index, source)) +
      '；当前合计 <b>¥' + D.esc(D.centsToPrice(total)) + '</b>';
  }

  function renderLinkSection() {
    if (!formState || !formState.linked) return;
    var section = document.getElementById('pf-link-section');
    if (!section || section.hidden) return;
    var picker = document.getElementById('pf-link-picker');
    if (!picker) return;
    var data = loadPriceData();
    var index = D.buildLinkIndex(data, view.game);
    var lk = formState.linked;
    var selfId = formState.itemId || formState.parentId || '__new__';
    var kw = String(lk.keyword || '').trim().toLowerCase();
    var candidates = [];
    Object.keys(index).forEach(function (id) {
      if (id === selfId) return;
      var entry = index[id];
      if (linkLinksBackTo(index, id, selfId)) return;
      var target = entry.node;
      if (kw) {
        var hay = [target.name || '', entry.group ? entry.group.title || '' : '', target.kindLabel || ''];
        var cat = D.getCategoryTag(target);
        if (cat && cat.label) hay.push(cat.label);
        (target.children || []).forEach(function (c) { hay.push(c.name || ''); });
        if (hay.join(' ').toLowerCase().indexOf(kw) < 0) return;
      }
      candidates.push({ id: id, entry: entry });
    });
    var sortMode = lk.sort || 'group';
    candidates.sort(function (a, b) {
      var ta = a.entry.node;
      var tb = b.entry.node;
      if (sortMode === 'price') return D.getEffectivePriceCents(index, ta) - D.getEffectivePriceCents(index, tb);
      if (sortMode === 'alpha') return String(ta.name || '').localeCompare(String(tb.name || ''), 'zh-CN');
      var ga = a.entry.group ? a.entry.group.title || '' : '';
      var gb = b.entry.group ? b.entry.group.title || '' : '';
      return ga.localeCompare(gb, 'zh-CN');
    });
    if (!candidates.length) {
      picker.innerHTML = '<div class="pf-link-empty">暂无可关联的顶层代肝项目</div>';
      updateLinkSummary();
      return;
    }
    var html = '';
    candidates.forEach(function (cand) {
      var target = cand.entry.node;
      var id = cand.id;
      var checked = lk.ids.indexOf(id) >= 0;
      var hasContent = linkTargetHasContent(target);
      var leaves = hasContent ? linkTargetLeaves(index, target) : [];
      var childMatched = !!kw && leaves.some(function (l) { return l.name.toLowerCase().indexOf(kw) >= 0; }) &&
        String(target.name || '').toLowerCase().indexOf(kw) < 0;
      var expanded = childMatched || !!lk.expanded[id];
      var selectedChildIds = Array.isArray(lk.childIds[id]) ? lk.childIds[id] : leaves.map(function (l) { return l.id; });
      var groupTitle = cand.entry.group ? cand.entry.group.title || '' : '';
      var priceText = D.centsToPrice(D.getEffectivePriceCents(index, target));
      var unitText = typeof target.unit === 'string' ? target.unit : target.childUnit || '';
      html += '<div class="pf-link-option' + (checked ? ' is-checked' : '') + '" data-target-id="' + D.esc(id) + '">' +
        '<div class="pf-link-row">' +
        (hasContent
          ? '<button class="pf-link-expand" type="button" data-role="link-expand" data-target-id="' + D.esc(id) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-label="' + (expanded ? '收起' : '展开') + '子项目 ' + D.esc(target.name) + '">' + (expanded ? '▾' : '▸') + '</button>'
          : '<span class="pf-link-expand-spacer"></span>') +
        '<label class="pf-link-main"><input type="checkbox" data-role="link-toggle" data-target-id="' + D.esc(id) + '" ' + (checked ? 'checked ' : '') + 'aria-label="关联 ' + D.esc(target.name) + '">' +
        '<span class="pf-link-info"><span class="pf-link-name">' + (groupTitle ? D.esc(groupTitle) + ' · ' : '') + D.esc(target.name) + (target.enabled === false ? '（已停用）' : '') +
        (target.allowLinkedQuantity ? '<span class="kind-badge">可设数量</span>' : '') + (target.allowLinkedChildSelection ? '<span class="kind-badge">可选子项</span>' : '') +
        '</span><span class="pf-link-price">¥' + D.esc(priceText) + (unitText ? ' / ' + D.esc(unitText) : '') + '</span></span></label>' +
        (checked && target.allowLinkedQuantity
          ? '<label class="pf-link-qty">数量<input type="number" min="1" max="999" step="1" data-role="link-qty" data-target-id="' + D.esc(id) + '" value="' + D.getLinkedQty(target, { linkedItemQuantities: lk.quantities }) + '" aria-label="关联 ' + D.esc(target.name) + ' 数量"></label>'
          : '') +
        '</div>';
      if (checked) {
        var ovInp = (lk.overrideInputs && lk.overrideInputs[id]) || { price: '', unit: '', followUnit: true };
        var followUnit = ovInp.followUnit !== false;
        html += '<div class="pf-link-override-row">' +
          '<label class="pf-link-override">自定义单价<input type="text" inputmode="decimal" autocomplete="off" data-role="link-override-price" data-target-id="' + D.esc(id) + '" value="' + D.esc(ovInp.price || '') + '" placeholder="跟随 ¥' + D.esc(priceText) + '" aria-label="关联 ' + D.esc(target.name) + ' 自定义单价"></label>' +
          '<label class="pf-link-override pf-link-unit-follow"><input type="checkbox" data-role="link-unit-follow" data-target-id="' + D.esc(id) + '" ' + (followUnit ? 'checked ' : '') + 'aria-label="关联 ' + D.esc(target.name) + ' 跟随单位">跟随单位</label>' +
          (followUnit ? '' : '<label class="pf-link-override">单位<input type="text" maxlength="10" autocomplete="off" data-role="link-override-unit" data-target-id="' + D.esc(id) + '" value="' + D.esc(ovInp.unit || '') + '" placeholder="留空表示不显示单位" aria-label="关联 ' + D.esc(target.name) + ' 自定义单位"></label>') +
          '</div>';
      }
      if (hasContent && expanded) {
        var count = leaves.filter(function (l) { return selectedChildIds.indexOf(l.id) >= 0; }).length;
        html += '<div class="pf-link-children">' +
          '<div class="pf-link-children-head">' + (checked
            ? '选择要包含的子项目（已选 ' + count + '/' + leaves.length + '）'
            : '子项目预览（共 ' + leaves.length + ' 个，勾选子项后将自动关联该项目）') + '</div>' +
          leaves.map(function (l) {
            var childChecked = checked ? selectedChildIds.indexOf(l.id) >= 0 : false;
            return '<label class="pf-link-child"><input type="checkbox" data-role="link-child" data-target-id="' + D.esc(id) + '" data-child-id="' + D.esc(l.id) + '" ' + (childChecked ? 'checked ' : '') + 'aria-label="关联子项目 ' + D.esc(l.name) + '"><span>' + D.esc(l.name) + '</span><span class="mono-num">¥' + D.esc(D.centsToPrice(l.cents)) + '</span></label>';
          }).join('') +
          '</div>';
      }
      html += '</div>';
    });
    picker.innerHTML = html;
    updateLinkSummary();
  }

  function applyLinkFieldsToNode(node) {
    if (!formState || !formState.linked || !node) return;
    var lk = formState.linked;
    var ids = Array.isArray(lk.ids) ? lk.ids.slice() : [];
    node.linkedItemIds = ids;
    var quantities = {};
    ids.forEach(function (id) {
      var q = Math.max(1, Math.min(999, Math.round(Number(lk.quantities[id]) || 1)));
      if (q > 1) quantities[id] = q;
    });
    node.linkedItemQuantities = quantities;
    var childIds = {};
    ids.forEach(function (id) {
      if (Array.isArray(lk.childIds[id])) childIds[id] = lk.childIds[id].slice();
    });
    node.linkedItemChildIds = childIds;
    var overrides = {};
    var inputs = lk.overrideInputs || {};
    ids.forEach(function (id) {
      var inp = inputs[id];
      if (!inp) return;
      var priceRaw = String(inp.price === undefined || inp.price === null ? '' : inp.price).trim();
      var unitVal = String(inp.unit === undefined || inp.unit === null ? '' : inp.unit).trim().slice(0, 10);
      var o = {};
      if (priceRaw !== '') {
        o.priceType = 'fixed';
        o.price = D.centsToPrice(D.priceToCents(priceRaw));
      }
      if (inp.followUnit === false) o.unit = unitVal;
      if (o.priceType || o.unit) overrides[id] = o;
    });
    node.linkedItemOverrides = overrides;
    node.allowLinkedQuantity = !!formState.allowLinkedQuantity;
    node.allowLinkedChildSelection = !!formState.allowLinkedChildSelection;
  }

  function submitPriceForm() {
    if (!formState) return;
    var nameInput = document.getElementById('pf-name');
    var err = document.getElementById('pf-error');
    var name = nameInput ? String(nameInput.value || '').trim() : '';
    if (!name) {
      if (err) err.textContent = '请填写名称';
      return;
    }
    var mode = formState.mode;
    var groupId = formState.groupId;
    if (mode === 'group') {
      var data = loadPriceData();
      var groups = data[view.game] || [];
      var gid = 'g-' + Date.now().toString(36) + Math.floor(Math.random() * 100);
      groups.push({ id: gid, title: name, collapsed: false, kind: '', items: [] });
      savePriceData(data);
      collapseState['g:' + gid] = false;
      closePriceForm();
      render();
      showToast('已新增分组「' + name + '」', 1600);
      return;
    }
    if (mode === 'edit-group') {
      var updatedGroup = false;
      withPriceData(function (groups) {
        var group = findGroup(groups, groupId);
        if (!group) return false;
        group.title = name;
        updatedGroup = true;
      });
      if (!updatedGroup) return;
      closePriceForm();
      render();
      showToast('已更新分组「' + name + '」', 1600);
      return;
    }
    var unitInputEl = document.getElementById('pf-unit');
    var rawUnit = (unitInputEl ? String(unitInputEl.value || '') : '').replace(/\s+/g, '').slice(0, 4);
    var priceInput = document.getElementById('pf-price');
    var metaInput = document.getElementById('pf-meta');
    var freeInput = document.getElementById('pf-free');
    var tagCategoryEl = document.getElementById('pf-tag-category');
    var tagTimedEl = document.getElementById('pf-tag-timed');
    var tagExpiresEl = document.getElementById('pf-tag-expires');
    var tagCategoryVal = tagCategoryEl ? String(tagCategoryEl.value || '').trim() : '';
    var allowTimedTag = mode !== 'edit-child';
    var tagTimedFieldEl = document.getElementById('pf-tag-timed-field');
    var tagTimedOn = !!(allowTimedTag && tagTimedEl && tagTimedFieldEl && !tagTimedFieldEl.hidden && tagTimedEl.checked);
    var tagExpiresIso = '';
    if (tagTimedOn) {
      var tagExpiresRaw = tagExpiresEl ? String(tagExpiresEl.value || '') : '';
      var tagExpiresMs = tagExpiresRaw ? new Date(tagExpiresRaw).getTime() : NaN;
      if (!isFinite(tagExpiresMs)) {
        if (err) err.textContent = '请选择限时到期时间';
        return;
      }
      tagExpiresIso = new Date(tagExpiresMs).toISOString();
    }
    var formTags = D.normalizePriceTags(
      (tagCategoryVal ? [{ type: 'category', label: tagCategoryVal }] : []).concat(
        tagTimedOn ? [{ type: 'timed', expiresAt: tagExpiresIso }] : []
      )
    );
    if (mode === 'edit-parent') {
      var updatedParent = false;
      var parentUnit = rawUnit || '个';
      withPriceData(function (groups) {
        var group = findGroup(groups, groupId);
        var parent = findParent(group, formState.parentId);
        if (!parent) return false;
        parent.name = name;
        parent.childUnit = parentUnit;
        parent.tags = formTags;
        applyLinkFieldsToNode(parent);
        updatedParent = true;
      });
      if (!updatedParent) return;
      closePriceForm();
      render();
      showToast('已更新组合项「' + name + '」', 1600);
      return;
    }
    if (mode === 'item') {
      var currentGroup = findGroup(loadPriceData()[view.game] || [], groupId);
      if (currentGroup && currentGroup.kind) {
        var parentUnitAdd = rawUnit || (currentGroup.kind === 'map' ? '张' : '个');
        var itemIdAdd = 'item-' + Date.now().toString(36) + Math.floor(Math.random() * 100);
        var addedParent = false;
        withPriceData(function (groups) {
          var group = findGroup(groups, groupId);
          if (!group) return false;
          var isMap = group.kind === 'map';
          group.parents = group.parents || [];
          group.parents.push({
            id: itemIdAdd,
            name: name,
            kindLabel: isMap ? '大地图' : '任务类型',
            childLabel: isMap ? '小地图' : '具体任务',
            childUnit: parentUnitAdd,
            collapsed: false,
            children: [],
            tags: formTags
          });
          applyLinkFieldsToNode(group.parents[group.parents.length - 1]);
          addedParent = true;
        });
        if (!addedParent) return;
        closePriceForm();
        render();
        showToast('已新增项目「' + name + '」', 1600);
        return;
      }
    }
    var isFree = !!(freeInput && freeInput.checked);
    var price = 0;
    var rawPrice = String(priceInput ? priceInput.value : '0').replace(/\s+/g, '');
    if (!isFree) {
      price = parseFloat(rawPrice);
      if (!isFinite(price) || price < 0) {
        if (err) err.textContent = '请输入有效的价格';
        return;
      }
    }
    var unit = rawUnit;
    var meta = metaInput ? String(metaInput.value || '').trim() : '';
    if (mode === 'edit-child') {
      var updatedChild = false;
      withPriceData(function (groups) {
        var group = findGroup(groups, groupId);
        var parent = findParent(group, formState.parentId);
        var child = findChild(parent, formState.childId);
        if (!child) return false;
        child.name = name;
        child.price = String(price);
        child.unit = unit;
        child.tags = formTags;
        if (typeof child.unitDefault !== 'string') child.unitDefault = unit;
        updatedChild = true;
      });
      if (!updatedChild) return;
      closePriceForm();
      render();
      showToast('已更新子项目「' + name + '」', 1600);
      return;
    }
    if (mode === 'edit-item') {
      var updatedItem = false;
      withPriceData(function (groups) {
        var group = findGroup(groups, groupId);
        var item = findItem(group, formState.itemId);
        if (!item) return false;
        item.name = name;
        item.meta = meta;
        item.free = isFree;
        item.price = isFree ? '' : String(price);
        item.unit = unit;
        item.tags = formTags;
        applyLinkFieldsToNode(item);
        if (!item.unitDefault) item.unitDefault = unit;
        updatedItem = true;
      });
      if (!updatedItem) return;
      closePriceForm();
      render();
      showToast('已更新项目「' + name + '」', 1600);
      return;
    }
    var itemId = 'item-' + Date.now().toString(36) + Math.floor(Math.random() * 100);
    var saved = false;
    withPriceData(function (groups) {
      var group = findGroup(groups, groupId);
      if (!group) return false;
      group.items = group.items || [];
      group.items.push({
        id: itemId,
        name: name,
        meta: meta,
        price: isFree ? '' : String(price),
        unit: unit,
        unitDefault: unit,
        free: isFree,
        tags: formTags
      });
      applyLinkFieldsToNode(group.items[group.items.length - 1]);
      saved = true;
    });
    if (!saved) return;
    closePriceForm();
    render();
    showToast('已新增项目「' + name + '」', 1600);
  }

  /* ==================== 删除确认（分组 / 项目 / 组合项） ==================== */
  var priceDeleteState = null;

  function ensurePriceConfirmSheet() {
    var sheet = document.getElementById('price-confirm-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'sheet-mask';
    sheet.id = 'price-confirm-sheet';
    sheet.hidden = true;
    sheet.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="price-confirm-title">' +
      '<div class="sheet-title" id="price-confirm-title">确认删除</div>' +
      '<p class="sheet-desc" id="price-confirm-desc"></p>' +
      '<div class="sheet-actions">' +
      '<button class="btn btn--ghost" type="button" data-pc-cancel>取消</button>' +
      '<button class="btn order-delete-confirm" type="button" data-pc-ok>确认删除</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(sheet);
    return sheet;
  }

  function askPriceDelete(kind, groupId, targetId, label) {
    var sheet = ensurePriceConfirmSheet();
    var title = document.getElementById('price-confirm-title');
    var desc = document.getElementById('price-confirm-desc');
    var kindLabel = kind === 'group' ? '分组' : kind === 'parent' ? '组合项' : '项目';
    if (title) title.textContent = '删除' + kindLabel + '「' + label + '」？';
    if (desc) {
      desc.textContent = kind === 'group'
        ? '删除后该分组及其下的全部价目项目、子项将从价目表移除，不可恢复。'
        : '删除后该项目将从价目表移除，不可恢复；已保存订单中的价格快照不受影响。';
    }
    priceDeleteState = { kind: kind, groupId: groupId, targetId: targetId, label: label };
    sheet.hidden = false;
  }

  function closePriceDelete() {
    var sheet = document.getElementById('price-confirm-sheet');
    if (sheet) sheet.hidden = true;
    priceDeleteState = null;
  }

  function performPriceDelete() {
    var st = priceDeleteState;
    closePriceDelete();
    if (!st) return;
    var removed = false;
    var removedIds = {};
    function markNode(node) {
      if (!node) return;
      if (node.id) removedIds[node.id] = true;
      (node.children || []).forEach(function (c) { if (c && c.id) removedIds[c.id] = true; });
    }
    function cleanLinks(groups) {
      (groups || []).forEach(function (group) {
        if (!group) return;
        var nodes = group.kind ? (group.parents || []) : (group.items || []);
        nodes.forEach(function (node) {
          if (!node || !Array.isArray(node.linkedItemIds)) return;
          node.linkedItemIds = node.linkedItemIds.filter(function (id) { return !removedIds[id]; });
          if (node.linkedItemQuantities) {
            Object.keys(node.linkedItemQuantities).forEach(function (id) { if (removedIds[id]) delete node.linkedItemQuantities[id]; });
          }
          if (node.linkedItemChildIds) {
            Object.keys(node.linkedItemChildIds).forEach(function (id) { if (removedIds[id]) delete node.linkedItemChildIds[id]; });
          }
        });
      });
    }
    withPriceData(function (groups) {
      if (st.kind === 'group') {
        var idx = -1;
        for (var i = 0; i < groups.length; i++) {
          if (groups[i].id === st.groupId) { idx = i; break; }
        }
        if (idx < 0) return false;
        var delGroup = groups[idx];
        (delGroup.items || []).forEach(markNode);
        (delGroup.parents || []).forEach(markNode);
        groups.splice(idx, 1);
        cleanLinks(groups);
        removed = true;
        return;
      }
      var group = findGroup(groups, st.groupId);
      if (!group) return false;
      if (st.kind === 'parent') {
        var delParent = findParent(group, st.targetId);
        markNode(delParent);
        var before = (group.parents || []).length;
        group.parents = (group.parents || []).filter(function (p) { return p.id !== st.targetId; });
        removed = group.parents.length < before;
      } else {
        markNode(findItem(group, st.targetId));
        var beforeItems = (group.items || []).length;
        group.items = (group.items || []).filter(function (it) { return it.id !== st.targetId; });
        removed = group.items.length < beforeItems;
      }
      cleanLinks(groups);
    });
    if (!removed) return;
    render();
    var kindLabel = st.kind === 'group' ? '分组' : st.kind === 'parent' ? '组合项' : '项目';
    showToast('已删除' + kindLabel + '「' + st.label + '」', 1600);
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      var gameCard = t.closest('.hscroll .game-card[data-price-game]');
      if (gameCard) {
        e.preventDefault();
        view.game = gameCard.getAttribute('data-price-game') || 'endfield';
        try {
          history.replaceState(null, '', 'price.html?game=' + encodeURIComponent(view.game));
        } catch (err) {
          // ignore
        }
        render();
        return;
      }
      if (t.closest('[data-price-edit-game]')) {
        showToast('编辑游戏分类：' + D.gameByKey(view.game).name, 1600);
        return;
      }
      if (t.closest('[data-pc-cancel]')) {
        closePriceDelete();
        return;
      }
      var priceConfirmSheet = document.getElementById('price-confirm-sheet');
      if (priceConfirmSheet && t === priceConfirmSheet) {
        closePriceDelete();
        return;
      }
      if (t.closest('[data-pc-ok]')) {
        performPriceDelete();
        return;
      }
      var editGroupBtn = t.closest('[data-role="edit-group"]');
      if (editGroupBtn) {
        openPriceForm('edit-group', { groupId: editGroupBtn.getAttribute('data-group-id') });
        return;
      }
      var delGroupBtn = t.closest('[data-role="del-group"]');
      if (delGroupBtn) {
        var delGid = delGroupBtn.getAttribute('data-group-id');
        var delGroup = findGroup(loadPriceData()[view.game] || [], delGid);
        if (delGroup) askPriceDelete('group', delGid, null, delGroup.title || '分组');
        return;
      }
      var editItemBtn = t.closest('[data-role="edit-item"]');
      if (editItemBtn) {
        openPriceForm('edit-item', {
          groupId: editItemBtn.getAttribute('data-group-id'),
          itemId: editItemBtn.getAttribute('data-item-id')
        });
        return;
      }
      var editChildBtn = t.closest('[data-role="edit-child"]');
      if (editChildBtn) {
        openPriceForm('edit-child', {
          groupId: editChildBtn.getAttribute('data-group-id'),
          parentId: editChildBtn.getAttribute('data-parent-id'),
          childId: editChildBtn.getAttribute('data-id')
        });
        return;
      }
      var delItemBtn = t.closest('[data-role="del-item"]');
      if (delItemBtn) {
        var delItemGroup = findGroup(loadPriceData()[view.game] || [], delItemBtn.getAttribute('data-group-id'));
        var delItem = findItem(delItemGroup, delItemBtn.getAttribute('data-item-id'));
        if (delItem) askPriceDelete('item', delItemGroup.id, delItem.id, delItem.name || '项目');
        return;
      }
      var editParentBtn = t.closest('[data-role="edit-parent"]');
      if (editParentBtn) {
        openPriceForm('edit-parent', {
          groupId: editParentBtn.getAttribute('data-group-id'),
          parentId: editParentBtn.getAttribute('data-parent-id')
        });
        return;
      }
      var delParentBtn = t.closest('[data-role="del-parent"]');
      if (delParentBtn) {
        var delParentGroup = findGroup(loadPriceData()[view.game] || [], delParentBtn.getAttribute('data-group-id'));
        var delParent = findParent(delParentGroup, delParentBtn.getAttribute('data-parent-id'));
        if (delParent) askPriceDelete('parent', delParentGroup.id, delParent.id, delParent.name || '组合项');
        return;
      }
      var hintBtn = t.closest('[data-role="edit-hint"]');
      if (hintBtn) {
        showToast('编辑提示：' + hintBtn.getAttribute('data-name'), 1600);
        return;
      }
      if (t.closest('.add-group')) {
        openPriceForm('group', null);
        return;
      }
      if (t.closest('[data-role="add-item"]')) {
        openPriceForm('item', t.closest('[data-role="add-item"]').getAttribute('data-group-id'));
        return;
      }
      if (t.closest('[data-pf-cancel]')) {
        closePriceForm();
        return;
      }
      if (t.closest('[data-pf-ok]')) {
        submitPriceForm();
        return;
      }
      var formSheet = document.getElementById('price-form-sheet');
      if (formSheet && t === formSheet) {
        closePriceForm();
        return;
      }
      var groupHead = t.closest('[data-role="toggle-group"]');
      if (groupHead) {
        var gid = groupHead.getAttribute('data-group-id');
        var groupEl = groupHead.closest('.group');
        if (groupEl) {
          var willCollapse = !groupEl.classList.contains('is-collapsed');
          groupEl.classList.toggle('is-collapsed', willCollapse);
          groupHead.setAttribute('aria-expanded', String(!willCollapse));
          collapseState['g:' + gid] = willCollapse;
          return;
        }
        var g = findGroup(loadPriceData()[view.game] || [], gid);
        if (!g) return;
        collapseState['g:' + gid] = !isCollapsed('g:' + gid, g.collapsed);
        render();
        return;
      }
      var expiredToggle = t.closest('[data-role="toggle-expired"]');
      if (expiredToggle) {
        var expGid = expiredToggle.getAttribute('data-group-id');
        collapseState['e:' + expGid] = !collapseState['e:' + expGid];
        render();
        return;
      }
      var linkExpand = t.closest('[data-role="link-expand"]');
      if (linkExpand && formState && formState.linked) {
        var expandId = linkExpand.getAttribute('data-target-id');
        formState.linked.expanded[expandId] = !formState.linked.expanded[expandId];
        renderLinkSection();
        return;
      }
      var parentToggle = t.closest('[data-role="toggle-parent"]');
      if (parentToggle) {
        var parentIdT = parentToggle.getAttribute('data-parent-id');
        var parentRowEl = parentToggle.closest('.price-item--parent');
        var subListEl = parentRowEl ? parentRowEl.nextElementSibling : null;
        if (parentRowEl && subListEl && subListEl.classList.contains('sub-list')) {
          var willCollapseP = !subListEl.hidden;
          subListEl.hidden = willCollapseP;
          parentToggle.setAttribute('aria-expanded', String(!willCollapseP));
          collapseState['p:' + parentIdT] = willCollapseP;
          return;
        }
        var data = loadPriceData();
        var group2 = findGroup(data[view.game] || [], parentToggle.getAttribute('data-group-id'));
        var parent2 = findParent(group2, parentIdT);
        if (!parent2) return;
        collapseState['p:' + parent2.id] = !isCollapsed('p:' + parent2.id, parent2.collapsed);
        render();
        return;
      }
      var addSubBtn = t.closest('[data-role="add-sub"]');
      if (addSubBtn) {
        addSub(addSubBtn.getAttribute('data-group-id'), addSubBtn.getAttribute('data-parent-id'));
        return;
      }
      var delBtn = t.closest('[data-role="sub-del"]');
      if (delBtn) {
        var subRow = delBtn.closest('.sub-item');
        if (subRow) deleteSub(subRow);
      }
    });

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.classList) return;
      if (t.id === 'pf-link-search' && formState && formState.linked) {
        formState.linked.keyword = t.value || '';
        renderLinkSection();
      } else if (t.getAttribute && (t.getAttribute('data-role') === 'link-override-price' || t.getAttribute('data-role') === 'link-override-unit') && formState && formState.linked) {
        var ovId = t.getAttribute('data-target-id');
        if (!formState.linked.overrideInputs) formState.linked.overrideInputs = {};
        var ovInpCur = formState.linked.overrideInputs[ovId] || { price: '', unit: '' };
        if (t.getAttribute('data-role') === 'link-override-price') ovInpCur.price = t.value || '';
        else ovInpCur.unit = t.value || '';
        formState.linked.overrideInputs[ovId] = ovInpCur;
      } else if (t.getAttribute && t.getAttribute('data-role') === 'link-qty' && formState && formState.linked) {
        formState.linked.quantities[t.getAttribute('data-target-id')] = Math.max(1, Math.min(999, Math.round(Number(t.value) || 1)));
        updateLinkSummary();
      } else if (t.classList.contains('sub-unit-input') || t.classList.contains('unit-input')) {
        onUnitInput(t, false);
      } else if (t.classList.contains('sub-price')) {
        onSubPriceInput(t);
      } else if (t.classList.contains('sub-name')) {
        onSubNameInput(t);
      }
    });

    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.classList) return;
      if (t.getAttribute && t.getAttribute('data-role') === 'toggle-enabled') {
        toggleEnabled(t);
        return;
      }
      if (t.id === 'pf-tag-timed') {
        var expiresInput = document.getElementById('pf-tag-expires');
        if (expiresInput) expiresInput.hidden = !t.checked;
        return;
      }
      if (t.getAttribute && t.getAttribute('data-role') === 'link-toggle' && formState && formState.linked) {
        var linkId = t.getAttribute('data-target-id');
        var lk = formState.linked;
        if (t.checked) {
          if (lk.ids.indexOf(linkId) < 0) lk.ids.push(linkId);
          if (!lk.overrideInputs) lk.overrideInputs = {};
          if (!lk.overrideInputs[linkId]) lk.overrideInputs[linkId] = { price: '', unit: '', followUnit: true };
          var dataT = loadPriceData();
          var idxT = D.buildLinkIndex(dataT, view.game);
          var targetT = idxT[linkId] ? idxT[linkId].node : null;
          if (targetT && targetT.allowLinkedChildSelection && !Array.isArray(lk.childIds[linkId])) {
            lk.childIds[linkId] = linkTargetLeaves(idxT, targetT).map(function (l) { return l.id; });
          }
        } else {
          lk.ids = lk.ids.filter(function (id) { return id !== linkId; });
          delete lk.childIds[linkId];
          delete lk.quantities[linkId];
          if (lk.overrideInputs) delete lk.overrideInputs[linkId];
          if (lk.overrides) delete lk.overrides[linkId];
        }
        renderLinkSection();
        return;
      }
      if (t.getAttribute && t.getAttribute('data-role') === 'link-child' && formState && formState.linked) {
        var lcTargetId = t.getAttribute('data-target-id');
        var lcChildId = t.getAttribute('data-child-id');
        var lkC = formState.linked;
        var dataC = loadPriceData();
        var idxC = D.buildLinkIndex(dataC, view.game);
        var targetC = idxC[lcTargetId] ? idxC[lcTargetId].node : null;
        if (!targetC) return;
        var allLeaves = linkTargetLeaves(idxC, targetC).map(function (l) { return l.id; });
        if (lkC.ids.indexOf(lcTargetId) < 0) {
          lkC.ids.push(lcTargetId);
          lkC.childIds[lcTargetId] = [lcChildId];
        } else {
          var curSel = Array.isArray(lkC.childIds[lcTargetId]) ? lkC.childIds[lcTargetId] : allLeaves;
          if (curSel.indexOf(lcChildId) >= 0) {
            lkC.childIds[lcTargetId] = curSel.filter(function (id) { return id !== lcChildId; });
          } else {
            lkC.childIds[lcTargetId] = curSel.concat([lcChildId]);
          }
        }
        renderLinkSection();
        return;
      }
      if (t.id === 'pf-allow-linked-qty' && formState) {
        formState.allowLinkedQuantity = !!t.checked;
        renderLinkSection();
        return;
      }
      if (t.id === 'pf-allow-linked-child' && formState) {
        formState.allowLinkedChildSelection = !!t.checked;
        renderLinkSection();
        return;
      }
      if (t.id === 'pf-link-sort' && formState && formState.linked) {
        formState.linked.sort = t.value || 'group';
        renderLinkSection();
        return;
      }
      if (t.getAttribute && t.getAttribute('data-role') === 'link-unit-follow' && formState && formState.linked) {
        var fuId = t.getAttribute('data-target-id');
        if (!formState.linked.overrideInputs) formState.linked.overrideInputs = {};
        var fuInp = formState.linked.overrideInputs[fuId] || { price: '', unit: '', followUnit: true };
        fuInp.followUnit = !!t.checked;
        if (!t.checked && typeof fuInp.unit !== 'string') fuInp.unit = '';
        formState.linked.overrideInputs[fuId] = fuInp;
        renderLinkSection();
        return;
      }
      if (t.getAttribute && t.getAttribute('data-role') === 'link-qty' && formState && formState.linked) {
        var qtyId = t.getAttribute('data-target-id');
        formState.linked.quantities[qtyId] = Math.max(1, Math.min(999, Math.round(Number(t.value) || 1)));
        // 只更新合计，不重建关联列表（避免用户接着输入单价 / 单位时输入框被替换）
        updateLinkSummary();
        return;
      }
      if (t.classList.contains('sub-unit-input') || t.classList.contains('unit-input')) {
        onUnitInput(t, true);
      } else if (t.classList.contains('sub-price')) {
        refreshComputedPrices();
      } else if (t.id === 'pf-free') {
        var priceField = document.getElementById('pf-price-field');
        if (priceField) {
          priceField.hidden = !!t.checked || !!(formState && formState.mode === 'edit-parent');
        }
        var pfErr = document.getElementById('pf-error');
        if (pfErr && t.checked) pfErr.textContent = '';
      }
    });
  }

  function init() {
    if (!isPricePage()) return;
    var params = new URLSearchParams(location.search);
    var g = params.get('game');
    if (g && D.GAMES.some(function (x) { return x.key === g; })) view.game = g;
    render();
    bind();
  }

  window.DaiganPrice = { init: init, render: render, view: view };
})();
