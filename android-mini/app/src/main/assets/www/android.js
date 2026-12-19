(function () {
  // 返回按钮：有历史记录时返回上一页，否则走链接目标
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-back]') : null;
    if (!el) return;
    if (window.history.length > 1) {
      e.preventDefault();
      window.history.back();
    }
  }, true);

  // 代肝订单页：游戏分类卡片筛选（与小程序的分类筛选一致），并与状态筛选联动
  var orderCards = Array.prototype.slice.call(document.querySelectorAll('.order-list .order-card'));
  var gameCards = Array.prototype.slice.call(document.querySelectorAll('.hscroll .game-card'));
  var emptyEl = document.querySelector('.order-empty');
  if (orderCards.length && gameCards.length) {
    var applyFilters = function () {
      var activeGame = document.querySelector('.hscroll .game-card.is-active');
      var gameName = activeGame && activeGame.querySelector('.gc-name')
        ? activeGame.querySelector('.gc-name').textContent.trim()
        : '全部订单';
      var activeStatus = document.querySelector('.seg button.is-active');
      var status = activeStatus ? activeStatus.dataset.status : 'all';
      var shown = 0;
      orderCards.forEach(function (order) {
        var badge = order.querySelector('.game-badge');
        var gn = badge ? badge.textContent.trim() : '';
        var gameOk = gameName === '全部订单' || (gameName === '未分类' ? !gn : gn === gameName);
        var statusOk = status === 'all' || order.dataset.status === status;
        var ok = gameOk && statusOk;
        order.hidden = !ok;
        if (ok) shown++;
      });
      if (emptyEl) emptyEl.classList.toggle('is-show', shown === 0);
    };
    gameCards.forEach(function (card) {
      card.addEventListener('click', function (e) {
        e.preventDefault();
        gameCards.forEach(function (c) { c.classList.toggle('is-active', c === card); });
        applyFilters();
      });
    });
    // 设计稿脚本先按状态筛选，这里在其后再叠加当前游戏分类
    Array.prototype.slice.call(document.querySelectorAll('.seg button')).forEach(function (btn) {
      btn.addEventListener('click', function () { applyFilters(); });
    });
  }
})();
