/* 代肝台 · 安卓端新建订单页与订单详情页（数据驱动） */
(function () {
  if (!window.DaiganData) return;
  var D = window.DaiganData;

  var ICONS = {
    check: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-check-outline"></use></svg>',
    copy: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-copy-outline"></use></svg>',
    bolt: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-bolt-outline"></use></svg>',
    chevronDown: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-chevron-down-outline"></use></svg>',
    plus: '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-plus-outline"></use></svg>'
  };

  function currentPage() {
    return location.pathname.split('/').pop() || '';
  }

  function showToast(text, duration) {
    if (window.DaiganAndroid && window.DaiganAndroid.showToast) {
      window.DaiganAndroid.showToast(text, duration || 1600);
      return;
    }
    var el = document.querySelector('.toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-show');
  }

  function esc(v) {
    return D.esc(v);
  }

  function parseYuan(text) {
    var n = parseFloat(String(text === undefined || text === null ? '' : text).replace(/,/g, '').replace(/[^\d.]/g, ''));
    return isFinite(n) && n > 0 ? n : 0;
  }

  function toCents(yuan) {
    return Math.round(yuan * 100);
  }

  /* ==================== 完成凭证图片：压缩为 data URL ==================== */
  function compressProofFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || (file.type && file.type.indexOf('image/') !== 0)) {
        reject(new Error('仅支持图片文件：' + ((file && file.name) || '')));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 1200;
            var w = img.naturalWidth || img.width || 1;
            var h = img.naturalHeight || img.height || 1;
            if (Math.max(w, h) > max) {
              var scale = max / Math.max(w, h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            var url = canvas.toDataURL('image/jpeg', 0.78);
            resolve(url && url.indexOf('data:image/') === 0 ? url : String(reader.result || ''));
          } catch (e) {
            reject(new Error('图片处理失败'));
          }
        };
        img.onerror = function () { reject(new Error('图片解析失败')); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.readAsDataURL(file);
    });
  }

  function compressProofFiles(files) {
    var out = [];
    var chain = Promise.resolve();
    files.forEach(function (file) {
      chain = chain.then(function () {
        return compressProofFile(file).then(function (url) { out.push(url); });
      });
    });
    return chain.then(function () { return out; });
  }

  /* ==================== 新建订单 ==================== */
  var newView = null;

  function buildCatalog(gameKey) {
    var data = D.getPriceData(D.loadStore());
    var groups = data[gameKey] || [];
    var linkIndex = D.buildLinkIndex ? D.buildLinkIndex(data, gameKey) : {};
    var leaves = {};
    var catalog = [];
    groups.forEach(function (group) {
      var items = [];
      if (group.kind) {
        (group.parents || []).forEach(function (parent) {
          if (parent.enabled === false) return;
          var childLabel = parent.childLabel || (group.kind === 'map' ? '小地图' : '具体任务');
          if (D.getLinkedIds(parent).length > 0) {
            // 关联了其他代肝项目的组合项：按关联合计后的有效价格作为单个可选项目
            var linkedParentPrice = parseFloat(D.centsToPrice(D.getEffectivePriceCents(linkIndex, parent))) || 0;
            var parentLinkedIds = D.getLinkedIds(parent);
            var parentOverrideUnit = parentLinkedIds.length === 1 && D.linkedOverrideUnit ? D.linkedOverrideUnit(parent, parentLinkedIds[0]) : null;
            var linkedParentUnit = parentOverrideUnit !== null ? parentOverrideUnit : (parent.childUnit || (group.kind === 'map' ? '张' : '个'));
            var parentLinkedQty = parentLinkedIds.length === 1 ? D.getLinkedQty(linkIndex[parentLinkedIds[0]] ? linkIndex[parentLinkedIds[0]].node : null, parent) : 1;
            var linkedParentLeaf = {
              id: parent.id,
              name: parent.name,
              price: linkedParentPrice,
              unit: linkedParentUnit,
              parentId: null,
              parentName: '',
              groupTitle: group.title,
              tags: parent.tags,
              linked: true,
              hideUnit: parentLinkedQty > 1
            };
            leaves[parent.id] = linkedParentLeaf;
            items.push({ id: parent.id, name: parent.name, children: null, leaf: linkedParentLeaf });
            return;
          }
          var children = (parent.children || []).filter(function (child) { return child.enabled !== false; }).map(function (child) {
            var unit = typeof child.unit === 'string' ? child.unit : parent.childUnit || (group.kind === 'map' ? '张' : '个');
            var unitPrice = parseFloat(child.price) || 0;
            var leaf = {
              id: child.id,
              name: child.name,
              price: unitPrice,
              unit: unit,
              parentId: parent.id,
              parentName: parent.name,
              childLabel: childLabel,
              groupTitle: group.title,
              tags: child.tags
            };
            leaves[child.id] = leaf;
            return leaf;
          });
          if (!children.length) return;
          items.push({
            id: parent.id,
            name: parent.name,
            kindLabel: parent.kindLabel || '组合项',
            childLabel: childLabel,
            children: children,
            tags: parent.tags
          });
        });
      } else {
        (group.items || []).forEach(function (item) {
          if (item.enabled === false) return;
          var unit = typeof item.unit === 'string' ? item.unit : item.unitDefault || (item.free ? '份' : '个');
          var linkedItem = D.getLinkedIds(item).length > 0;
          var itemLinkedIds = linkedItem ? D.getLinkedIds(item) : [];
          var itemOverrideUnit = itemLinkedIds.length === 1 && D.linkedOverrideUnit ? D.linkedOverrideUnit(item, itemLinkedIds[0]) : null;
          var itemLinkedQty = itemLinkedIds.length === 1 ? D.getLinkedQty(linkIndex[itemLinkedIds[0]] ? linkIndex[itemLinkedIds[0]].node : null, item) : 1;
          var unitPrice = linkedItem
            ? parseFloat(D.centsToPrice(D.getEffectivePriceCents(linkIndex, item))) || 0
            : (item.free ? 0 : parseFloat(item.price) || 0);
          var leaf = {
            id: item.id,
            name: item.name,
            price: unitPrice,
            unit: itemOverrideUnit !== null ? itemOverrideUnit : unit,
            parentId: null,
            parentName: '',
            groupTitle: group.title,
            meta: item.meta || '',
            free: linkedItem ? false : !!item.free,
            tags: item.tags,
            linked: linkedItem,
            hideUnit: linkedItem && itemLinkedQty > 1
          };
          leaves[item.id] = leaf;
          items.push({ id: item.id, name: item.name, children: null, leaf: leaf });
        });
      }
      if (items.length) catalog.push({ id: group.id, title: group.title, items: items });
    });
    return { catalog: catalog, leaves: leaves };
  }

  function defaultSelection(leaves, gameKey) {
    var selected = {};
    if (gameKey === 'endfield') {
      ['jingtu', 'task-main-1', 'task-main-2'].forEach(function (id) {
        if (leaves[id]) selected[id] = 1;
      });
    }
    return selected;
  }

  function copySelection(map) {
    var copy = {};
    Object.keys(map || {}).forEach(function (k) { copy[k] = map[k]; });
    return copy;
  }

  function newStepperHtml(name, qty, min, disabled, max) {
    var upper = typeof max === 'number' ? max : 20;
    var safe = esc(name);
    return '<div class="stepper" role="group" aria-label="' + safe + '数量">' +
      '<button type="button" data-step="-1" aria-label="减少' + safe + '数量"' + (disabled && qty <= min ? ' disabled' : '') + '>−</button>' +
      '<span class="num" aria-live="polite">' + qty + '</span>' +
      '<button type="button" data-step="1" aria-label="增加' + safe + '数量"' + (disabled && qty >= upper ? ' disabled' : '') + '>＋</button>' +
      '</div>';
  }

  /** 本订单内单个项目的实际单价（分）：优先使用订单内单独修改的单价，否则取价目表价格；不写回价目表。 */
  function effectiveUnitCents(id, leaf) {
    if (newView && newView.priceOverrides && Object.prototype.hasOwnProperty.call(newView.priceOverrides, id)) {
      return Math.max(0, Math.round(Number(newView.priceOverrides[id]) || 0));
    }
    return toCents(leaf && leaf.price);
  }

  var DAILY_MAX_DAYS = 3650;

  /** 单位为月 / 年的项目折算周期天数（月=30 天，年=365 天）；其他单位返回 0。 */
  function dailyPeriodDays(leaf) {
    var unit = String((leaf && leaf.unit) || '').trim();
    if (unit.indexOf('月') >= 0) return 30;
    if (unit.indexOf('年') >= 0) return 365;
    return 0;
  }

  function isDailyItem(id) {
    return !!(newView && newView.dailyModes && Object.prototype.hasOwnProperty.call(newView.dailyModes, id));
  }

  function dailyMaxQty(id) {
    return isDailyItem(id) ? DAILY_MAX_DAYS : 20;
  }

  function subtotalCents(selected, leaves, customItems) {
    var cents = 0;
    Object.keys(selected || {}).forEach(function (id) {
      var leaf = leaves[id];
      if (!leaf) return;
      cents += effectiveUnitCents(id, leaf) * (selected[id] || 0);
    });
    (customItems || []).forEach(function (it) {
      cents += Math.max(0, Math.round(Number(it.amount) || 0));
    });
    return cents;
  }

  /** 只更新金额文字（不重绘输入框，避免修改单价时输入框失焦）。 */
  function syncMainAmounts() {
    if (!newView) return;
    var listEl = document.getElementById('pick-list');
    if (!listEl) return;
    Array.prototype.slice.call(listEl.querySelectorAll('.pick-item[data-id]')).forEach(function (row) {
      var id = row.getAttribute('data-id');
      var leaf = newView.leaves[id];
      if (!leaf) return;
      var qty = newView.selected[id] || 0;
      var amtEl = row.querySelector('[data-role="item-amount"]');
      if (amtEl) amtEl.textContent = D.moneyPlain(effectiveUnitCents(id, leaf) * qty);
      var numEl = row.querySelector('.stepper .num');
      if (numEl) numEl.textContent = String(qty);
      var daysEl = row.querySelector('[data-role="daily-days"]');
      if (daysEl && document.activeElement !== daysEl) daysEl.value = String(qty);
      var minusBtn = row.querySelector('[data-step="-1"]');
      var plusBtn = row.querySelector('[data-step="1"]');
      if (minusBtn) minusBtn.disabled = qty <= 1;
      if (plusBtn) plusBtn.disabled = qty >= dailyMaxQty(id);
    });
    Array.prototype.slice.call(listEl.querySelectorAll('.pick-item--custom[data-custom-idx]')).forEach(function (row) {
      var idx = parseInt(row.getAttribute('data-custom-idx'), 10);
      var it = newView.customItems && newView.customItems[idx];
      if (!it) return;
      var amtEl = row.querySelector('[data-role="item-amount"]');
      if (amtEl) amtEl.textContent = D.moneyPlain(Math.max(0, Math.round(Number(it.amount) || 0)));
    });
    Array.prototype.slice.call(listEl.querySelectorAll('.pick-group[data-parent-id]')).forEach(function (groupEl) {
      var sum = 0;
      Array.prototype.slice.call(groupEl.querySelectorAll('.pick-children .pick-item[data-id]')).forEach(function (row) {
        var id = row.getAttribute('data-id');
        var leaf = newView.leaves[id];
        if (!leaf) return;
        sum += effectiveUnitCents(id, leaf) * (newView.selected[id] || 0);
      });
      var val = groupEl.querySelector('.pick-parent-sum .ps-val');
      if (val) val.innerHTML = '<span class="yen">¥</span>' + D.moneyPlain(sum);
    });
  }

  /** 订单内单个项目的单价编辑行：只修改本订单价格，不影响价目表。 */
  function priceEditHtml(opts) {
    return '<div class="item-price-row">' +
      '<label class="item-price-lbl">单价 ¥' +
      '<input class="item-price-input" type="text" inputmode="decimal" autocomplete="off" data-role="' + opts.role + '" ' + opts.attr +
      ' value="' + D.moneyPlain(opts.cents) + '" aria-label="' + esc(opts.name) + ' 单价">' +
      '</label>' +
      '<span class="item-amount">小计 ¥<span data-role="item-amount">' + D.moneyPlain(opts.amountCents) + '</span></span>' +
      (opts.extraHtml || '') +
      '</div>';
  }

  /** 月 / 年单位项目：按天计费开关 + 天数输入（仅本订单内生效）。 */
  function dailyExtraHtml(leaf, qty) {
    var period = dailyPeriodDays(leaf);
    if (!period) return '';
    var on = isDailyItem(leaf.id);
    var html = '<button class="daily-toggle' + (on ? ' is-active' : '') + '" type="button" data-role="toggle-daily" data-id="' + esc(leaf.id) +
      '" aria-pressed="' + on + '" aria-label="' + esc(leaf.name) + ' 按天计费">' + (on ? '按天计费中' : '按天计费') + '</button>';
    if (on) {
      html += '<label class="item-days-lbl">天数' +
        '<input class="item-days-input" type="text" inputmode="numeric" autocomplete="off" data-role="daily-days" data-id="' + esc(leaf.id) +
        '" value="' + qty + '" aria-label="' + esc(leaf.name) + ' 天数">天</label>';
    }
    return html;
  }

  function dailyMetaSuffix(leaf, unitCents) {
    if (!isDailyItem(leaf.id)) return '';
    return ' · 按天 ¥' + D.moneyPlain(unitCents) + ' / 天';
  }

  function feeValues() {
    var feeEl = document.getElementById('f-fee');
    var discountEl = document.getElementById('f-discount');
    var fee = feeEl ? parseYuan(feeEl.value) : 0;
    var discount = discountEl ? parseYuan(discountEl.value) : 0;
    return { fee: fee, discount: discount };
  }

  function recalcNewTotals() {
    if (!newView) return;
    var sub = subtotalCents(newView.selected, newView.leaves, newView.customItems);
    var fees = feeValues();
    var total = Math.max(0, sub + toCents(fees.fee) - toCents(fees.discount));
    var subEl = document.getElementById('f-subtotal');
    var totalEl = document.getElementById('f-total');
    if (subEl) subEl.textContent = '¥' + D.moneyPlain(sub);
    if (totalEl) totalEl.textContent = D.moneyPlain(total);
  }

  function renderNewMain() {
    if (!newView) return;
    var leaves = newView.leaves;
    var selected = newView.selected;
    var listEl = document.getElementById('pick-list');
    var countEl = document.getElementById('pick-count');
    if (!listEl) return;
    var html = '';
    var count = 0;
    var groupsOrder = newView.catalog;
    groupsOrder.forEach(function (group) {
      group.items.forEach(function (item) {
        if (item.children) {
          var picked = item.children.filter(function (leaf) { return (selected[leaf.id] || 0) > 0; });
          if (!picked.length) return;
          count += picked.length;
          var sumCents = picked.reduce(function (acc, leaf) { return acc + effectiveUnitCents(leaf.id, leaf) * (selected[leaf.id] || 0); }, 0);
          var collapsed = !!newView.collapsed[item.id];
          html += '<div class="pick-group" data-parent-id="' + esc(item.id) + '">' +
            '<div class="pick-item pick-item--parent">' +
            '<div class="pick-info">' +
            '<div class="pick-name">' + esc(item.name) + '<span class="kind-badge">' + esc(item.kindLabel) + '</span></div>' +
            '<div class="pick-meta">已选 ' + picked.length + ' 个' + esc(item.childLabel) + ' · 自动合计</div>' +
            '</div>' +
            '<div class="pick-parent-sum"><span class="ps-lbl">合计</span><span class="ps-val"><span class="yen">¥</span>' + D.moneyPlain(sumCents) + '</span></div>' +
            '<button class="icon-btn pick-collapse" type="button" aria-expanded="' + (!collapsed) + '" aria-label="' + (collapsed ? '展开' : '收起') + esc(item.name) + '的子项" data-collapse="' + esc(item.id) + '">' +
            '<svg class="ic" aria-hidden="true"><use href="icons.svg#ic-tabler-chevron-down-outline"></use></svg></button>' +
            '</div>' +
            '<div class="pick-children"' + (collapsed ? ' hidden' : '') + '>';
          picked.forEach(function (leaf) {
            var qty = selected[leaf.id] || 0;
            var unitCents = effectiveUnitCents(leaf.id, leaf);
            html += '<div class="pick-item pick-item--child" data-id="' + esc(leaf.id) + '" data-price="' + leaf.price + '">' +
              '<div class="pick-info">' +
              '<div class="pick-name">' + esc(leaf.name) + '</div>' +
              '<div class="pick-meta">' + esc(item.name) + ' · ¥' + D.moneyPlain(toCents(leaf.price)) + (leaf.unit && !leaf.hideUnit ? ' / ' + esc(leaf.unit) : '') + (leaf.linked ? ' · 关联合计' : '') +
              dailyMetaSuffix(leaf, unitCents) + '</div>' +
              priceEditHtml({
                role: 'item-price',
                attr: 'data-id="' + esc(leaf.id) + '"',
                name: leaf.name,
                cents: unitCents,
                amountCents: unitCents * qty,
                extraHtml: dailyExtraHtml(leaf, qty)
              }) +
              '</div>' +
              newStepperHtml(leaf.name, qty, 1, true, dailyMaxQty(leaf.id)) +
              '</div>';
          });
          html += '</div></div>';
        } else {
          var leaf = item.leaf;
          var qtyN = selected[leaf.id] || 0;
          if (!qtyN) return;
          count += 1;
          var topUnitCents = effectiveUnitCents(leaf.id, leaf);
          html += '<div class="pick-item" data-id="' + esc(leaf.id) + '" data-price="' + leaf.price + '">' +
            '<div class="pick-info">' +
            '<div class="pick-name">' + esc(leaf.name) + '</div>' +
            '<div class="pick-meta">' + esc(leaf.meta || '') + (leaf.meta ? ' · ' : '') + '¥' + D.moneyPlain(toCents(leaf.price)) + (leaf.unit && !leaf.hideUnit ? ' / ' + esc(leaf.unit) : '') + (leaf.linked ? ' · 关联合计' : '') +
            dailyMetaSuffix(leaf, topUnitCents) + '</div>' +
            priceEditHtml({
              role: 'item-price',
              attr: 'data-id="' + esc(leaf.id) + '"',
              name: leaf.name,
              cents: topUnitCents,
              amountCents: topUnitCents * qtyN,
              extraHtml: dailyExtraHtml(leaf, qtyN)
            }) +
            '</div>' +
            newStepperHtml(leaf.name, qtyN, 1, true, dailyMaxQty(leaf.id)) +
            '</div>';
        }
      });
    });
    (newView.customItems || []).forEach(function (it, idx) {
      count += 1;
      var cUnit = Math.max(0, Math.round(Number(it.unitPrice) || 0));
      var cQty = Number(it.qty) > 0 ? Number(it.qty) : 1;
      var cAmount = Math.max(0, Math.round(Number(it.amount) || 0));
      html += '<div class="pick-item pick-item--custom" data-custom-idx="' + idx + '">' +
        '<div class="pick-info">' +
        '<div class="pick-name">' + esc(it.name) + '<span class="kind-badge">历史项目</span></div>' +
        '<div class="pick-meta">' + (it.groupName ? esc(it.groupName) + ' · ' : '') + '¥' + D.moneyPlain(cUnit) + ' / ' + esc(it.unit || '') +
        ' · 数量 ' + esc(cQty) + '</div>' +
        priceEditHtml({ role: 'custom-price', attr: 'data-custom-idx="' + idx + '"', name: it.name, cents: cUnit, amountCents: cAmount }) +
        '</div>' +
        '<button class="btn btn--ghost" type="button" data-role="remove-custom" data-custom-idx="' + idx + '">移除</button>' +
        '</div>';
    });
    listEl.innerHTML = html || '<div class="pick-empty">还没有选择项目，点下方按钮从价目表添加。</div>';
    if (countEl) countEl.textContent = count + ' 项';
    recalcNewTotals();
    renderHostingCard();
  }

  /* ==================== 新建订单：托管天数 / 开始结束时间 ==================== */
  function ensureHostingCard() {
    var card = document.getElementById('hosting-card');
    if (card) return card;
    var listEl = document.getElementById('pick-list');
    var pickCard = listEl ? listEl.closest('.card') : null;
    if (!pickCard || !pickCard.parentNode) return null;
    var today = D.dateInputFromDate(new Date());
    var html =
      '<section class="card detail-card" id="hosting-card" hidden>' +
      '<div class="card-label android-host-label"><span>托管设置</span><span id="hosting-hint" class="android-host-hint"></span></div>' +
      '<div class="hosting-form-grid">' +
      '<label class="field" for="hosting-days"><span class="field-label">托管天数</span>' +
      '<input class="input" id="hosting-days" type="number" inputmode="numeric" min="1" max="3650" step="1" value="30"></label>' +
      '<label class="field" for="hosting-start"><span class="field-label">开始时间</span>' +
      '<input class="input" id="hosting-start" type="date" value="' + today + '"></label>' +
      '<label class="field" for="hosting-end"><span class="field-label">结束时间（默认按天数计算，可手动修改）</span>' +
      '<input class="input" id="hosting-end" type="date" value="' + D.addDaysToDateInput(today, 30) + '"></label>' +
      '</div>' +
      '</section>';
    pickCard.insertAdjacentHTML('afterend', html);
    card = document.getElementById('hosting-card');
    var daysEl = document.getElementById('hosting-days');
    var startEl = document.getElementById('hosting-start');
    var endEl = document.getElementById('hosting-end');
    var syncFromDaysOrStart = function (recalcEnd) {
      var days = parseInt(String(daysEl.value).replace(/[^\d]/g, ''), 10);
      if (!isFinite(days) || days < 1) days = 0;
      daysEl.value = daysEl.value.replace(/[^\d]/g, '').slice(0, 4);
      if (!startEl.value) startEl.value = D.dateInputFromDate(new Date());
      if (recalcEnd && days >= 1) endEl.value = D.addDaysToDateInput(startEl.value, days);
      if (newView) {
        newView.hosting.days = days || 30;
        newView.hosting.start = startEl.value;
        newView.hosting.end = endEl.value;
      }
      updateHostingHint();
    };
    daysEl.addEventListener('input', function () { syncFromDaysOrStart(true); });
    var onStartChange = function () {
      if (!startEl.value || startEl.value.length !== 10) return;
      syncFromDaysOrStart(true);
    };
    var onEndChange = function () {
      if (!endEl.value || endEl.value.length !== 10) return;
      if (newView) {
        newView.hosting.start = startEl.value;
        newView.hosting.end = endEl.value;
      }
      updateHostingHint();
    };
    startEl.addEventListener('input', onStartChange);
    startEl.addEventListener('change', onStartChange);
    endEl.addEventListener('input', onEndChange);
    endEl.addEventListener('change', onEndChange);
    return card;
  }

  function updateHostingHint() {
    var hint = document.getElementById('hosting-hint');
    if (!hint || !newView) return;
    var h = newView.hosting;
    hint.textContent = h.days + ' 天 · ' + h.start + ' 至 ' + h.end;
  }

  function selectedHasHosting() {
    if (!newView) return false;
    var selected = newView.selected;
    var hasSelected = Object.keys(selected).some(function (id) {
      var leaf = newView.leaves[id];
      return leaf && (selected[id] || 0) > 0 && String(leaf.groupTitle || '').indexOf('托管') >= 0;
    });
    if (hasSelected) return true;
    return (newView.customItems || []).some(function (it) {
      return String(it.groupName || '').indexOf('托管') >= 0;
    });
  }

  function renderHostingCard() {
    if (!newView) return;
    var card = ensureHostingCard();
    if (!card) return;
    var hosting = selectedHasHosting();
    card.hidden = !hosting;
    if (hosting) {
      var daysEl = document.getElementById('hosting-days');
      var startEl = document.getElementById('hosting-start');
      var endEl = document.getElementById('hosting-end');
      if (daysEl) daysEl.value = String(newView.hosting.days);
      if (startEl) startEl.value = newView.hosting.start;
      if (endEl) endEl.value = newView.hosting.end;
      updateHostingHint();
    }
  }

  function pickerNodeText(node) {
    if (!node) return '';
    var parts = [node.name || '', node.meta || '', node.groupTitle || '', node.parentName || '', node.kindLabel || '', node.childLabel || ''];
    var cat = D.getCategoryTag ? D.getCategoryTag(node) : null;
    if (cat && cat.label) parts.push(cat.label);
    return parts.join(' ').toLowerCase();
  }

  function pickerMatchesKeyword(node, kw) {
    if (!kw) return true;
    return pickerNodeText(node).indexOf(kw) >= 0;
  }

  function renderPicker() {
    if (!newView) return;
    var body = document.getElementById('pk-body');
    if (!body) return;
    if (!newView.catalog.length) {
      var cleared = D.priceDataCleared(D.loadStore());
      body.innerHTML = '<div class="pk-empty">' + (cleared ? '价目表数据已清空，可先在价目表中添加项目' : '当前游戏暂无可选项目，请先在价目表中添加项目') + '</div>';
      return;
    }
    var kw = String(newView.pickerKeyword || '').trim().toLowerCase();
    var html = '';
    var shown = 0;
    newView.catalog.forEach(function (group) {
      var groupMatch = !!kw && String(group.title || '').toLowerCase().indexOf(kw) >= 0;
      var groupHtml = '';
      group.items.forEach(function (item) {
        if (item.children) {
          var parentMatched = !kw || groupMatch || pickerMatchesKeyword(item, kw);
          var childrenToShow = parentMatched
            ? item.children
            : item.children.filter(function (leaf) { return pickerMatchesKeyword(leaf, kw); });
          if (!parentMatched && childrenToShow.length === 0) return;
          var collapsed = !kw && !!newView.pickerCollapsed[item.id];
          shown += 1;
          groupHtml += '<div class="pk-parent" data-parent-id="' + esc(item.id) + '">' +
            '<div class="pk-parent-head-row">' +
            '<button class="pk-parent-head" type="button" aria-expanded="' + (!collapsed) + '">' +
            '<span class="pk-caret">' + ICONS.chevronDown + '</span>' +
            '<span class="pk-info">' +
            '<span class="pk-name">' + esc(item.name) + (D.tagBadgesHtml ? D.tagBadgesHtml(item) : '') + '<span class="kind-badge">' + esc(item.kindLabel) + '</span></span>' +
            '<span class="pk-meta">' + childrenToShow.length + ' 个' + esc(item.childLabel) + ' · 子项自动合计</span>' +
            '</span>' +
            '<span class="pk-sum-wrap"><span class="pk-sum-lbl">已选</span><span class="pk-sum is-zero" data-parent-sum>¥0.00</span></span>' +
            '</button>' +
            '<button class="pk-select-all" type="button" data-role="pk-select-all" data-parent-id="' + esc(item.id) + '">全选</button>' +
            '</div>' +
            '<div class="pk-children"' + (collapsed ? ' hidden' : '') + '>';
          childrenToShow.forEach(function (leaf) {
            groupHtml += '<div class="pk-row" data-id="' + esc(leaf.id) + '" data-price="' + leaf.price + '">' +
              '<span class="pk-info">' +
              '<span class="pk-row-name">' + esc(leaf.name) + '</span>' +
              '<span class="pk-row-meta">¥' + D.moneyPlain(toCents(leaf.price)) + ' / ' + esc(leaf.unit) + (D.tagBadgesHtml ? D.tagBadgesHtml(leaf) : '') + '</span>' +
              '</span>' +
              newStepperHtml(leaf.name, 0, 0, true, dailyMaxQty(leaf.id)) +
              '</div>';
          });
          groupHtml += '</div></div>';
        } else {
          var leaf = item.leaf;
          if (!(!kw || groupMatch || pickerMatchesKeyword(leaf, kw))) return;
          shown += 1;
          groupHtml += '<div class="pk-row" data-id="' + esc(leaf.id) + '" data-price="' + leaf.price + '">' +
            '<span class="pk-info">' +
            '<span class="pk-row-name">' + esc(leaf.name) + '</span>' +
            '<span class="pk-row-meta">' + esc(leaf.meta || (leaf.free ? '免费' : '')) + (leaf.meta || leaf.free ? ' · ' : '') + (leaf.free ? '免费' : '¥' + D.moneyPlain(toCents(leaf.price)) + (leaf.unit && !leaf.hideUnit ? ' / ' + esc(leaf.unit) : '')) + (leaf.linked ? ' · 关联合计' : '') + (D.tagBadgesHtml ? D.tagBadgesHtml(leaf) : '') + '</span>' +
            '</span>' +
            newStepperHtml(leaf.name, 0, 0, true, dailyMaxQty(leaf.id)) +
            '</div>';
        }
      });
      if (groupHtml) html += '<div class="pk-group"><div class="pk-group-title">' + esc(group.title) + '</div>' + groupHtml + '</div>';
    });
    if (!shown) html = '<div class="pk-empty">没有匹配「' + esc(String(newView.pickerKeyword || '').trim()) + '」的项目</div>';
    body.innerHTML = html;
  }

  function syncPicker() {
    if (!newView) return;
    var body = document.getElementById('pk-body');
    if (!body) return;
    var draft = newView.draft;
    Array.prototype.slice.call(body.querySelectorAll('.pk-row')).forEach(function (row) {
      var id = row.getAttribute('data-id');
      var qty = draft[id] || 0;
      var num = row.querySelector('.num');
      if (num) num.textContent = String(qty);
      var minus = row.querySelector('[data-step="-1"]');
      var plus = row.querySelector('[data-step="1"]');
      if (minus) minus.disabled = qty <= 0;
      if (plus) plus.disabled = qty >= dailyMaxQty(id);
    });
    Array.prototype.slice.call(body.querySelectorAll('.pk-parent')).forEach(function (parentEl) {
      var sum = 0;
      Array.prototype.slice.call(parentEl.querySelectorAll('.pk-row')).forEach(function (row) {
        var rid = row.getAttribute('data-id');
        var qty = draft[rid] || 0;
        var leaf = newView.leaves[rid];
        sum += (leaf ? effectiveUnitCents(rid, leaf) : toCents(parseFloat(row.getAttribute('data-price')) || 0)) * qty;
      });
      var sumEl = parentEl.querySelector('[data-parent-sum]');
      if (sumEl) {
        sumEl.textContent = '¥' + D.moneyPlain(sum);
        sumEl.classList.toggle('is-zero', sum === 0);
      }
      var selectAllBtn = parentEl.querySelector('.pk-select-all');
      if (selectAllBtn) {
        var rows = Array.prototype.slice.call(parentEl.querySelectorAll('.pk-row'));
        var allOn = rows.length > 0 && rows.every(function (row) {
          return (draft[row.getAttribute('data-id')] || 0) > 0;
        });
        selectAllBtn.textContent = allOn ? '取消全选' : '全选';
        selectAllBtn.classList.toggle('is-active', allOn);
        selectAllBtn.setAttribute('aria-pressed', String(allOn));
      }
    });
    var total = subtotalCents(draft, newView.leaves, null);
    var count = 0;
    Object.keys(draft).forEach(function (id) {
      if ((draft[id] || 0) > 0 && newView.leaves[id]) count += 1;
    });
    var totalEl = document.getElementById('pk-total');
    var countEl = document.getElementById('pk-count');
    if (totalEl) totalEl.textContent = D.moneyPlain(total);
    if (countEl) countEl.textContent = String(count);
  }

  function openPicker() {
    if (!newView) return;
    var sheet = document.getElementById('picker-sheet');
    if (!sheet) return;
    newView.draft = copySelection(newView.selected);
    newView.pickerKeyword = '';
    var pkSearchEl = document.getElementById('pk-search');
    if (pkSearchEl) pkSearchEl.value = '';
    renderPicker();
    syncPicker();
    sheet.hidden = false;
  }

  function parentChildrenIds(parentId) {
    var ids = [];
    (newView.catalog || []).forEach(function (group) {
      group.items.forEach(function (item) {
        if (item.children && item.id === parentId) {
          ids = item.children.map(function (leaf) { return leaf.id; });
        }
      });
    });
    return ids;
  }

  function closePicker() {
    var sheet = document.getElementById('picker-sheet');
    if (sheet) sheet.hidden = true;
  }

  function saveNewOrder() {
    if (!newView || newView.saved) return;
    var customerEl = document.getElementById('customer');
    var customer = customerEl ? customerEl.value.trim() : '';
    if (!customer) {
      showToast('请填写客户名称', 1600);
      if (customerEl) customerEl.focus();
      return;
    }
    var selected = newView.selected;
    var leaves = newView.leaves;
    var items = [];
    Object.keys(selected).forEach(function (id) {
      var leaf = leaves[id];
      var qty = selected[id] || 0;
      if (!leaf || qty <= 0) return;
      var unitPrice = effectiveUnitCents(id, leaf);
      var daily = isDailyItem(id);
      var item = {
        name: leaf.name,
        groupName: leaf.groupTitle || '',
        qty: qty,
        unit: daily ? '天' : leaf.unit,
        unitPrice: unitPrice,
        amount: unitPrice * qty,
        completed: false,
        completedAt: null,
        proofImages: []
      };
      if (daily) {
        item.dailyBilling = true;
        item.dailyPeriodDays = newView.dailyModes[id].periodDays;
        item.listUnit = leaf.unit;
        item.listPrice = toCents(leaf.price);
      }
      items.push(item);
    });
    (newView.customItems || []).forEach(function (it) {
      items.push({
        name: it.name,
        groupName: it.groupName || '',
        qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
        unit: it.unit || '',
        unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
        amount: Math.max(0, Math.round(Number(it.amount) || 0)),
        completed: false,
        completedAt: null,
        proofImages: []
      });
    });
    if (!items.length) {
      showToast('请先添加代肝项目', 1600);
      return;
    }
    var fees = feeValues();
    var itemsTotal = items.reduce(function (s, it) { return s + it.amount; }, 0);
    var rushFee = toCents(fees.fee);
    var discount = toCents(fees.discount);
    var total = Math.max(0, itemsTotal + rushFee - discount);
    var noteEl = document.getElementById('note');
    var accountEl = document.getElementById('account');
    var passwordEl = document.getElementById('password');
    var now = new Date();
    var tones = ['lime', 'amber', 'blue', 'pink'];
    var existing = D.getOrders(D.loadStore());
    var hosting = selectedHasHosting();
    var hostingDays = null;
    var hostingStartAt = null;
    var hostingEndAt = null;
    if (hosting) {
      var days = parseInt(String(newView.hosting.days), 10);
      if (!isFinite(days) || days < 1) {
        showToast('请填写有效的托管天数', 1600);
        return;
      }
      var startIso = D.dateInputToIso(newView.hosting.start);
      var endIso = D.dateInputToIso(newView.hosting.end);
      if (!startIso || !endIso) {
        showToast('请选择有效的托管开始与结束时间', 1600);
        return;
      }
      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        showToast('托管结束时间需晚于开始时间', 1600);
        return;
      }
      hostingDays = days;
      hostingStartAt = startIso;
      hostingEndAt = endIso;
    }
    var fields = {
      customer: customer,
      gameKey: newView.game,
      gameName: D.gameByKey(newView.game).name,
      items: items,
      itemsTotal: itemsTotal,
      rushFee: rushFee,
      discount: discount,
      total: total,
      note: noteEl ? noteEl.value.trim() : '',
      account: accountEl ? accountEl.value.trim() : '',
      password: passwordEl ? passwordEl.value : '',
      hostingDays: hostingDays,
      hostingStartAt: hostingStartAt,
      hostingEndAt: hostingEndAt
    };
    if (newView.editingId) {
      var editId = newView.editingId;
      var prev = D.findOrder(existing, editId);
      if (!prev) {
        showToast('订单不存在或已被删除', 1600);
        return;
      }
      var updated = {};
      Object.keys(prev).forEach(function (k) { updated[k] = prev[k]; });
      Object.keys(fields).forEach(function (k) { updated[k] = fields[k]; });
      updated.avatar = customer.charAt(0).toUpperCase();
      // 编辑已有订单时按项目名称/分组保留原有的完成进度与凭证图片
      var prevItems = Array.isArray(prev.items) ? prev.items : [];
      var used = {};
      updated.items = items.map(function (newIt) {
        var match = -1;
        prevItems.forEach(function (oi, i) {
          if (match < 0 && !used[i] && oi.name === newIt.name && (oi.groupName || '') === (newIt.groupName || '')) match = i;
        });
        if (match < 0) {
          prevItems.forEach(function (oi, i) {
            if (match < 0 && !used[i] && oi.name === newIt.name) match = i;
          });
        }
        if (match < 0) return newIt;
        used[match] = true;
        var old = prevItems[match];
        return Object.assign({}, newIt, {
          completed: !!old.completed,
          completedAt: old.completedAt || null,
          proofImages: Array.isArray(old.proofImages) ? old.proofImages.slice() : []
        });
      });
      newView.saved = true;
      D.updateStore(function (store) {
        var list = D.getOrders(store);
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === editId) {
            list[i] = updated;
            break;
          }
        }
        D.writeOrders(store, list);
      });
      showToast('订单已更新', 1200);
      setTimeout(function () {
        location.href = 'order-detail.html?id=' + encodeURIComponent(editId);
      }, 900);
      return;
    }
    var order = {
      id: 'o-' + now.getTime().toString(36) + Math.floor(Math.random() * 100).toString(36),
      customer: customer,
      avatar: customer.charAt(0).toUpperCase(),
      avatarTone: tones[existing.length % tones.length],
      gameKey: fields.gameKey,
      gameName: fields.gameName,
      status: 'pending',
      orderedAt: now.toISOString(),
      completedAt: null,
      items: fields.items,
      itemsTotal: fields.itemsTotal,
      rushFee: fields.rushFee,
      discount: fields.discount,
      total: fields.total,
      note: fields.note,
      account: fields.account,
      password: fields.password,
      hostingDays: fields.hostingDays,
      hostingStartAt: fields.hostingStartAt,
      hostingEndAt: fields.hostingEndAt,
      hostingLogs: []
    };
    newView.saved = true;
    D.updateStore(function (store) {
      D.addOrder(store, order);
    });
    showToast('订单已保存为待完成', 1200);
    setTimeout(function () {
      location.href = 'orders.html';
    }, 900);
  }

  function initNewOrder() {
    if (currentPage() !== 'order-new.html') return;
    var params = new URLSearchParams(location.search);
    var editId = params.get('id');
    var existingOrders = D.getOrders(D.loadStore());
    var existingOrder = editId ? D.findOrder(existingOrders, editId) : null;
    if (editId && !existingOrder) {
      showToast('订单不存在或已被删除', 1600);
      setTimeout(function () { location.href = 'orders.html'; }, 800);
      return;
    }
    var startGame = 'endfield';
    if (existingOrder) {
      if (existingOrder.gameKey && D.GAMES.some(function (g) { return g.key === existingOrder.gameKey; })) {
        startGame = existingOrder.gameKey;
      } else {
        var matched = D.GAMES.some(function (g) { return g.name === existingOrder.gameName; });
        if (matched) {
          for (var gi = 0; gi < D.GAMES.length; gi++) {
            if (D.GAMES[gi].name === existingOrder.gameName) { startGame = D.GAMES[gi].key; break; }
          }
        }
      }
    }
    var data = D.getPriceData(D.loadStore());
    var initial = buildCatalog(startGame);
    newView = {
      game: startGame,
      catalog: initial.catalog,
      leaves: initial.leaves,
      selected: {},
      draft: {},
      collapsed: {},
      pickerCollapsed: {},
      pickerKeyword: '',
      saved: false,
      editingId: existingOrder ? existingOrder.id : null,
      customItems: [],
      priceOverrides: {},
      dailyModes: {},
      hosting: { days: 30, start: D.dateInputFromDate(new Date()), end: D.addDaysToDateInput(D.dateInputFromDate(new Date()), 30) },
      dataRef: data
    };
    ensureCredentialFields();
    ensureHostingCard();
    if (existingOrder) {
      // 把已有订单的项目映射到当前价目表；匹配不到的作为历史项目保留
      var byKey = {};
      var byName = {};
      Object.keys(initial.leaves).forEach(function (id) {
        var leaf = initial.leaves[id];
        byKey[leaf.name + '||' + (leaf.groupTitle || '')] = leaf;
        if (!byName[leaf.name]) byName[leaf.name] = [];
        byName[leaf.name].push(leaf);
      });
      (existingOrder.items || []).forEach(function (it) {
        var leaf = byKey[(it.name || '') + '||' + (it.groupName || '')];
        if (!leaf && byName[it.name] && byName[it.name].length === 1) leaf = byName[it.name][0];
        if (leaf) {
          // 编辑已有订单时保留订单中记录的价格快照与单位
          var orderQty = Number(it.qty) > 0 ? Number(it.qty) : 1;
          if (it.dailyBilling) {
            // 按天计费项目：恢复按天模式、周期天数与订单内单价（不改动价目表）
            var periodDays = Number(it.dailyPeriodDays) > 0 ? Math.round(Number(it.dailyPeriodDays)) : (String(it.listUnit || '').indexOf('年') >= 0 ? 365 : 30);
            if (it.listUnit) leaf.unit = String(it.listUnit);
            newView.dailyModes[leaf.id] = { periodDays: periodDays };
            newView.priceOverrides[leaf.id] = Math.max(0, Math.round(Number(it.unitPrice) || 0));
            newView.selected[leaf.id] = (newView.selected[leaf.id] || 0) + orderQty;
          } else {
            newView.priceOverrides[leaf.id] = Math.max(0, Math.round(Number(it.unitPrice) || 0));
            if (it.unit) leaf.unit = it.unit;
            newView.selected[leaf.id] = (newView.selected[leaf.id] || 0) + orderQty;
          }
        } else {
          newView.customItems.push({
            name: it.name || '项目',
            groupName: it.groupName || '',
            qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
            unit: it.unit || '',
            unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
            amount: Math.max(0, Math.round(Number(it.amount) || 0))
          });
        }
      });

      document.title = '编辑订单 · 代肝台';
      var navTitle = document.querySelector('.mp-nav-title');
      if (navTitle) navTitle.textContent = '编辑订单';
      var backLink = document.querySelector('.mp-back');
      if (backLink) backLink.setAttribute('href', 'order-detail.html?id=' + encodeURIComponent(existingOrder.id));
      var saveBtn = document.getElementById('save-btn');
      if (saveBtn) saveBtn.innerHTML = ICONS.check + '保存修改';
      Array.prototype.slice.call(document.querySelectorAll('.chip[data-game]')).forEach(function (c) {
        var on = c.getAttribute('data-game') === newView.game;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-selected', String(on));
      });
      var custEl = document.getElementById('customer');
      if (custEl) custEl.value = existingOrder.customer || '';
      var noteEl = document.getElementById('note');
      if (noteEl) noteEl.value = existingOrder.note || '';
      var accEl = document.getElementById('account');
      if (accEl) accEl.value = existingOrder.account || '';
      var pwdEl = document.getElementById('password');
      if (pwdEl) pwdEl.value = existingOrder.password || '';
      var feeEl0 = document.getElementById('f-fee');
      if (feeEl0) feeEl0.value = D.moneyPlain(existingOrder.rushFee || 0);
      var discountEl0 = document.getElementById('f-discount');
      if (discountEl0) discountEl0.value = D.moneyPlain(existingOrder.discount || 0);
      if (existingOrder.hostingDays || existingOrder.hostingStartAt || existingOrder.hostingEndAt) {
        newView.hosting = {
          days: existingOrder.hostingDays || 30,
          start: D.dateInputFromIso(existingOrder.hostingStartAt) || newView.hosting.start,
          end: D.dateInputFromIso(existingOrder.hostingEndAt) || newView.hosting.end
        };
      }
    } else {
      newView.selected = defaultSelection(initial.leaves, startGame);
    }
    renderHostingCard();
    renderNewMain();

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var chip = t.closest('.chip[data-game]');
      if (chip) {
        var key = chip.getAttribute('data-game');
        if (!key || key === newView.game) return;
        newView.game = key;
        Array.prototype.slice.call(document.querySelectorAll('.chip[data-game]')).forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-selected', String(on));
        });
        var built = buildCatalog(key);
        newView.catalog = built.catalog;
        newView.leaves = built.leaves;
        newView.selected = defaultSelection(built.leaves, key);
        newView.priceOverrides = {};
        newView.dailyModes = {};
        newView.pickerCollapsed = {};
        renderNewMain();
        showToast('已切换到「' + D.gameByKey(key).name + '」价目表', 1600);
        return;
      }
      if (t.closest('#open-picker')) {
        openPicker();
        return;
      }
      if (t.closest('#picker-close')) {
        closePicker();
        return;
      }
      var selectAllBtn = t.closest('.pk-select-all');
      if (selectAllBtn) {
        var selParentId = selectAllBtn.getAttribute('data-parent-id');
        var ids = parentChildrenIds(selParentId);
        if (ids.length) {
          var allSelected = ids.every(function (id) { return (newView.draft[id] || 0) > 0; });
          ids.forEach(function (id) {
            if (allSelected) {
              delete newView.draft[id];
            } else if (!((newView.draft[id] || 0) > 0)) {
              newView.draft[id] = 1;
            }
          });
          syncPicker();
          showToast(allSelected ? '已取消全选' : '已全选 ' + ids.length + ' 个子项', 1500);
        }
        return;
      }
      var sheet = document.getElementById('picker-sheet');
      if (sheet && t === sheet) {
        closePicker();
        return;
      }
      var head = t.closest('.pk-parent-head');
      if (head) {
        var parentEl = head.closest('.pk-parent');
        var pid = parentEl ? parentEl.getAttribute('data-parent-id') : '';
        var open = head.getAttribute('aria-expanded') === 'true';
        head.setAttribute('aria-expanded', String(!open));
        var childrenEl = parentEl ? parentEl.querySelector('.pk-children') : null;
        if (childrenEl) childrenEl.hidden = open;
        if (pid) newView.pickerCollapsed[pid] = open;
        return;
      }
      var stepBtn = t.closest('[data-step]');
      if (stepBtn) {
        var row = stepBtn.closest('.pk-row');
        if (row) {
          var id = row.getAttribute('data-id');
          var cur = newView.draft[id] || 0;
          var next = Math.max(0, Math.min(dailyMaxQty(id), cur + parseInt(stepBtn.getAttribute('data-step'), 10)));
          if (next > 0) newView.draft[id] = next;
          else delete newView.draft[id];
          syncPicker();
          return;
        }
        var mainRow = stepBtn.closest('.pick-item[data-id]');
        if (mainRow) {
          var mid = mainRow.getAttribute('data-id');
          var mcur = newView.selected[mid] || 0;
          var mnext = Math.max(1, Math.min(dailyMaxQty(mid), mcur + parseInt(stepBtn.getAttribute('data-step'), 10)));
          newView.selected[mid] = mnext;
          // 只更新当前行与合计，避免每次加减数量都重建整个已选列表
          syncMainAmounts();
          recalcNewTotals();
          return;
        }
      }
      var dailyToggle = t.closest('[data-role="toggle-daily"]');
      if (dailyToggle) {
        var did = dailyToggle.getAttribute('data-id');
        var dleaf = did && newView.leaves[did];
        if (dleaf && dailyPeriodDays(dleaf)) {
          if (isDailyItem(did)) {
            delete newView.dailyModes[did];
            delete newView.priceOverrides[did];
            newView.selected[did] = 1;
            renderNewMain();
            showToast('已取消「' + dleaf.name + '」按天计费，恢复按' + dleaf.unit + '计价', 1600);
          } else {
            var periodDays = dailyPeriodDays(dleaf);
            newView.dailyModes[did] = { periodDays: periodDays };
            newView.selected[did] = periodDays;
            newView.priceOverrides[did] = Math.round(toCents(dleaf.price) / periodDays);
            renderNewMain();
            showToast('「' + dleaf.name + '」已按天计费：总价 ÷ ' + periodDays + ' 天', 1600);
          }
        }
        return;
      }
      var collapseBtn = t.closest('.pick-collapse');
      if (collapseBtn) {
        var cid = collapseBtn.getAttribute('data-collapse');
        newView.collapsed[cid] = !newView.collapsed[cid];
        renderNewMain();
        return;
      }
      if (t.closest('#pk-confirm')) {
        newView.selected = copySelection(newView.draft);
        Object.keys(newView.priceOverrides || {}).forEach(function (id) {
          if (!((newView.selected[id] || 0) > 0)) delete newView.priceOverrides[id];
        });
        Object.keys(newView.dailyModes || {}).forEach(function (id) {
          if (!((newView.selected[id] || 0) > 0)) delete newView.dailyModes[id];
        });
        closePicker();
        renderNewMain();
        var hasAny = Object.keys(newView.selected).some(function (k) { return (newView.selected[k] || 0) > 0; });
        showToast(hasAny ? '已加入订单，合计已更新' : '已清空订单项目', 1600);
        return;
      }
      var removeCustomBtn = t.closest('[data-role="remove-custom"]');
      if (removeCustomBtn) {
        var ci = parseInt(removeCustomBtn.getAttribute('data-custom-idx'), 10);
        if (!isNaN(ci) && newView.customItems && newView.customItems[ci]) {
          var removedName = newView.customItems[ci].name;
          newView.customItems.splice(ci, 1);
          renderNewMain();
          showToast('已移除「' + removedName + '」', 1600);
        }
        return;
      }
      if (t.closest('#save-btn')) {
        saveNewOrder();
      }
    });

    var feeEl = document.getElementById('f-fee');
    var discountEl = document.getElementById('f-discount');
    if (feeEl) feeEl.addEventListener('input', recalcNewTotals);
    if (discountEl) discountEl.addEventListener('input', recalcNewTotals);
    var pkSearchInput = document.getElementById('pk-search');
    if (pkSearchInput) {
      pkSearchInput.addEventListener('input', function () {
        if (!newView) return;
        newView.pickerKeyword = pkSearchInput.value || '';
        renderPicker();
        syncPicker();
      });
    }
    // 订单内单独修改项目单价：只写入本订单价格覆盖，不修改价目表
    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute || !newView) return;
      var role = t.getAttribute('data-role');
      if (role === 'item-price') {
        var pid = t.getAttribute('data-id');
        if (!pid || !newView.leaves[pid]) return;
        newView.priceOverrides[pid] = toCents(parseYuan(t.value));
        syncMainAmounts();
        recalcNewTotals();
        return;
      }
      if (role === 'custom-price') {
        var ci = parseInt(t.getAttribute('data-custom-idx'), 10);
        var cit = newView.customItems && newView.customItems[ci];
        if (!cit) return;
        cit.unitPrice = toCents(parseYuan(t.value));
        cit.amount = cit.unitPrice * (Number(cit.qty) > 0 ? Number(cit.qty) : 1);
        syncMainAmounts();
        recalcNewTotals();
        return;
      }
      if (role === 'daily-days') {
        var did = t.getAttribute('data-id');
        if (!did || !newView.leaves[did] || !isDailyItem(did)) return;
        var digits = String(t.value).replace(/[^\d]/g, '').slice(0, 4);
        var days = parseInt(digits, 10);
        if (!isFinite(days) || days < 1) return;
        newView.selected[did] = Math.min(DAILY_MAX_DAYS, days);
        syncMainAmounts();
        recalcNewTotals();
      }
    });
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute || !newView) return;
      var role = t.getAttribute('data-role');
      if (role === 'item-price') {
        var pid = t.getAttribute('data-id');
        if (pid && newView.leaves[pid]) t.value = D.moneyPlain(effectiveUnitCents(pid, newView.leaves[pid]));
      } else if (role === 'custom-price') {
        var ci = parseInt(t.getAttribute('data-custom-idx'), 10);
        var cit = newView.customItems && newView.customItems[ci];
        if (cit) t.value = D.moneyPlain(Math.max(0, Math.round(Number(cit.unitPrice) || 0)));
      } else if (role === 'daily-days') {
        var did = t.getAttribute('data-id');
        if (did && newView.leaves[did] && isDailyItem(did)) {
          t.value = String(newView.selected[did] || newView.dailyModes[did].periodDays);
        }
      }
    });
  }

  function ensureCredentialFields() {
    if (document.getElementById('account')) return;
    var customerEl = document.getElementById('customer');
    var field = customerEl ? customerEl.closest('.field') : null;
    if (!field || !field.parentNode) return;
    field.insertAdjacentHTML(
      'afterend',
      '<label class="field" for="account"><span class="field-label">客户账号</span>' +
        '<input class="input" id="account" type="text" maxlength="80" placeholder="游戏账号（选填）" autocomplete="off"></label>' +
        '<label class="field" for="password"><span class="field-label">客户密码</span>' +
        '<input class="input" id="password" type="text" maxlength="80" placeholder="游戏密码（选填，详情中默认隐藏）" autocomplete="off"></label>',
    );
  }

  /* ==================== 订单详情 ==================== */
  var detailOrder = null;

  function renderDetail(order) {
    if (!order) return;
    var done = order.status === 'done';
    var sumNames = (order.items || []).map(function (it) { return it.name; }).join(' + ');
    var hp = D.isHostingOrder(order) ? D.hostingProgress(order) : null;
    var hostingHtml = '';
    if (hp) {
      var hostStatus = hp.status === 'active' ? '进行中' : hp.status === 'upcoming' ? '未开始' : '已结束';
      var hostTag = hp.status === 'active' ? 'tag--done' : hp.status === 'upcoming' ? 'tag--lime' : 'tag--muted';
      hostingHtml =
        '<section class="card detail-card android-hosting-progress" data-testid="hosting-progress">' +
        '<div class="card-label android-host-label"><span>托管进度</span><span class="tag ' + hostTag + '">' + hostStatus + '</span></div>' +
        '<div class="hosting-progress-line"><span class="hosting-progress-day">第 ' + hp.dayNumber + ' / ' + hp.totalDays + ' 天</span>' +
        '<span class="android-host-remaining">剩余 ' + hp.remainingDays + ' 天</span></div>' +
        '<div class="hosting-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + hp.percent + '" aria-label="托管进度">' +
        '<div class="hosting-progress-fill" style="width:' + hp.percent + '%"></div></div>' +
        '<div class="hosting-progress-meta"><span>开始：' + esc(D.formatDetailTime(hp.startAt)) + '</span><span>结束：' + esc(D.formatDetailTime(hp.endAt)) + '</span></div>' +
        '</section>';
    }
    var account = (order.account || '').trim();
    var password = order.password || '';
    var credHtml = '';
    if (account || password) {
      credHtml =
        '<section class="card detail-card android-credentials" data-testid="order-credentials">' +
        '<div class="card-label">客户账号信息</div>' +
        '<div class="cred-row"><span class="cred-label">账号</span>' +
        '<span class="cred-value" data-testid="order-account-value">' + esc(account || '未填写') + '</span>' +
        (account ? '<button class="cred-copy" type="button" data-copy-cred="account">复制</button>' : '') +
        '</div>' +
        '<div class="cred-row"><span class="cred-label">密码</span>' +
        '<span class="cred-value cred-password" data-testid="order-password-value" data-password="' + esc(password) + '" data-visible="0">' +
        (password ? '••••••' : '未填写') + '</span>' +
        (password
          ? '<button class="cred-toggle" type="button" data-toggle-password>显示密码</button>' +
            '<button class="cred-copy" type="button" data-copy-cred="password">复制</button>'
          : '') +
        '</div>' +
        '<div class="hint-box">账号密码仅保存在本机，请勿在公共设备上展示。</div>' +
        '</section>';
    }
    var orderItems = Array.isArray(order.items) ? order.items : [];
    var doneCount = 0;
    orderItems.forEach(function (it) { if (it.completed) doneCount++; });
    var itemPercent = orderItems.length ? Math.round((doneCount / orderItems.length) * 100) : 0;
    var progressRows = orderItems.map(function (it, idx) {
      var imgs = Array.isArray(it.proofImages) ? it.proofImages : [];
      var row =
        '<div class="android-progress-item' + (it.completed ? ' is-done' : '') + '" data-testid="progress-item-' + idx + '">' +
        '<div class="android-progress-row">' +
        '<button class="progress-check' + (it.completed ? ' is-done' : '') + '" type="button" role="checkbox" aria-checked="' + (it.completed ? 'true' : 'false') + '" aria-label="确认完成 ' + esc(it.name) + '" data-toggle-item data-index="' + idx + '">' +
        (it.completed ? ICONS.check : '') +
        '</button>' +
        '<div class="grow">' +
        '<div class="android-progress-name">' + esc(it.name) + '</div>' +
        '<div class="android-progress-meta">' + esc(it.groupName || '项目') + ' · ' +
        (it.completed
          ? '已完成' + (it.completedAt ? ' · ' + esc(D.formatDetailTime(it.completedAt)) : '')
          : '待确认') +
        '</div></div>' +
        '<button class="cred-copy" type="button" data-add-proof="item" data-index="' + idx + '" aria-label="添加凭证 ' + esc(it.name) + '">凭证</button>' +
        '</div>';
      if (imgs.length) {
        row += '<div class="proof-list">' + imgs.map(function (src, i) {
          return '<div class="proof-thumb"><img src="' + src + '" alt="' + esc(it.name) + ' 完成凭证 ' + (i + 1) + '">' +
            '<button type="button" class="proof-del" data-remove-proof="item" data-index="' + idx + '" data-img-index="' + i + '" aria-label="删除凭证 ' + esc(it.name) + ' ' + (i + 1) + '">×</button></div>';
        }).join('') + '</div>';
      }
      row += '</div>';
      return row;
    }).join('');
    var progressHtml =
      '<section class="card detail-card android-progress" data-testid="order-progress">' +
      '<div class="card-label android-host-label"><span>任务完成进度</span><span class="tag ' + (orderItems.length && doneCount === orderItems.length ? 'tag--done' : 'tag--muted') + '">已完成 ' + doneCount + ' / ' + orderItems.length + ' 项</span></div>' +
      '<div class="hosting-progress-line"><span class="hosting-progress-day">已完成 ' + doneCount + ' / ' + orderItems.length + ' 项</span><span class="android-host-remaining">' + itemPercent + '%</span></div>' +
      '<div class="hosting-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + itemPercent + '" aria-label="任务完成进度"><div class="hosting-progress-fill" style="width:' + itemPercent + '%"></div></div>' +
      '<div class="android-progress-list">' + (progressRows || '<div class="android-progress-meta">订单没有可确认的项目</div>') + '</div>' +
      '<div class="hint-box">每完成一个项目/子项即可单独确认，并可导入图片作为完成凭证（每个项目最多 ' + D.MAX_PROOF_IMAGES + ' 张）。</div>' +
      '</section>';
    var dailyHtml = '';
    if (hp) {
      var logs = Array.isArray(order.hostingLogs) ? order.hostingLogs : [];
      var today = D.todayKey ? D.todayKey() : D.dateInputFromDate(new Date());
      var todayLog = null;
      logs.forEach(function (l) { if (l.date === today) todayLog = l; });
      var historyLogs = logs.filter(function (l) { return l.date !== today; }).slice().sort(function (a, b) {
        return String(b.date).localeCompare(String(a.date));
      });
      dailyHtml =
        '<section class="card detail-card android-hosting-daily" data-testid="hosting-daily">' +
        '<div class="card-label android-host-label"><span>每日托管确认</span><span class="tag ' + (todayLog ? 'tag--done' : 'tag--lime') + '">已确认 ' + logs.length + ' 天</span></div>' +
        '<div class="hosting-today-row" data-testid="hosting-today">' +
        '<div class="grow"><div class="hosting-today-title">今日托管（' + esc(today) + '）</div>' +
        '<div class="android-progress-meta">' + (todayLog ? '已确认完成 · ' + esc(D.formatDetailTime(todayLog.confirmedAt)) : '完成今天的托管任务后点击右侧按钮确认') + '</div></div>' +
        (todayLog
          ? '<div class="android-inline-actions"><button class="cred-copy" type="button" data-add-proof="hosting" data-date="' + esc(today) + '" aria-label="添加今日托管凭证">添加凭证</button>' +
            '<button class="cred-copy" type="button" data-hosting-unconfirm="' + esc(today) + '" aria-label="取消今日托管确认">取消确认</button></div>'
          : '<button class="btn btn--primary" type="button" data-hosting-confirm="' + esc(today) + '">确认今日托管完成</button>') +
        '</div>';
      if (todayLog && todayLog.images && todayLog.images.length) {
        dailyHtml += '<div class="proof-list">' + todayLog.images.map(function (src, i) {
          return '<div class="proof-thumb"><img src="' + src + '" alt="今日托管凭证 ' + (i + 1) + '">' +
            '<button type="button" class="proof-del" data-remove-proof="hosting" data-date="' + esc(today) + '" data-img-index="' + i + '" aria-label="删除托管凭证 ' + (i + 1) + '">×</button></div>';
        }).join('') + '</div>';
      }
      if (historyLogs.length) {
        dailyHtml += '<div class="hosting-log-list" data-testid="hosting-log-list">' + historyLogs.map(function (log) {
          var imgs = Array.isArray(log.images) ? log.images : [];
          var row = '<div class="hosting-log-row" data-testid="hosting-log-' + esc(log.date) + '">' +
            '<div class="row row-wrap"><span class="tag tag--done">' + esc(log.date) + '</span>' +
            '<span class="android-progress-meta">已确认 ' + esc(D.formatDetailTime(log.confirmedAt)) + ' · ' + imgs.length + ' 张凭证</span></div>' +
            '<div class="android-inline-actions"><button class="cred-copy" type="button" data-add-proof="hosting" data-date="' + esc(log.date) + '" aria-label="添加 ' + esc(log.date) + ' 托管凭证">凭证</button>' +
            '<button class="cred-copy" type="button" data-hosting-unconfirm="' + esc(log.date) + '" aria-label="取消 ' + esc(log.date) + ' 托管确认">取消确认</button></div>';
          if (imgs.length) {
            row += '<div class="proof-list">' + imgs.map(function (src, i) {
              return '<div class="proof-thumb"><img src="' + src + '" alt="' + esc(log.date) + ' 托管凭证 ' + (i + 1) + '">' +
                '<button type="button" class="proof-del" data-remove-proof="hosting" data-date="' + esc(log.date) + '" data-img-index="' + i + '" aria-label="删除 ' + esc(log.date) + ' 托管凭证 ' + (i + 1) + '">×</button></div>';
            }).join('') + '</div>';
          }
          return row + '</div>';
        }).join('') + '</div>';
      }
      dailyHtml += '<div class="hint-box">托管类订单每天完成后确认一次，并可为每天上传图片作为完成证明。</div></section>';
    }
    var wrap = document.querySelector('.wrap');
    var itemsHtml = (order.items || []).map(function (it) {
      var unit = it.unit || '';
      return '<div class="line-item">' +
        '<div>' +
        '<div class="li-name">' + esc(it.name) + '</div>' +
        '<div class="li-meta">' + (unit ? '× ' + esc(it.qty) + ' ' + esc(unit) + ' · ' : '× ' + esc(it.qty) + ' · ') + '单价 ' + D.moneyText(it.unitPrice || 0) + '</div>' +
        '</div>' +
        '<div class="li-price"><span class="yen">¥</span>' + D.moneyPlain(it.amount || 0) + '</div>' +
        '</div>';
    }).join('');
    if (wrap) {
      wrap.innerHTML =
        '<section class="card od-hero" style="margin-top: 4px;">' +
        '<div class="od-statusrow">' +
        '<span class="tag ' + (done ? 'tag--done' : 'tag--todo') + '" id="od-status-tag">' + (done ? '已完成' : '待完成') + '</span>' +
        '<span class="tag tag--muted">' + esc(order.gameName || '未分类') + '</span>' +
        '<span class="od-id">#' + esc(String(order.id).toUpperCase()) + '</span>' +
        '</div>' +
        '<h1 class="od-customer">' + esc(order.customer) + '</h1>' +
        '<div class="od-meta">下单 ' + esc(D.formatDetailTime(order.orderedAt)) + ' · ' + esc(sumNames) +
        '<span id="od-done-meta">' + (done && order.completedAt ? ' · 完成于 ' + esc(D.formatClock(order.completedAt)) : '') + '</span></div>' +
        '</section>' +
        hostingHtml +
        dailyHtml +
        progressHtml +
        credHtml +
        '<section class="card detail-card" aria-label="订单明细">' +
        '<div class="card-label">订单明细</div>' + itemsHtml +
        '<div class="sum-rows">' +
        '<div class="sum-row"><span>明细合计</span><span class="val">' + D.moneyText(order.itemsTotal || 0) + '</span></div>' +
        '<div class="sum-row"><span>加急费</span><span class="val">' + D.moneyText(order.rushFee || 0) + '</span></div>' +
        '<div class="sum-row"><span>优惠</span><span class="val">-' + D.moneyText(order.discount || 0) + '</span></div>' +
        '<div class="sum-row sum-row--total"><span>实收</span><span class="val"><span class="yen">¥</span>' + D.moneyPlain(order.total || 0) + '</span></div>' +
        '</div>' +
        '<div class="od-tip">' + ICONS.bolt + '<span>价格快照：保存时的价目，之后修改价目表不影响本单。</span></div>' +
        '</section>' +
        '<section class="card detail-card" aria-label="客户备注">' +
        '<div class="card-label">客户备注</div>' +
        '<p class="od-note">' + esc(order.note || '暂无备注') + '</p>' +
        '</section>';
    }
    var finishBtn = document.getElementById('finish-btn');
    if (finishBtn) {
      if (done) {
        finishBtn.className = 'btn btn--soft btn--grow';
        finishBtn.disabled = true;
        finishBtn.innerHTML = '已完成';
      } else {
        finishBtn.className = 'btn btn--primary btn--grow';
        finishBtn.disabled = false;
        finishBtn.innerHTML = ICONS.check + '标记完成';
      }
    }
  }

  function renderDetailMissing() {
    var wrap = document.querySelector('.wrap');
    if (wrap) wrap.innerHTML = '<div class="android-empty-card">订单不存在或已被删除。</div>';
    var actionbar = document.querySelector('.mp-actionbar');
    if (actionbar) actionbar.hidden = true;
  }

  function initDetail() {
    if (currentPage() !== 'order-detail.html') return;
    var params = new URLSearchParams(location.search);
    var id = params.get('id');
    var orders = D.getOrders(D.loadStore());
    var order = id ? D.findOrder(orders, id) : orders[0] || null;
    if (!order) {
      detailOrder = null;
      renderDetailMissing();
      return;
    }
    detailOrder = order;
    var actionbar = document.querySelector('.mp-actionbar');
    if (actionbar && !document.getElementById('edit-order-btn')) {
      var copyBtn = actionbar.querySelector('[data-copy]');
      if (copyBtn) {
        copyBtn.insertAdjacentHTML('afterend', '<button class="btn btn--ghost" type="button" id="edit-order-btn">编辑</button>');
      } else {
        actionbar.insertAdjacentHTML('afterbegin', '<button class="btn btn--ghost" type="button" id="edit-order-btn">编辑</button>');
      }
    }
    renderDetail(order);

    var proofInput = document.getElementById('proof-input');
    if (!proofInput) {
      proofInput = document.createElement('input');
      proofInput.type = 'file';
      proofInput.id = 'proof-input';
      proofInput.accept = 'image/*';
      proofInput.multiple = true;
      proofInput.hidden = true;
      proofInput.setAttribute('aria-label', '选择完成凭证图片');
      document.body.appendChild(proofInput);
    }
    var proofTarget = null;
    var refreshDetail = function () {
      if (!detailOrder) return;
      var next = D.findOrder(D.getOrders(D.loadStore()), detailOrder.id);
      if (next) {
        detailOrder = next;
        renderDetail(next);
      }
    };
    proofInput.addEventListener('change', function () {
      // 先取出文件再清空 input，避免 FileList 被同步清空
      var files = Array.prototype.slice.call(proofInput.files || []);
      proofInput.value = '';
      var target = proofTarget;
      proofTarget = null;
      if (!target || !files.length || !detailOrder) return;
      compressProofFiles(files).then(function (images) {
        if (!detailOrder) return;
        var res = null;
        D.updateStore(function (store) {
          if (target.kind === 'item') res = D.addItemProofImages(store, detailOrder.id, target.index, images);
          else if (target.kind === 'hosting') res = D.addHostingDayProofImages(store, detailOrder.id, target.date, images);
        });
        if (res && res.ok) showToast('已添加 ' + images.length + ' 张完成凭证', 1700);
        else showToast((res && res.error) || '添加凭证失败', 1800);
        refreshDetail();
      }).catch(function (e) {
        showToast(String((e && e.message) || '读取图片失败'), 1800);
      });
    });

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#edit-order-btn')) {
        if (detailOrder) location.href = 'order-new.html?id=' + encodeURIComponent(detailOrder.id);
        return;
      }
      var toggleItemBtn = t.closest('[data-toggle-item]');
      if (toggleItemBtn) {
        if (!detailOrder) return;
        var toggleIdx = parseInt(toggleItemBtn.getAttribute('data-index'), 10);
        var targetItem = detailOrder.items && detailOrder.items[toggleIdx];
        if (!targetItem) return;
        var nextCompleted = !targetItem.completed;
        D.updateStore(function (store) {
          D.setItemCompleted(store, detailOrder.id, toggleIdx, nextCompleted);
        });
        refreshDetail();
        showToast(nextCompleted ? '已确认完成「' + targetItem.name + '」' : '已取消完成「' + targetItem.name + '」', 1700);
        return;
      }
      var addProofBtn = t.closest('[data-add-proof]');
      if (addProofBtn) {
        if (!detailOrder) return;
        var proofKind = addProofBtn.getAttribute('data-add-proof');
        if (proofKind === 'item') {
          proofTarget = { kind: 'item', index: parseInt(addProofBtn.getAttribute('data-index'), 10) };
        } else {
          proofTarget = { kind: 'hosting', date: addProofBtn.getAttribute('data-date') || '' };
        }
        proofInput.click();
        return;
      }
      var removeProofBtn = t.closest('[data-remove-proof]');
      if (removeProofBtn) {
        if (!detailOrder) return;
        var removeKind = removeProofBtn.getAttribute('data-remove-proof');
        var imgIdx = parseInt(removeProofBtn.getAttribute('data-img-index'), 10);
        D.updateStore(function (store) {
          if (removeKind === 'item') {
            D.removeItemProofImage(store, detailOrder.id, parseInt(removeProofBtn.getAttribute('data-index'), 10), imgIdx);
          } else {
            D.removeHostingDayProofImage(store, detailOrder.id, removeProofBtn.getAttribute('data-date') || '', imgIdx);
          }
        });
        refreshDetail();
        showToast('已删除凭证', 1600);
        return;
      }
      var hostingConfirmBtn = t.closest('[data-hosting-confirm]');
      if (hostingConfirmBtn) {
        if (!detailOrder) return;
        var confirmDate = hostingConfirmBtn.getAttribute('data-hosting-confirm');
        var confirmRes = null;
        D.updateStore(function (store) {
          confirmRes = D.confirmHostingDay(store, detailOrder.id, confirmDate);
        });
        if (confirmRes && confirmRes.ok) {
          refreshDetail();
          showToast('今日托管已完成确认', 1700);
        } else {
          showToast((confirmRes && confirmRes.error) || '确认失败', 1800);
        }
        return;
      }
      var hostingUnconfirmBtn = t.closest('[data-hosting-unconfirm]');
      if (hostingUnconfirmBtn) {
        if (!detailOrder) return;
        var unconfirmDate = hostingUnconfirmBtn.getAttribute('data-hosting-unconfirm');
        D.updateStore(function (store) {
          D.removeHostingDayConfirmation(store, detailOrder.id, unconfirmDate);
        });
        refreshDetail();
        showToast('已取消 ' + unconfirmDate + ' 的托管确认', 1700);
        return;
      }
      if (t.closest('[data-toggle-password]')) {
        var pwEl = document.querySelector('[data-testid="order-password-value"]');
        var toggleBtn = t.closest('[data-toggle-password]');
        if (pwEl) {
          var visible = pwEl.getAttribute('data-visible') === '1';
          pwEl.textContent = visible ? '••••••' : pwEl.getAttribute('data-password') || '';
          pwEl.setAttribute('data-visible', visible ? '0' : '1');
          toggleBtn.textContent = visible ? '显示密码' : '隐藏密码';
        }
        return;
      }
      var copyCred = t.closest('[data-copy-cred]');
      if (copyCred) {
        var kind = copyCred.getAttribute('data-copy-cred');
        var value = detailOrder ? (kind === 'account' ? String(detailOrder.account || '').trim() : String(detailOrder.password || '')) : '';
        if (value && navigator.clipboard && navigator.clipboard.writeText) {
          try { navigator.clipboard.writeText(value); } catch (err) {}
        }
        showToast(kind === 'account' ? '已复制账号' : '已复制密码', 1600);
        return;
      }
      if (t.closest('[data-copy]')) {
        showToast('已复制订单摘要，可直接发给客户', 1700);
        return;
      }
      var finishBtn = t.closest('#finish-btn');
      if (finishBtn) {
        if (!detailOrder || detailOrder.status === 'done') return;
        var sheet = document.getElementById('finish-sheet');
        var desc = sheet ? sheet.querySelector('.sheet-desc') : null;
        if (desc) {
          desc.textContent = '完成后记录完成时间 ' + D.formatDetailTime(new Date().toISOString()) + '，订单移入已完成并计入今日收入；已保存的客户账号与密码会自动清除。';
        }
        if (sheet) sheet.hidden = false;
        return;
      }
      if (t.closest('#sheet-cancel')) {
        var s1 = document.getElementById('finish-sheet');
        if (s1) s1.hidden = true;
        return;
      }
      var sheetEl = document.getElementById('finish-sheet');
      if (sheetEl && t === sheetEl) {
        sheetEl.hidden = true;
        return;
      }
      if (t.closest('#sheet-ok')) {
        var s2 = document.getElementById('finish-sheet');
        if (s2) s2.hidden = true;
        if (!detailOrder) return;
        var updated = null;
        D.updateStore(function (store) {
          updated = D.completeOrder(store, detailOrder.id);
        });
        if (!updated) return;
        detailOrder = updated;
        renderDetail(updated);
        showToast('订单已完成，已计入今日收入，账号密码已自动清除', 1900);
      }
    });
  }

  initNewOrder();
  initDetail();
})();
