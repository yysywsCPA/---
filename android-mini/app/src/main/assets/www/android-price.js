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

  function normalItemHtml(group, item) {
    var enabled = isEnabled(item);
    var priceHtml;
    if (item.free) {
      priceHtml = '<div class="pi-price pi-price--free">免费</div>';
    } else {
      var unitDefault = item.unitDefault || item.unit || '月';
      var itemUnitValue = typeof item.unit === 'string' ? item.unit : unitDefault;
      priceHtml = '<div class="pi-price"><span class="yen">¥</span>' + D.esc(item.price || '0') +
        unitEditHtml('unit-input', itemUnitValue, unitDefault, item.name + ' 单位') + '</div>';
    }
    return '<div class="price-item' + (enabled ? '' : ' is-disabled') + '" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' +
      '<input class="price-enable-check" type="checkbox" ' + (enabled ? 'checked ' : '') + 'aria-label="启用项目 ' + D.esc(item.name) + '" data-role="toggle-enabled" data-kind="item" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' +
      '<div class="pi-main"><div class="pi-name">' + D.esc(item.name) + (enabled ? '' : '<span class="price-disabled-badge">已停用</span>') + D.tagBadgesHtml(item) + '</div><div class="pi-meta">' + D.esc(item.meta || '') + '</div></div>' +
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

  function parentHtml(group, parent, pi) {
    var collapsed = isCollapsed('p:' + parent.id, parent.collapsed);
    var children = parent.children || [];
    var enabled = isEnabled(parent);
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
      '<div class="pi-name">' + D.esc(parent.name) + '<span class="kind-badge">' + D.esc(parent.kindLabel || '组合项') + '</span>' + (enabled ? '' : '<span class="price-disabled-badge">已停用</span>') + D.tagBadgesHtml(parent) + '</div>' +
      '<div class="pi-meta"><span data-count>' + children.filter(isEnabled).length + '</span> 个' + D.esc(childLabel) + ' · 自动合计</div>' +
      '</div>' +
      '<div class="pi-price pi-price--auto"><span class="auto-lbl">合计</span><span class="yen">¥</span><span data-sum>' + fmtPrice(sumChildren(children)) + '</span></div>' +
      '<button class="icon-btn" type="button" aria-label="编辑组合项' + D.esc(parent.name) + '" data-role="edit-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' + ICONS.pencil + '</button>' +
      '<button class="icon-btn price-del-btn" type="button" aria-label="删除组合项' + D.esc(parent.name) + '" data-role="del-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' + ICONS.trash + '</button>' +
      '</div>' + subsHtml;
  }

  function groupHtml(group) {
    var collapsed = isCollapsed('g:' + group.id, group.collapsed);
    var body = '';
    var now = Date.now();
    if (group.kind) {
      var splitParents = splitExpiredNodes(group.parents || [], now);
      body = splitParents.active.map(function (parent, pi) {
        return parentHtml(group, parent, pi);
      }).join('');
      if (splitParents.expired.length) {
        var expOpenP = !!collapseState['e:' + group.id];
        body += '<button class="expired-toggle" type="button" data-role="toggle-expired" data-group-id="' + D.esc(group.id) + '" aria-expanded="' + expOpenP + '">' + (expOpenP ? '收起' : '展开') + '已到期项目（' + splitParents.expired.length + '）</button>';
        if (expOpenP) {
          body += splitParents.expired.map(function (parent, pi) { return parentHtml(group, parent, pi); }).join('');
        }
      }
    } else {
      var splitItems = splitExpiredNodes(group.items || [], now);
      body = splitItems.active.map(function (item) {
        return normalItemHtml(group, item);
      }).join('');
      if (splitItems.expired.length) {
        var expOpenI = !!collapseState['e:' + group.id];
        body += '<button class="expired-toggle" type="button" data-role="toggle-expired" data-group-id="' + D.esc(group.id) + '" aria-expanded="' + expOpenI + '">' + (expOpenI ? '收起' : '展开') + '已到期项目（' + splitItems.expired.length + '）</button>';
        if (expOpenI) {
          body += splitItems.expired.map(function (item) { return normalItemHtml(group, item); }).join('');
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
    if (cleared) {
      html += '<div class="android-empty-card">价目表数据已清空，可点击「新增分组」添加，或在设置中重置恢复。</div>';
    } else if (groups.length === 0) {
      html += '<div class="android-empty-card">该游戏还没有价目分组，点击「新增分组」创建。</div>';
    } else {
      html += groups.map(groupHtml).join('');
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
    } else if (isEditParent) {
      var editParent = findParent(groupNow, formState.parentId);
      if (!editParent) return;
      prefillName = editParent.name || '';
      prefillUnit = editParent.childUnit || defaultUnit;
      prefillTags = D.normalizePriceTags(editParent.tags || []);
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
    if (err) err.textContent = '';
    sheet.hidden = false;
    if (nameInput) setTimeout(function () { nameInput.focus(); }, 30);
  }

  function closePriceForm() {
    var sheet = document.getElementById('price-form-sheet');
    if (sheet) sheet.hidden = true;
    formState = null;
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
    withPriceData(function (groups) {
      if (st.kind === 'group') {
        var idx = -1;
        for (var i = 0; i < groups.length; i++) {
          if (groups[i].id === st.groupId) { idx = i; break; }
        }
        if (idx < 0) return false;
        groups.splice(idx, 1);
        removed = true;
        return;
      }
      var group = findGroup(groups, st.groupId);
      if (!group) return false;
      if (st.kind === 'parent') {
        var before = (group.parents || []).length;
        group.parents = (group.parents || []).filter(function (p) { return p.id !== st.targetId; });
        removed = group.parents.length < before;
      } else {
        var beforeItems = (group.items || []).length;
        group.items = (group.items || []).filter(function (it) { return it.id !== st.targetId; });
        removed = group.items.length < beforeItems;
      }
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
      var parentToggle = t.closest('[data-role="toggle-parent"]');
      if (parentToggle) {
        var data = loadPriceData();
        var group2 = findGroup(data[view.game] || [], parentToggle.getAttribute('data-group-id'));
        var parent2 = findParent(group2, parentToggle.getAttribute('data-parent-id'));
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
      if (t.classList.contains('sub-unit-input') || t.classList.contains('unit-input')) {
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
      if (t.classList.contains('sub-unit-input') || t.classList.contains('unit-input')) {
        onUnitInput(t, true);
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
