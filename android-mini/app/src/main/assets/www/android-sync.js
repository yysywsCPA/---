/* 代肝台 · 安卓端云端同步（WebDAV：自动逐级创建云端文件夹；支持原生桥 / fetch 两种传输） */
(function () {
  if (!window.DaiganData) return;
  var D = window.DaiganData;
  var SYNC_FORMAT = 'daigan-mini-sync';
  var SYNC_SCHEMA_VERSION = 1;
  var DEFAULT_URL = 'https://dav.jianguoyun.com/dav/';
  var DEFAULT_PATH = 'daigan-mini/sync.json';

  function defaultConfig() {
    return {
      enabled: false,
      provider: 'webdav',
      url: DEFAULT_URL,
      username: '',
      password: '',
      remotePath: DEFAULT_PATH,
      token: '',
      gistId: '',
      lastSyncAt: '',
      lastSyncAction: '',
      lastSyncMessage: ''
    };
  }

  function normalizeRemotePath(raw) {
    var p = String(raw || DEFAULT_PATH).trim().replace(/^\/+/, '');
    if (!p) p = DEFAULT_PATH;
    if (p.charAt(p.length - 1) === '/') p += 'sync.json';
    if (!/\.json$/i.test(p)) p += '.json';
    return p;
  }

  function readConfig() {
    var store = D.loadStore();
    var raw = store.sync && typeof store.sync === 'object' ? store.sync : {};
    var cfg = defaultConfig();
    Object.keys(cfg).forEach(function (k) {
      if (k === 'enabled') {
        if (typeof raw.enabled === 'boolean') cfg.enabled = raw.enabled;
      } else if (raw[k] !== undefined && raw[k] !== null) {
        cfg[k] = String(raw[k]);
      }
    });
    return cfg;
  }

  function saveConfig(cfg) {
    var store = D.loadStore();
    store.sync = cfg;
    // 只写同步配置，不修改 dataUpdatedAt（避免把配置改动误判为业务数据更新）
    D.saveStore(store);
  }

  function validateConfig(cfg) {
    var url = String(cfg.url || '').trim();
    try {
      var u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
    } catch (e) {
      return 'WebDAV 地址无效，需以 http:// 或 https:// 开头';
    }
    if (!String(cfg.username || '').trim()) return '请填写 WebDAV 账号（坚果云登录邮箱）';
    if (!String(cfg.password || '')) return '请填写应用密码（坚果云「安全 → 第三方应用管理」生成的应用密码）';
    var path = normalizeRemotePath(cfg.remotePath);
    if (path.split('/').some(function (seg) { return seg === '..' || seg === '.'; })) return '云端文件路径无效';
    return null;
  }

  function baseUrlOf(cfg) {
    var u = String(cfg.url || '').trim();
    return u.charAt(u.length - 1) === '/' ? u : u + '/';
  }

  function fileUrl(cfg) {
    var path = normalizeRemotePath(cfg.remotePath);
    var encoded = path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    return baseUrlOf(cfg) + encoded;
  }

  function dirUrl(cfg, rel) {
    var segs = String(rel || '').split('/').filter(Boolean).map(encodeURIComponent);
    return baseUrlOf(cfg) + segs.join('/') + '/';
  }

  function basicAuth(username, password) {
    return 'Basic ' + btoa(unescape(encodeURIComponent(String(username || '').trim() + ':' + String(password || ''))));
  }

  function friendly(status, action) {
    if (status === 401 || status === 403) return '坚果云账号或应用密码错误 / 无权限（HTTP ' + status + '）。请确认使用坚果云「第三方应用管理」生成的应用密码，而不是登录密码。';
    if (status === 404) return '云端文件不存在（HTTP 404）';
    if (status === 405) return 'WebDAV 服务不允许该操作（HTTP 405）';
    if (status === 409) return '云端文件夹无法创建或不存在（HTTP 409）。请确认 WebDAV 地址是坚果云根地址 https://dav.jianguoyun.com/dav/，且路径位于文件夹内（默认 daigan-mini/sync.json 会自动创建文件夹）。';
    if (status === 507 || status === 413) return '云端空间不足或文件过大（HTTP ' + status + '）';
    return action + '失败（HTTP ' + status + '）';
  }

  /** HTTP 请求：Android 上优先走原生桥 AndroidDav（不受 WebView 跨域限制）；浏览器/测试环境走 fetch */
  function httpRequest(method, url, headers, bodyText) {
    headers = headers || {};
    if (window.AndroidDav && typeof window.AndroidDav.request === 'function') {
      try {
        var raw = window.AndroidDav.request(method, url, JSON.stringify(headers), bodyText || '');
        var parsed = JSON.parse(raw);
        if (parsed.error && !parsed.status) {
          return Promise.resolve({ ok: false, error: '连接云端同步服务失败：' + parsed.error + '。请检查网络与 WebDAV 地址。' });
        }
        return Promise.resolve({ ok: true, status: Number(parsed.status) || 0, text: String(parsed.body || '') });
      } catch (e) {
        return Promise.resolve({ ok: false, error: '连接云端同步服务失败：' + String((e && e.message) || e) });
      }
    }
    var init = { method: method, headers: headers };
    if (method !== 'GET' && method !== 'HEAD') init.body = bodyText || '';
    return fetch(url, init)
      .then(function (res) {
        return res.text().then(function (text) {
          return { ok: true, status: res.status, text: text };
        });
      })
      .catch(function (e) {
        return { ok: false, error: '连接云端同步服务失败：' + String((e && e.message) || e) + '。请检查网络与 WebDAV 地址。' };
      });
  }

  /* ==================== WebDAV 提供方 ==================== */
  function ensureWebdavDirs(cfg) {
    var segments = normalizeRemotePath(cfg.remotePath).split('/').filter(Boolean);
    if (segments.length <= 1) return Promise.resolve({ ok: true });
    var headers = { Authorization: basicAuth(cfg.username, cfg.password), 'Content-Length': '0' };
    var chain = Promise.resolve({ ok: true });
    var accum = '';
    segments.slice(0, -1).forEach(function (seg) {
      accum = accum ? accum + '/' + seg : seg;
      var target = dirUrl(cfg, accum);
      chain = chain.then(function (prev) {
        if (!prev.ok) return prev;
        return httpRequest('MKCOL', target, headers, '').then(function (res) {
          if (!res.ok) return res;
          if (res.status === 401 || res.status === 403) return { ok: false, error: friendly(res.status, '创建云端同步文件夹') };
          // 201 已创建 / 405 已存在 / 2xx / 3xx 正常；409 继续后续步骤（PUT 会给出最终结果）
          return { ok: true };
        });
      });
    });
    return chain;
  }

  function webdavPull(cfg) {
    var headers = { Authorization: basicAuth(cfg.username, cfg.password), Accept: 'application/json, */*' };
    return httpRequest('GET', fileUrl(cfg), headers, '').then(function (res) {
      if (!res.ok) return res;
      // 坚果云在父文件夹不存在时 GET 返回 409（而非 404），视为云端尚无同步文件
      if (res.status === 404 || res.status === 409) return { ok: true, exists: false };
      if (res.status < 200 || res.status >= 300) return { ok: false, error: friendly(res.status, '读取云端同步文件') };
      if (!String(res.text || '').trim()) return { ok: true, exists: false };
      try {
        return { ok: true, exists: true, file: JSON.parse(res.text) };
      } catch (e) {
        return { ok: false, error: '云端同步文件损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
      }
    });
  }

  function webdavPush(cfg, file) {
    var text = JSON.stringify(file);
    if (text.length > 30 * 1024 * 1024) return Promise.resolve({ ok: false, error: '本地数据超过 30MB，无法通过 WebDAV 同步' });
    var headers = { Authorization: basicAuth(cfg.username, cfg.password), 'Content-Type': 'application/json; charset=utf-8' };
    var putOnce = function () {
      return httpRequest('PUT', fileUrl(cfg), headers, text);
    };
    return ensureWebdavDirs(cfg).then(function (dirs) {
      if (!dirs.ok) return dirs;
      return putOnce().then(function (res) {
        if (!res.ok) return res;
        if (res.status === 404 || res.status === 409) {
          // 文件夹可能尚未生效：重新逐级创建后再上传一次
          return ensureWebdavDirs(cfg).then(function () { return putOnce(); });
        }
        return res;
      });
    }).then(function (res) {
      if (!res.ok) return res;
      if (res.status < 200 || res.status >= 300) return { ok: false, error: friendly(res.status, '上传云端同步文件') };
      return { ok: true };
    });
  }

  /* ==================== 同步核心 ==================== */
  function providerPull(cfg) {
    return webdavPull(cfg);
  }

  function providerPush(cfg, file) {
    return webdavPush(cfg, file);
  }

  function localSnapshot() {
    var store = D.loadStore();
    var data = {};
    Object.keys(store).forEach(function (k) {
      if (k === 'sync' || k === 'dataUpdatedAt') return;
      data[k] = store[k];
    });
    return {
      data: data,
      savedAt: typeof store.dataUpdatedAt === 'string' && store.dataUpdatedAt ? store.dataUpdatedAt : null
    };
  }

  function parseRemoteFile(raw) {
    if (!raw || typeof raw !== 'object') return { ok: false, error: '云端同步文件格式不正确' };
    if (raw.format !== SYNC_FORMAT) return { ok: false, error: '云端文件不是本应用生成的同步数据' };
    if (raw.schemaVersion !== SYNC_SCHEMA_VERSION) return { ok: false, error: '云端同步文件版本不兼容，已停止同步' };
    if (typeof raw.savedAt !== 'string' || isNaN(Date.parse(raw.savedAt))) return { ok: false, error: '云端同步文件缺少有效的保存时间' };
    if (!raw.data || typeof raw.data !== 'object') return { ok: false, error: '云端同步文件缺少数据内容' };
    return { ok: true, file: raw };
  }

  function decideAction(hasRemote, localSavedAt, remoteSavedAt) {
    if (!hasRemote) return 'upload';
    // 全新设备 / 本机没有任何业务数据改动：优先拉取云端数据
    if (!localSavedAt) return 'download';
    var localTime = Date.parse(localSavedAt);
    var remoteTime = Date.parse(remoteSavedAt || '');
    if (isNaN(localTime)) return 'download';
    if (isNaN(remoteTime)) return 'download';
    if (remoteTime > localTime) return 'download';
    if (localTime > remoteTime) return 'upload';
    return 'same';
  }

  function applyDownload(file, cfg) {
    var next = {};
    Object.keys(file.data).forEach(function (k) {
      if (k === 'sync' || k === 'dataUpdatedAt') return;
      next[k] = file.data[k];
    });
    next.sync = cfg;
    next.dataUpdatedAt = file.savedAt;
    D.saveStore(next);
  }

  var inFlight = null;

  function syncNow() {
    if (inFlight) return inFlight;
    inFlight = doSyncNow().then(
      function (r) { inFlight = null; return r; },
      function (e) { inFlight = null; return { ok: false, error: String((e && e.message) || e) }; }
    );
    return inFlight;
  }

  function doSyncNow() {
    var cfg = readConfig();
    if (!cfg.enabled) return Promise.resolve({ ok: false, error: '请先启用云端同步并保存配置' });
    var err = validateConfig(cfg);
    if (err) return Promise.resolve({ ok: false, error: err });
    var local = localSnapshot();
    return providerPull(cfg).then(function (remote) {
      if (!remote.ok) return remote;
      var remoteFile = null;
      if (remote.exists) {
        var parsed = parseRemoteFile(remote.file);
        if (!parsed.ok) return parsed;
        remoteFile = parsed.file;
      }
      var action = decideAction(!!remoteFile, local.savedAt, remoteFile ? remoteFile.savedAt : null);
      if (action === 'download') {
        applyDownload(remoteFile, cfg);
        return { ok: true, action: 'download', savedAt: remoteFile.savedAt, message: '已下载：云端数据较新，已覆盖本机数据' };
      }
      if (action === 'upload') {
        var savedAt = local.savedAt || new Date().toISOString();
        var file = { format: SYNC_FORMAT, schemaVersion: SYNC_SCHEMA_VERSION, savedAt: savedAt, deviceName: '安卓端', data: local.data };
        return providerPush(cfg, file).then(function (pushed) {
          if (!pushed.ok) return pushed;
          return { ok: true, action: 'upload', savedAt: savedAt, message: '已上传：本机数据较新，已同步到云端' };
        });
      }
      return { ok: true, action: 'same', savedAt: local.savedAt, message: '本机与云端数据一致，无需同步' };
    }).then(function (result) {
      if (result && result.ok) {
        var latest = readConfig();
        latest.lastSyncAt = new Date().toISOString();
        latest.lastSyncAction = result.action;
        latest.lastSyncMessage = result.message;
        saveConfig(latest);
      }
      return result;
    });
  }

  /* ==================== 界面：我的页同步入口 + 设置页同步配置 ==================== */
  function formatSyncTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + D.pad2(d.getHours()) + ':' + D.pad2(d.getMinutes());
  }

  function applyMeSummary() {
    if ((location.pathname.split('/').pop() || '') !== 'me.html') return;
    var cfg = readConfig();
    var rows = Array.prototype.slice.call(document.querySelectorAll('.menu-row'));
    var syncRow = null;
    rows.forEach(function (row) {
      if (row.textContent && row.textContent.indexOf('云端同步') >= 0) syncRow = row;
    });
    if (!syncRow) return;
    var sub = syncRow.querySelector('#sync-sub') || syncRow.querySelector('.menu-sub');
    var sw = syncRow.querySelector('#sync-switch');
    if (sub) {
      if (!cfg.enabled) sub.textContent = '已关闭，仅保存在本机';
      else if (cfg.lastSyncAt) sub.textContent = '已同步 · ' + formatSyncTime(cfg.lastSyncAt);
      else sub.textContent = '已开启 · 点击进入设置配置同步方式';
    }
    if (sw) sw.setAttribute('aria-checked', String(cfg.enabled));
    syncRow.style.cursor = 'pointer';
    if (syncRow.getAttribute('data-sync-bound') !== '1') {
      syncRow.setAttribute('data-sync-bound', '1');
      syncRow.addEventListener('click', function (e) {
        var toggle = e.target && e.target.closest ? e.target.closest('#sync-switch') : null;
        if (toggle) {
          e.preventDefault();
          e.stopPropagation();
          var cur = readConfig();
          cur.enabled = !cur.enabled;
          saveConfig(cur);
          applyMeSummary();
          if (window.DaiganAndroid && window.DaiganAndroid.showToast) {
            window.DaiganAndroid.showToast(cur.enabled ? '已开启云端同步' : '已关闭云端同步', 1600);
          }
          return;
        }
        location.href = 'settings.html#sync-section';
      });
    }
  }

  function settingsInit() {
    if ((location.pathname.split('/').pop() || '') !== 'settings.html') return;
    var section = document.getElementById('sync-section');
    if (!section) return;
    var fields = {
      url: document.getElementById('sync-url'),
      username: document.getElementById('sync-username'),
      password: document.getElementById('sync-password'),
      path: document.getElementById('sync-path'),
      enabled: document.getElementById('sync-enabled'),
      status: document.getElementById('sync-status-text'),
      provider: document.getElementById('sync-provider')
    };
    var toast = function (text) {
      if (window.DaiganAndroid && window.DaiganAndroid.showToast) window.DaiganAndroid.showToast(text, 1800);
    };

    function fill() {
      var cfg = readConfig();
      if (fields.provider && cfg.provider) fields.provider.value = cfg.provider;
      if (fields.url) fields.url.value = cfg.url;
      if (fields.username) fields.username.value = cfg.username;
      if (fields.password) fields.password.value = cfg.password;
      if (fields.path) fields.path.value = cfg.remotePath;
      if (fields.enabled) fields.enabled.setAttribute('aria-checked', String(cfg.enabled));
      if (fields.status) {
        if (cfg.lastSyncAt && cfg.lastSyncMessage) fields.status.textContent = formatSyncTime(cfg.lastSyncAt) + ' · ' + cfg.lastSyncMessage;
        else fields.status.textContent = cfg.enabled ? '尚未同步' : '未启用云端同步';
      }
    }

    function collect() {
      var cfg = readConfig();
      cfg.provider = fields.provider ? fields.provider.value : cfg.provider;
      if (fields.url) cfg.url = fields.url.value.trim() || DEFAULT_URL;
      if (fields.username) cfg.username = fields.username.value.trim();
      if (fields.password) cfg.password = fields.password.value;
      if (fields.path) cfg.remotePath = normalizeRemotePath(fields.path.value);
      if (fields.enabled) cfg.enabled = fields.enabled.getAttribute('aria-checked') === 'true';
      return cfg;
    }

    if (fields.enabled) {
      fields.enabled.addEventListener('click', function () {
        var on = fields.enabled.getAttribute('aria-checked') !== 'true';
        fields.enabled.setAttribute('aria-checked', String(on));
      });
    }

    var saveBtn = document.getElementById('sync-save-config');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        var cfg = collect();
        cfg.remotePath = normalizeRemotePath(cfg.remotePath);
        if (cfg.enabled) {
          var err = validateConfig(cfg);
          if (err) { toast(err); if (fields.status) fields.status.textContent = err; return; }
        }
        saveConfig(cfg);
        fill();
        toast('同步配置已保存');
      });
    }

    var nowBtn = document.getElementById('sync-now-btn');
    if (nowBtn) {
      nowBtn.addEventListener('click', function () {
        var cfg = collect();
        cfg.remotePath = normalizeRemotePath(cfg.remotePath);
        var err = validateConfig(cfg);
        if (err) { toast(err); if (fields.status) fields.status.textContent = err; return; }
        if (!cfg.enabled) {
          cfg.enabled = true;
          if (fields.enabled) fields.enabled.setAttribute('aria-checked', 'true');
        }
        saveConfig(cfg);
        if (fields.status) fields.status.textContent = '正在同步…';
        nowBtn.disabled = true;
        syncNow().then(function (res) {
          nowBtn.disabled = false;
          if (!res.ok) {
            if (fields.status) fields.status.textContent = res.error;
            toast(res.error);
            return;
          }
          var latest = readConfig();
          if (fields.status) fields.status.textContent = formatSyncTime(latest.lastSyncAt) + ' · ' + res.message;
          toast(res.message);
          if (res.action === 'download') {
            setTimeout(function () { location.reload(); }, 700);
          }
        });
      });
    }
    fill();
  }

  window.DaiganSync = {
    SYNC_FORMAT: SYNC_FORMAT,
    readConfig: readConfig,
    saveConfig: saveConfig,
    validateConfig: validateConfig,
    normalizeRemotePath: normalizeRemotePath,
    ensureWebdavDirs: ensureWebdavDirs,
    syncNow: syncNow,
    httpRequest: httpRequest
  };

  try {
    applyMeSummary();
    settingsInit();
  } catch (e) {
    // 忽略界面初始化异常
  }
})();
