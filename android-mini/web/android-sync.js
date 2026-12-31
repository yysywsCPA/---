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
    var provider = cfg.provider || 'webdav';
    if (provider === 'manual') return null;
    if (provider === 'gist') {
      if (!String(cfg.token || '').trim()) return '请填写 GitHub Token（在 GitHub Settings → Developer settings 生成，需勾选 gist 权限）';
      return null;
    }
    var url = String(cfg.url || '').trim();
    try {
      var u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
    } catch (e) {
      return provider === 'http' ? 'HTTP 同步接口地址无效，需以 http:// 或 https:// 开头' : 'WebDAV 地址无效，需以 http:// 或 https:// 开头';
    }
    if (provider === 'http') return null;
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

  /* ==================== 自定义 HTTP 同步接口 ==================== */
  function httpPull(cfg) {
    var headers = { Accept: 'application/json, */*' };
    var token = String(cfg.token || '').trim();
    if (token) headers.Authorization = 'Bearer ' + token;
    return httpRequest('GET', String(cfg.url || '').trim(), headers, '').then(function (res) {
      if (!res.ok) return res;
      if (res.status === 404) return { ok: true, exists: false };
      if (res.status < 200 || res.status >= 300) {
        if (res.status === 401 || res.status === 403) return { ok: false, error: 'HTTP 同步接口鉴权失败（HTTP ' + res.status + '），请检查接口 Token 是否正确' };
        if (res.status === 405) return { ok: false, error: 'HTTP 同步接口不允许该操作（HTTP 405），需要支持 GET（拉取）与 PUT（上传）' };
        return { ok: false, error: '读取云端同步数据失败（HTTP ' + res.status + '）' };
      }
      if (!String(res.text || '').trim()) return { ok: true, exists: false };
      try {
        return { ok: true, exists: true, file: JSON.parse(res.text) };
      } catch (e) {
        return { ok: false, error: '云端同步数据损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
      }
    });
  }

  function httpPush(cfg, file) {
    var text = JSON.stringify(file);
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var token = String(cfg.token || '').trim();
    if (token) headers.Authorization = 'Bearer ' + token;
    return httpRequest('PUT', String(cfg.url || '').trim(), headers, text).then(function (res) {
      if (!res.ok) return res;
      if (res.status < 200 || res.status >= 300) {
        if (res.status === 401 || res.status === 403) return { ok: false, error: 'HTTP 同步接口鉴权失败（HTTP ' + res.status + '），请检查接口 Token 是否正确' };
        if (res.status === 405) return { ok: false, error: 'HTTP 同步接口不允许该操作（HTTP 405），需要支持 GET 与 PUT' };
        return { ok: false, error: '上传云端同步数据失败（HTTP ' + res.status + '）' };
      }
      return { ok: true };
    });
  }

  /* ==================== GitHub Gist ==================== */
  var GITHUB_API = 'https://api.github.com';
  var GIST_FILENAME = 'game-boosting-sync.json';

  function githubHeaders(token, extra) {
    var headers = {
      Authorization: 'Bearer ' + String(token || '').trim(),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'daigan-sync'
    };
    if (extra) Object.keys(extra).forEach(function (k) { headers[k] = extra[k]; });
    return headers;
  }

  function friendlyGistError(status, action) {
    if (status === 401) return 'GitHub Token 无效或已过期（HTTP 401）';
    if (status === 403) return 'GitHub 拒绝访问（HTTP 403）：请确认 Token 具有 gist 权限，或稍后重试';
    if (status === 404) return 'GitHub Gist 不存在（HTTP 404），请清空 Gist ID 后重新同步以创建新的 Gist';
    if (status === 422) return 'GitHub Gist 数据无效（HTTP 422）';
    return action + '失败（HTTP ' + status + '）';
  }

  function gistPull(cfg) {
    var gistId = String(cfg.gistId || '').trim();
    if (!gistId) return Promise.resolve({ ok: true, exists: false });
    return httpRequest('GET', GITHUB_API + '/gists/' + encodeURIComponent(gistId), githubHeaders(cfg.token), '').then(function (res) {
      if (!res.ok) return res;
      if (res.status === 404) return { ok: true, exists: false };
      if (res.status < 200 || res.status >= 300) return { ok: false, error: friendlyGistError(res.status, '读取 GitHub Gist') };
      var json;
      try {
        json = JSON.parse(res.text);
      } catch (e) {
        return { ok: false, error: 'GitHub Gist 返回内容损坏，已停止同步' };
      }
      var file = json && json.files ? json.files[GIST_FILENAME] : null;
      if (!file) return { ok: true, exists: false };
      var readContent = function (content) {
        if (!String(content || '').trim()) return { ok: true, exists: false };
        try {
          return { ok: true, exists: true, file: JSON.parse(content) };
        } catch (e) {
          return { ok: false, error: '云端同步文件损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
        }
      };
      if (file.truncated && file.raw_url) {
        return httpRequest('GET', String(file.raw_url), githubHeaders(cfg.token, { Accept: '*/*' }), '').then(function (raw) {
          if (!raw.ok) return raw;
          if (raw.status < 200 || raw.status >= 300) return { ok: false, error: friendlyGistError(raw.status, '读取 GitHub Gist 原始文件') };
          return readContent(raw.text);
        });
      }
      return readContent(String(file.content || ''));
    });
  }

  function gistPush(cfg, file) {
    var gistId = String(cfg.gistId || '').trim();
    var text = JSON.stringify(file);
    var payload = { files: {} };
    payload.files[GIST_FILENAME] = { content: text };
    if (gistId) {
      return httpRequest('PATCH', GITHUB_API + '/gists/' + encodeURIComponent(gistId), githubHeaders(cfg.token, { 'Content-Type': 'application/json; charset=utf-8' }), JSON.stringify(payload)).then(function (res) {
        if (!res.ok) return res;
        if (res.status < 200 || res.status >= 300) return { ok: false, error: friendlyGistError(res.status, '更新 GitHub Gist') };
        return { ok: true, gistId: gistId };
      });
    }
    var createBody = { description: '代肝台云端同步数据（私有）', public: false, files: payload.files };
    return httpRequest('POST', GITHUB_API + '/gists', githubHeaders(cfg.token, { 'Content-Type': 'application/json; charset=utf-8' }), JSON.stringify(createBody)).then(function (res) {
      if (!res.ok) return res;
      if (res.status < 200 || res.status >= 300) return { ok: false, error: friendlyGistError(res.status, '创建 GitHub Gist') };
      try {
        var json = JSON.parse(res.text);
        return { ok: true, gistId: json && typeof json.id === 'string' ? json.id : '' };
      } catch (e) {
        return { ok: true };
      }
    });
  }

  /* ==================== 同步核心 ==================== */
  function providerPull(cfg) {
    var provider = cfg.provider || 'webdav';
    if (provider === 'http') return httpPull(cfg);
    if (provider === 'gist') return gistPull(cfg);
    return webdavPull(cfg);
  }

  function providerPush(cfg, file) {
    var provider = cfg.provider || 'webdav';
    if (provider === 'http') return httpPush(cfg, file);
    if (provider === 'gist') return gistPush(cfg, file);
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
    if ((cfg.provider || 'webdav') === 'manual') {
      return Promise.resolve({ ok: false, error: '当前为手动同步码方式：请使用同步码区域的「生成本机同步码」与「导入同步码」' });
    }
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
          if (pushed.gistId && pushed.gistId !== cfg.gistId) {
            var latestGist = readConfig();
            latestGist.gistId = pushed.gistId;
            saveConfig(latestGist);
          }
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

  /* ==================== 浏览器端同步码格式转换（AppData ⇄ 安卓存储） ==================== */
  var PC_SYNC_FORMAT = 'game-boosting-personal-backend-sync';
  var ANDROID_GAME_DEFS = [
    { key: 'endfield', name: '终末地' },
    { key: 'wuthering', name: '鸣潮' },
    { key: 'starrail', name: '崩铁' }
  ];

  function androidKeyFromPcName(name) {
    var n = String(name || '');
    if (n.indexOf('终末地') >= 0) return 'endfield';
    if (n.indexOf('鸣潮') >= 0) return 'wuthering';
    if (n.indexOf('崩铁') >= 0 || n.indexOf('星穹') >= 0) return 'starrail';
    return null;
  }

  function yuanFromCents(cents) {
    if (typeof cents !== 'number' || !isFinite(cents)) return '';
    var v = Math.round(cents);
    if (v <= 0) return '0';
    return v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2);
  }

  function isValidIsoDate(value) {
    return typeof value === 'string' && !!value && !isNaN(Date.parse(value));
  }

  /** 浏览器端 AppData → 安卓端存储数据（价目表 + 订单），保留本机用户名 / 主题 / 同步配置。 */
  function convertPcSyncToStoreData(pcData, localStore) {
    if (!pcData || typeof pcData !== 'object' || !Array.isArray(pcData.groups) || !Array.isArray(pcData.items)) {
      return { ok: false, error: '浏览器端同步码数据格式不完整' };
    }
    var pcGames = Array.isArray(pcData.games) ? pcData.games.slice() : [];
    var pcGroups = pcData.groups.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
    var pcItems = pcData.items.slice();
    var priceData = { endfield: [], wuthering: [], starrail: [] };
    var matchedGame = false;

    function mapPcTags(tags) {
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

    function mapPcLinked(key, src) {
      var out = {};
      var ids = Array.isArray(src.linkedItemIds) && src.linkedItemIds.length
        ? src.linkedItemIds
        : (src.linkedItemId ? [src.linkedItemId] : []);
      ids = ids.filter(function (id) { return typeof id === 'string' && !!id; });
      if (ids.length) {
        out.linkedItemIds = ids.map(function (id) { return 'pc-' + key + '-' + id; });
        if (src.linkedItemQuantities && typeof src.linkedItemQuantities === 'object') {
          var q = {};
          Object.keys(src.linkedItemQuantities).forEach(function (id) {
            var v = Number(src.linkedItemQuantities[id]);
            if (isFinite(v) && v > 1) q['pc-' + key + '-' + id] = Math.min(999, Math.round(v));
          });
          out.linkedItemQuantities = q;
        }
        if (src.linkedItemChildIds && typeof src.linkedItemChildIds === 'object') {
          var ch = {};
          Object.keys(src.linkedItemChildIds).forEach(function (id) {
            if (Array.isArray(src.linkedItemChildIds[id])) {
              ch['pc-' + key + '-' + id] = src.linkedItemChildIds[id].map(function (cid) { return 'pc-' + key + '-' + cid; });
            }
          });
          out.linkedItemChildIds = ch;
        }
        if (src.linkedItemOverrides && typeof src.linkedItemOverrides === 'object') {
          var ov = {};
          Object.keys(src.linkedItemOverrides).forEach(function (id) {
            if (ids.indexOf(id) < 0) return;
            var o = src.linkedItemOverrides[id];
            if (!o || typeof o !== 'object') return;
            var outO = {};
            if (o.priceType === 'fixed' || o.priceType === 'range' || o.priceType === 'free') {
              outO.priceType = o.priceType;
              if (o.priceType === 'fixed') outO.price = yuanFromCents(Number(o.price) || 0);
              else if (o.priceType === 'range') {
                outO.minPrice = yuanFromCents(Number(o.minPrice) || 0);
                outO.maxPrice = yuanFromCents(Number(o.maxPrice) || 0);
              } else {
                outO.price = '0';
              }
            }
            if (typeof o.unit === 'string' && o.unit.trim()) outO.unit = o.unit.trim().slice(0, 10);
            if (outO.priceType || outO.unit) ov['pc-' + key + '-' + id] = outO;
          });
          if (Object.keys(ov).length) out.linkedItemOverrides = ov;
        }
      }
      if (src.allowLinkedQuantity) out.allowLinkedQuantity = true;
      if (src.allowLinkedChildSelection) out.allowLinkedChildSelection = true;
      return out;
    }

    pcGames.forEach(function (game) {
      var key = androidKeyFromPcName(game.name);
      if (!key) return;
      matchedGame = true;
      var groupsOfGame = pcGroups.filter(function (g) { return g.gameId === game.id && g.enabled !== false; });
      groupsOfGame.forEach(function (g, gi) {
        var groupItems = pcItems.filter(function (it) { return it.groupId === g.id; });
        var hasChildren = groupItems.some(function (it) { return !!it.parentId; });
        var kind = /地图/.test(String(g.name || '')) ? 'map' : /任务/.test(String(g.name || '')) ? 'task' : (hasChildren ? 'bundle' : '');
        var topItems = groupItems
          .filter(function (it) { return !it.parentId; })
          .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
        var out = {
          id: 'pc-' + key + '-' + (g.id || gi),
          title: String(g.name || '分组 ' + (gi + 1)),
          collapsed: false,
          kind: kind,
          items: [],
          parents: []
        };
        if (kind) {
          topItems.forEach(function (p) {
            var children = groupItems
              .filter(function (it) { return it.parentId === p.id; })
              .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); })
              .map(function (c) {
                var freeChild = c.priceType === 'free' || c.price === null || c.price === undefined;
                var childOut = {
                  id: 'pc-' + key + '-' + (c.id || c.name),
                  name: String(c.name || '子项'),
                  price: freeChild ? '' : yuanFromCents(Number(c.price) || 0),
                  unit: String(c.unit || (kind === 'map' ? '张' : '个')),
                  enabled: c.enabled !== false
                };
                var childTags = mapPcTags(c.tags);
                if (childTags.length) childOut.tags = childTags;
                return childOut;
              });
            var parentOut = {
              id: 'pc-' + key + '-' + (p.id || p.name),
              name: String(p.name || '组合项'),
              kindLabel: kind === 'map' ? '大地图' : kind === 'task' ? '任务类型' : '组合项',
              childLabel: kind === 'map' ? '小地图' : kind === 'task' ? '具体任务' : '子项',
              childUnit: kind === 'map' ? '张' : '个',
              collapsed: false,
              enabled: p.enabled !== false,
              children: children
            };
            var parentTags = mapPcTags(p.tags);
            if (parentTags.length) parentOut.tags = parentTags;
            var parentLinked = mapPcLinked(key, p);
            Object.keys(parentLinked).forEach(function (k) { parentOut[k] = parentLinked[k]; });
            out.parents.push(parentOut);
          });
        } else {
          topItems.forEach(function (it) {
            var free = it.priceType === 'free';
            var cents = it.price !== null && it.price !== undefined ? it.price : it.minPrice;
            var metaParts = [it.description, it.note].filter(function (s) { return !!s && String(s).trim(); });
            var itemOut = {
              id: 'pc-' + key + '-' + (it.id || it.name),
              name: String(it.name || '项目'),
              meta: metaParts.join(' · '),
              price: free ? '' : yuanFromCents(Number(cents) || 0),
              unit: String(it.unit || ''),
              unitDefault: String(it.unit || ''),
              free: free,
              enabled: it.enabled !== false
            };
            var itemTags = mapPcTags(it.tags);
            if (itemTags.length) itemOut.tags = itemTags;
            var itemLinked = mapPcLinked(key, it);
            Object.keys(itemLinked).forEach(function (k) { itemOut[k] = itemLinked[k]; });
            out.items.push(itemOut);
          });
        }
        priceData[key].push(out);
      });
    });

    if (pcGames.length > 0 && !matchedGame) {
      return { ok: false, error: '浏览器端同步码中没有可识别的游戏分类（终末地 / 鸣潮 / 崩铁）' };
    }

    var tones = ['lime', 'amber', 'blue', 'pink'];
    var pcOrders = Array.isArray(pcData.orders) ? pcData.orders : [];
    var orders = pcOrders.map(function (o, oi) {
      var customer = String(o.customerName || o.customer || '客户');
      var key = androidKeyFromPcName(o.gameName) || (function () {
        for (var i = 0; i < ANDROID_GAME_DEFS.length; i++) {
          if (ANDROID_GAME_DEFS[i].key === o.gameId) return ANDROID_GAME_DEFS[i].key;
        }
        return 'endfield';
      })();
      var gameDef = null;
      ANDROID_GAME_DEFS.forEach(function (d) { if (d.key === key) gameDef = d; });
      var done = o.status === 'done';
      var orderedAt = isValidIsoDate(o.orderedAt) ? o.orderedAt : new Date().toISOString();
      var completedAt = done ? (isValidIsoDate(o.completedAt) ? o.completedAt : orderedAt) : null;
      var its = (Array.isArray(o.items) ? o.items : []).map(function (it) {
        var qty = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
        var unitPrice = Math.max(0, Math.round(Number(it.actualUnitPrice) || 0));
        var amount = isFinite(Number(it.subtotal)) ? Math.max(0, Math.round(Number(it.subtotal))) : unitPrice * qty;
        return {
          name: String(it.name || '项目'),
          groupName: String(it.groupName || ''),
          qty: qty,
          unit: String(it.unit || ''),
          unitPrice: unitPrice,
          amount: amount,
          completed: it.completed === true,
          completedAt: isValidIsoDate(it.completedAt) ? it.completedAt : null,
          proofImages: Array.isArray(it.proofImages)
            ? it.proofImages.filter(function (u) { return typeof u === 'string'; })
            : []
        };
      });
      var hostingDays = typeof o.hostingDays === 'number' && isFinite(o.hostingDays) && o.hostingDays >= 1 ? Math.round(o.hostingDays) : null;
      var startAt = isValidIsoDate(o.hostingStartAt) ? o.hostingStartAt : null;
      var endAt = isValidIsoDate(o.hostingEndAt) ? o.hostingEndAt : null;
      var hasHosting = !!hostingDays && !!startAt && !!endAt;
      var hostingLogs = (Array.isArray(o.hostingLogs) ? o.hostingLogs : [])
        .filter(function (log) { return log && typeof log.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.date); })
        .map(function (log) {
          var entry = {
            date: String(log.date),
            confirmedAt: isValidIsoDate(log.confirmedAt) ? log.confirmedAt : orderedAt,
            images: Array.isArray(log.images) ? log.images.filter(function (u) { return typeof u === 'string'; }) : []
          };
          if (typeof log.note === 'string' && log.note) entry.note = log.note;
          return entry;
        })
        .sort(function (a, b) { return a.date.localeCompare(b.date); });
      return {
        id: 'pc-' + (o.id || oi),
        customer: customer,
        avatar: customer.charAt(0) || '客',
        avatarTone: tones[oi % tones.length],
        gameKey: key,
        gameName: String(o.gameName || (gameDef ? gameDef.name : '')),
        status: done ? 'done' : 'pending',
        orderedAt: orderedAt,
        completedAt: completedAt,
        items: its,
        itemsTotal: Math.max(0, Math.round(Number(o.itemsTotal) || 0)) || its.reduce(function (s, it) { return s + it.amount; }, 0),
        rushFee: Math.max(0, Math.round(Number(o.rushFee) || 0)),
        discount: Math.max(0, Math.round(Number(o.discount) || 0)),
        total: Math.max(0, Math.round(Number(o.total) || 0)) || its.reduce(function (s, it) { return s + it.amount; }, 0),
        note: String(o.note || ''),
        hostingDays: hasHosting ? hostingDays : null,
        hostingStartAt: hasHosting ? startAt : null,
        hostingEndAt: hasHosting ? endAt : null,
        account: String(o.account || ''),
        password: String(o.password || ''),
        hostingLogs: hostingLogs
      };
    });

    var totalGroups = 0;
    ANDROID_GAME_DEFS.forEach(function (d) { totalGroups += priceData[d.key].length; });
    var next = {};
    Object.keys(localStore || {}).forEach(function (k) { next[k] = localStore[k]; });
    next.orders = orders;
    next.priceData = priceData;
    next.dataCleared = { orders: orders.length === 0, price: totalGroups === 0 };
    return { ok: true, store: next, summary: { orders: orders.length, groups: totalGroups } };
  }

  function buildManualCode() {
    var local = localSnapshot();
    var savedAt = local.savedAt || new Date().toISOString();
    var store = D.loadStore();
    var data = {};
    Object.keys(local.data).forEach(function (k) { data[k] = local.data[k]; });
    // 导出时补齐“生效中的”订单与价目表（即使本机从未修改过种子数据），便于浏览器端导入
    if (!Array.isArray(data.orders)) data.orders = D.getOrders(store);
    if (!data.priceData || typeof data.priceData !== 'object') {
      var pd = D.getPriceData(store);
      data.priceData = { endfield: pd.endfield || [], wuthering: pd.wuthering || [], starrail: pd.starrail || [] };
    }
    var file = { format: SYNC_FORMAT, schemaVersion: SYNC_SCHEMA_VERSION, savedAt: savedAt, deviceName: '安卓端', data: data };
    return { ok: true, code: JSON.stringify(file) };
  }

  function importManualCode(text) {
    var raw;
    try {
      raw = JSON.parse(String(text || '').trim());
    } catch (e) {
      return { ok: false, error: '同步码格式不正确（需要完整的同步码文本）' };
    }
    if (raw && raw.format === PC_SYNC_FORMAT) {
      // 安卓端导入浏览器端生成的同步码：把 AppData 转换为安卓端业务数据
      if (raw.schemaVersion !== 1) return { ok: false, error: '浏览器端同步码版本不兼容，已停止导入' };
      if (!isValidIsoDate(raw.savedAt)) return { ok: false, error: '浏览器端同步码缺少有效的保存时间' };
      var cfg = readConfig();
      var converted = convertPcSyncToStoreData(raw.data, D.loadStore());
      if (!converted.ok) return converted;
      var next = converted.store;
      next.sync = cfg;
      next.dataUpdatedAt = raw.savedAt;
      D.saveStore(next);
      var latest = readConfig();
      latest.lastSyncAt = new Date().toISOString();
      latest.lastSyncAction = 'download';
      latest.lastSyncMessage = '已导入浏览器同步码数据（来自' + (raw.deviceName || '浏览器端') + '）';
      saveConfig(latest);
      return { ok: true, message: latest.lastSyncMessage };
    }
    var parsed = parseRemoteFile(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    var localCfg = readConfig();
    applyDownload(parsed.file, localCfg);
    var latestAndroid = readConfig();
    latestAndroid.lastSyncAt = new Date().toISOString();
    latestAndroid.lastSyncAction = 'download';
    latestAndroid.lastSyncMessage = '已导入同步码数据（来自' + (raw.deviceName || '另一台设备') + '）';
    saveConfig(latestAndroid);
    return { ok: true, message: latestAndroid.lastSyncMessage };
  }

  /* ==================== 同步码文件：导出下载 / 文件导入 ==================== */
  function syncCodeFilename() {
    var d = new Date();
    return 'daigan-sync-code-' + d.getFullYear() + D.pad2(d.getMonth() + 1) + D.pad2(d.getDate()) + '-' +
      D.pad2(d.getHours()) + D.pad2(d.getMinutes()) + D.pad2(d.getSeconds()) + '.json';
  }

  function exportManualCodeFile() {
    var built = buildManualCode();
    if (!built || !built.ok) {
      return { ok: false, error: (built && built.error) || '生成同步码失败' };
    }
    var codeEl = document.getElementById('sync-code-input');
    if (codeEl) codeEl.value = built.code;
    var filename = syncCodeFilename();
    if (window.AndroidFiles && typeof window.AndroidFiles.saveTextFile === 'function') {
      try {
        var res = String(window.AndroidFiles.saveTextFile(filename, built.code, 'application/json') || '');
        if (res.indexOf('error') === 0) {
          return { ok: false, error: '保存同步码文件失败：' + res.replace(/^error:?/, '') };
        }
        return { ok: true, filename: filename, savedToDownloads: true };
      } catch (e) {
        // 原生桥异常时继续尝试浏览器下载
      }
    }
    try {
      var blob = new Blob([built.code], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return { ok: true, filename: filename };
    } catch (e) {
      return { ok: false, error: '导出同步码文件失败，请改用「复制同步码」' };
    }
  }

  function readTextFile(file) {
    if (!file) return Promise.resolve('');
    if (typeof file.text === 'function') {
      return file.text().catch(function () { return ''; });
    }
    return new Promise(function (resolve) {
      try {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result || '')); };
        reader.onerror = function () { resolve(''); };
        reader.readAsText(file);
      } catch (e) {
        resolve('');
      }
    });
  }

  function importManualCodeFile(file) {
    return readTextFile(file).then(function (text) {
      var trimmed = String(text || '').trim();
      if (!trimmed) {
        return { ok: false, error: '同步码文件为空或无法读取' };
      }
      var res = importManualCode(trimmed);
      if (res.ok) {
        var codeEl = document.getElementById('sync-code-input');
        if (codeEl) codeEl.value = trimmed;
        res.fromFile = true;
      }
      return res;
    });
  }

  function settingsInit() {
    if ((location.pathname.split('/').pop() || '') !== 'settings.html') return;
    var section = document.getElementById('sync-section');
    if (!section) return;
    var fields = {
      provider: document.getElementById('sync-provider'),
      url: document.getElementById('sync-url'),
      username: document.getElementById('sync-username'),
      password: document.getElementById('sync-password'),
      path: document.getElementById('sync-path'),
      httpUrl: document.getElementById('sync-http-url'),
      httpToken: document.getElementById('sync-http-token'),
      gistToken: document.getElementById('sync-gist-token'),
      gistId: document.getElementById('sync-gist-id'),
      enabled: document.getElementById('sync-enabled'),
      status: document.getElementById('sync-status-text'),
      webdavFields: document.getElementById('sync-webdav-fields'),
      httpFields: document.getElementById('sync-http-fields'),
      gistFields: document.getElementById('sync-gist-fields'),
      manualBox: document.getElementById('sync-manual-box'),
      remoteActions: document.getElementById('sync-remote-actions'),
      toggleWrap: document.getElementById('sync-toggle-wrap'),
      code: document.getElementById('sync-code-input'),
      fileInput: document.getElementById('sync-code-file-input')
    };
    var toast = function (text) {
      if (window.DaiganAndroid && window.DaiganAndroid.showToast) window.DaiganAndroid.showToast(text, 1800);
    };

    function currentProvider() {
      return fields.provider ? fields.provider.value || 'webdav' : 'webdav';
    }

    function updateProviderFields() {
      var provider = currentProvider();
      if (fields.webdavFields) fields.webdavFields.hidden = provider !== 'webdav';
      if (fields.httpFields) fields.httpFields.hidden = provider !== 'http';
      if (fields.gistFields) fields.gistFields.hidden = provider !== 'gist';
      if (fields.manualBox) fields.manualBox.hidden = provider !== 'manual';
      if (fields.remoteActions) fields.remoteActions.hidden = provider === 'manual';
      if (fields.toggleWrap) fields.toggleWrap.hidden = provider === 'manual';
    }

    function fill() {
      var cfg = readConfig();
      var provider = cfg.provider || 'webdav';
      if (fields.provider) fields.provider.value = provider;
      if (fields.url) fields.url.value = cfg.url;
      if (fields.username) fields.username.value = cfg.username;
      if (fields.password) fields.password.value = cfg.password;
      if (fields.path) fields.path.value = cfg.remotePath;
      if (fields.httpUrl) fields.httpUrl.value = cfg.url.indexOf('https://dav.jianguoyun.com') === 0 ? '' : cfg.url;
      if (fields.gistId) fields.gistId.value = cfg.gistId || '';
      if (fields.httpToken) fields.httpToken.value = cfg.token || '';
      if (fields.gistToken) fields.gistToken.value = cfg.token || '';
      if (fields.enabled) fields.enabled.setAttribute('aria-checked', String(!!cfg.enabled));
      if (fields.status) {
        if (cfg.lastSyncAt && cfg.lastSyncMessage) fields.status.textContent = formatSyncTime(cfg.lastSyncAt) + ' · ' + cfg.lastSyncMessage;
        else fields.status.textContent = cfg.enabled ? '尚未同步' : '未启用云端同步';
      }
      updateProviderFields();
    }

    function collect() {
      var cfg = readConfig();
      var provider = currentProvider();
      cfg.provider = provider;
      if (provider === 'webdav') {
        if (fields.url) cfg.url = fields.url.value.trim() || DEFAULT_URL;
        if (fields.username) cfg.username = fields.username.value.trim();
        if (fields.password) cfg.password = fields.password.value;
        if (fields.path) cfg.remotePath = normalizeRemotePath(fields.path.value);
      } else if (provider === 'http') {
        if (fields.httpUrl) cfg.url = fields.httpUrl.value.trim();
        if (fields.httpToken) cfg.token = fields.httpToken.value.trim();
      } else if (provider === 'gist') {
        if (fields.gistToken) cfg.token = fields.gistToken.value.trim();
        if (fields.gistId) cfg.gistId = fields.gistId.value.trim();
      }
      if (fields.enabled) cfg.enabled = fields.enabled.getAttribute('aria-checked') === 'true';
      return cfg;
    }

    if (fields.provider) fields.provider.addEventListener('change', updateProviderFields);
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
        if (currentProvider() !== 'manual' && cfg.enabled) {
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

    var genBtn = document.getElementById('sync-code-generate');
    if (genBtn) {
      genBtn.addEventListener('click', function () {
        var built = buildManualCode();
        if (fields.code) fields.code.value = built.code;
        toast('已生成当前设备的同步码');
      });
    }
    var copyBtn = document.getElementById('sync-code-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (fields.code && !fields.code.value && currentProvider() === 'manual') fields.code.value = buildManualCode().code;
        var text = fields.code ? fields.code.value.trim() : '';
        if (!text) { toast('请先生成或粘贴同步码'); return; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try { navigator.clipboard.writeText(text); } catch (e) {}
        }
        toast('同步码已复制，可发送给另一台设备导入');
      });
    }
    var importBtn = document.getElementById('sync-code-import');
    if (importBtn) {
      importBtn.addEventListener('click', function () {
        var text = fields.code ? fields.code.value.trim() : '';
        if (!text) { toast('请先粘贴另一台设备的同步码'); return; }
        var res = importManualCode(text);
        if (!res.ok) { toast(res.error); if (fields.status) fields.status.textContent = res.error; return; }
        toast(res.message);
        if (fields.status) fields.status.textContent = res.message;
        setTimeout(function () { location.reload(); }, 700);
      });
    }
    var exportBtn = document.getElementById('sync-code-export');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var res = exportManualCodeFile();
        if (!res.ok) {
          if (fields.status) fields.status.textContent = res.error;
          toast(res.error);
          return;
        }
        var msg = res.savedToDownloads
          ? '已导出同步码文件到「下载/代肝台」：' + res.filename
          : '已导出同步码文件：' + res.filename + '，可直接分享给另一台设备导入';
        if (fields.status) fields.status.textContent = msg;
        toast(msg);
      });
    }
    var importFileBtn = document.getElementById('sync-code-import-file');
    if (importFileBtn) {
      importFileBtn.addEventListener('click', function () {
        if (fields.fileInput) fields.fileInput.click();
      });
    }
    if (fields.fileInput) {
      fields.fileInput.addEventListener('change', function () {
        var file = fields.fileInput.files && fields.fileInput.files[0] ? fields.fileInput.files[0] : null;
        fields.fileInput.value = '';
        if (!file) return;
        importManualCodeFile(file).then(function (res) {
          if (!res.ok) {
            if (fields.status) fields.status.textContent = res.error;
            toast(res.error);
            return;
          }
          if (fields.status) fields.status.textContent = res.message;
          toast(res.message);
          setTimeout(function () { location.reload(); }, 700);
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
    buildManualCode: buildManualCode,
    importManualCode: importManualCode,
    convertPcSyncToStoreData: convertPcSyncToStoreData,
    exportManualCodeFile: exportManualCodeFile,
    importManualCodeFile: importManualCodeFile,
    httpRequest: httpRequest
  };

  try {
    applyMeSummary();
    settingsInit();
  } catch (e) {
    // 忽略界面初始化异常
  }
})();
