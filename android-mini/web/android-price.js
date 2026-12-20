/* 代肝台 · 安卓端价目表页（按游戏分类的数据驱动渲染与编辑） */
(function () {
  if (!window.DaiganData) return;
  var D = window.DaiganData;

  var view = { game: 'endfield' };
  var collapseState = {};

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

  function sumChildren(children) {
    var sum = 0;
    (children || []).forEach(function (c) {
      sum += Math.max(0, parseFloat(c.price) || 0);
    });
    return sum;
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
    var priceHtml;
    if (item.free) {
      priceHtml = '<div class="pi-price pi-price--free">免费</div>';
    } else {
      var unitDefault = item.unitDefault || item.unit || '月';
      priceHtml = '<div class="pi-price"><span class="yen">¥</span>' + D.esc(item.price || '0') +
        unitEditHtml('unit-input', item.unit || unitDefault, unitDefault, item.name + ' 单位') + '</div>';
    }
    return '<div class="price-item" data-group-id="' + D.esc(group.id) + '" data-item-id="' + D.esc(item.id) + '">' +
      '<div class="pi-main"><div class="pi-name">' + D.esc(item.name) + '</div><div class="pi-meta">' + D.esc(item.meta || '') + '</div></div>' +
      priceHtml +
      '<button class="icon-btn" type="button" aria-label="编辑' + D.esc(item.name) + '的提示" data-role="edit-hint" data-name="' + D.esc(item.name) + '">' + ICONS.pencil + '</button>' +
      '</div>';
  }

  function subItemHtml(group, parent, child) {
    var unitDefault = parent.childUnit || (group.kind === 'map' ? '张' : '个');
    return '<div class="sub-item" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '" data-id="' + D.esc(child.id) + '">' +
      '<input class="sub-name" type="text" value="' + D.esc(child.name) + '" aria-label="' + D.esc(parent.childLabel || '子项') + '名称" data-role="sub-name">' +
      '<div class="sub-price-wrap"><span class="yen">¥</span>' +
      '<input class="sub-price" type="digit" value="' + D.esc(child.price || '0') + '" aria-label="' + D.esc(child.name) + ' 价格" data-role="sub-price">' +
      unitEditHtml('sub-unit-input', child.unit || unitDefault, unitDefault, child.name + ' 单位') +
      '</div>' +
      '<button class="icon-btn sub-del" type="button" aria-label="删除' + D.esc(child.name) + '" data-role="sub-del">' + ICONS.trash + '</button>' +
      '</div>';
  }

  function parentHtml(group, parent, pi) {
    var collapsed = isCollapsed('p:' + parent.id, parent.collapsed);
    var children = parent.children || [];
    var childLabel = parent.childLabel || (group.kind === 'map' ? '小地图' : '具体任务');
    var subsHtml = '';
    if (!collapsed) {
      subsHtml = '<div class="sub-list" data-kind="' + D.esc(group.kind) + '" data-parent-id="' + D.esc(parent.id) + '">' +
        children.map(function (child) { return subItemHtml(group, parent, child); }).join('') +
        '<button class="add-sub" type="button" data-role="add-sub" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
        ICONS.plus + '添加' + D.esc(childLabel) + '</button>' +
        '</div>';
    }
    return '<div class="price-item price-item--parent' + (pi === 0 ? ' price-item--first' : '') + '" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
      '<button class="pi-toggle" type="button" aria-expanded="' + (!collapsed) + '" aria-label="展开或收起' + D.esc(parent.name) + '的' + D.esc(childLabel) + '" data-role="toggle-parent" data-group-id="' + D.esc(group.id) + '" data-parent-id="' + D.esc(parent.id) + '">' +
      ICONS.chevronDown + '</button>' +
      '<div class="pi-main">' +
      '<div class="pi-name">' + D.esc(parent.name) + '<span class="kind-badge">' + D.esc(parent.kindLabel || '组合项') + '</span></div>' +
      '<div class="pi-meta"><span data-count>' + children.length + '</span> 个' + D.esc(childLabel) + ' · 自动合计</div>' +
      '</div>' +
      '<div class="pi-price pi-price--auto"><span class="auto-lbl">合计</span><span class="yen">¥</span><span data-sum>' + fmtPrice(sumChildren(children)) + '</span></div>' +
      '<button class="icon-btn" type="button" aria-label="编辑' + D.esc(parent.name) + '的提示" data-role="edit-hint" data-name="' + D.esc(parent.name) + '">' + ICONS.pencil + '</button>' +
      '</div>' + subsHtml;
  }

  function groupHtml(group) {
    var collapsed = isCollapsed('g:' + group.id, group.collapsed);
    var body = '';
    if (group.kind) {
      body = (group.parents || []).map(function (parent, pi) {
        return parentHtml(group, parent, pi);
      }).join('');
    } else {
      body = (group.items || []).map(function (item) {
        return normalItemHtml(group, item);
      }).join('');
    }
    var metaAttr = group.kind ? ' data-group-meta' : '';
    return '<section class="group' + (collapsed ? ' is-collapsed' : '') + '" data-group-id="' + D.esc(group.id) + '"' +
      (group.kind ? ' data-kind="' + D.esc(group.kind) + '"' : '') + ' aria-label="' + D.esc(group.title) + '分组">' +
      '<button class="group-head" type="button" aria-expanded="' + (!collapsed) + '" data-role="toggle-group" data-group-id="' + D.esc(group.id) + '">' +
      '<span class="group-title">' + D.esc(group.title) + '</span>' +
      '<span class="group-meta"' + metaAttr + '>' + D.esc(groupMeta(group)) + '</span>' +
      '<span class="group-chevron">' + ICONS.chevronDown + '</span>' +
      '</button>' +
      '<div class="group-body">' + body +
      '<button class="add-sub add-item-btn" type="button" data-role="add-item" data-group-id="' + D.esc(group.id) + '">' +
      ICONS.plus + '添加项目</button>' +
      '</div>' +
      '</section>';
  }

  function render() {
    if (!isPricePage()) return;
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
    Array.prototype.slice.call(list.querySelectorAll('.sub-price')).forEach(function (inp) {
      sum += Math.max(0, parseFloat(inp.value) || 0);
    });
    var parentRow = list.previousElementSibling;
    var sumEl = parentRow ? parentRow.querySelector('[data-sum]') : null;
    if (sumEl) sumEl.textContent = fmtPrice(sum);
  }

  function onUnitInput(input, feedback) {
    var def = input.getAttribute('data-default') || '';
    var val = String(input.value || '').replace(/\s+/g, '').slice(0, 4);
    if (val === '') {
      val = def;
      input.value = val;
    }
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
    if (changed && feedback) showToast('单位已更新：/' + val, 1600);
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
      '<label class="pf-field"><span class="pf-label">价格（元）</span>' +
      '<input class="pf-input" id="pf-price" type="text" inputmode="decimal" value="0"></label>' +
      '<label class="pf-field"><span class="pf-label">单位</span>' +
      '<input class="pf-input" id="pf-unit" type="text" maxlength="4" value="个"></label>' +
      '</div>' +
      '<label class="pf-field" id="pf-meta-field"><span class="pf-label">说明（选填）</span>' +
      '<input class="pf-input" id="pf-meta" type="text" maxlength="30" placeholder="例如：按月 · 每日清体力"></label>' +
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
    formState = { mode: mode, groupId: groupId || null };
    var title = document.getElementById('price-form-title');
    var err = document.getElementById('pf-error');
    var nameLabel = document.getElementById('pf-name-label');
    var priceRow = document.getElementById('pf-price-row');
    var metaField = document.getElementById('pf-meta-field');
    var nameInput = document.getElementById('pf-name');
    var priceInput = document.getElementById('pf-price');
    var unitInput = document.getElementById('pf-unit');
    var metaInput = document.getElementById('pf-meta');
    if (title) title.textContent = mode === 'group' ? '新增价目分组' : '新增价目项目';
    if (nameLabel) nameLabel.textContent = mode === 'group' ? '分组名称' : '项目名称';
    if (priceRow) priceRow.hidden = mode === 'group';
    if (metaField) metaField.hidden = mode === 'group';
    if (nameInput) nameInput.value = '';
    if (priceInput) priceInput.value = '0';
    if (unitInput) unitInput.value = '个';
    if (metaInput) metaInput.value = '';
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
    var priceInput = document.getElementById('pf-price');
    var unitInput = document.getElementById('pf-unit');
    var metaInput = document.getElementById('pf-meta');
    var rawPrice = String(priceInput ? priceInput.value : '0').replace(/\s+/g, '');
    var price = parseFloat(rawPrice);
    if (!isFinite(price) || price < 0) {
      if (err) err.textContent = '请输入有效的价格';
      return;
    }
    var unit = (unitInput ? String(unitInput.value || '') : '').replace(/\s+/g, '').slice(0, 4) || '个';
    var meta = metaInput ? String(metaInput.value || '').trim() : '';
    var itemId = 'item-' + Date.now().toString(36) + Math.floor(Math.random() * 100);
    var saved = false;
    withPriceData(function (groups) {
      var group = findGroup(groups, groupId);
      if (!group) return false;
      if (group.kind) {
        group.parents = group.parents || [];
        var isMap = group.kind === 'map';
        group.parents.push({
          id: itemId,
          name: name,
          kindLabel: isMap ? '大地图' : '任务类型',
          childLabel: isMap ? '小地图' : '具体任务',
          childUnit: unit,
          collapsed: false,
          children: []
        });
      } else {
        group.items = group.items || [];
        group.items.push({
          id: itemId,
          name: name,
          meta: meta,
          price: String(price),
          unit: unit,
          unitDefault: unit,
          free: false
        });
      }
      saved = true;
    });
    if (!saved) return;
    closePriceForm();
    render();
    showToast('已新增项目「' + name + '」', 1600);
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
      if (t.classList.contains('sub-unit-input') || t.classList.contains('unit-input')) {
        onUnitInput(t, true);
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
