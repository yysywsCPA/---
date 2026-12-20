const DEFAULT_REMOTE_PATH = 'daigan-sync/game-boosting-sync.json';
const MAX_PUSH_BYTES = 30 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20000;

function cleanError(err) {
  return String((err && err.message) || err || '未知错误').split('\n')[0].slice(0, 300);
}

function normalizeRemotePath(raw) {
  let remotePath = String(raw || DEFAULT_REMOTE_PATH).trim().replace(/^\/+/, '');
  if (!remotePath) remotePath = DEFAULT_REMOTE_PATH;
  // 允许只填文件夹（以 / 结尾）→ 自动补默认同步文件名
  if (remotePath.endsWith('/')) remotePath += DEFAULT_REMOTE_PATH.split('/').pop();
  if (!remotePath.toLowerCase().endsWith('.json')) remotePath += '.json';
  return remotePath;
}

function normalizeConfig(body) {
  const baseUrl = String((body && body.baseUrl) || '').trim();
  const username = String((body && body.username) || '').trim();
  const password = String((body && body.password) || '');
  const remotePath = normalizeRemotePath(body && body.remotePath);
  if (!baseUrl) return { ok: false, error: '请填写 WebDAV 地址（坚果云默认：https://dav.jianguoyun.com/dav/）' };
  let parsed;
  try {
    parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    return { ok: false, error: 'WebDAV 地址无效，需以 http:// 或 https:// 开头' };
  }
  if (!username) return { ok: false, error: '请填写 WebDAV 账号（坚果云登录邮箱）' };
  if (!password) return { ok: false, error: '请填写应用密码（坚果云「安全 → 第三方应用管理」中生成的密码）' };
  if (remotePath.split('/').some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, error: '云端文件路径无效' };
  }
  return { ok: true, baseUrl, username, password, remotePath };
}

function authHeaders(username, password, extra = {}) {
  return {
    Authorization: `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`,
    ...extra,
  };
}

function baseUrlOf(config) {
  return config.baseUrl.endsWith('/') ? config.baseUrl : `${config.baseUrl}/`;
}

/** 云端同步文件（逐段 URL 编码） */
function fileUrl(config) {
  const segments = config.remotePath.split('/').filter(Boolean).map((seg) => encodeURIComponent(seg));
  return `${baseUrlOf(config)}${segments.join('/')}`;
}

/** 云端文件夹 URL：必须以 / 结尾（坚果云不带结尾斜杠的 MKCOL 会返回 409） */
function dirUrl(config, relDir) {
  const segments = relDir.split('/').filter(Boolean).map((seg) => encodeURIComponent(seg));
  return `${baseUrlOf(config)}${segments.join('/')}/`;
}

function friendlyHttpError(status, action) {
  if (status === 401 || status === 403) {
    return `坚果云账号或应用密码错误 / 无权限（HTTP ${status}）。请确认使用坚果云「第三方应用管理」生成的应用密码，而不是登录密码。`;
  }
  if (status === 404) return `云端文件不存在（HTTP 404）`;
  if (status === 405) return `WebDAV 服务不允许该操作（HTTP 405）`;
  if (status === 409) return `云端文件夹无法创建或不存在（HTTP 409）。请确认 WebDAV 地址为根地址（坚果云为 https://dav.jianguoyun.com/dav/），且路径位于已有文件夹内。`;
  if (status === 507 || status === 413) return `云端空间不足或文件过大（HTTP ${status}）`;
  return `${action}失败（HTTP ${status}）`;
}

/**
 * 逐级创建云端文件夹：对每一级父目录发送以 / 结尾的 MKCOL。
 * 201/200/204 创建成功；405/301/302 已存在；坚果云父目录缺失时的 409 也继续尝试下一级（真正失败时 PUT 会给出明确错误）。
 */
async function ensureParentDirs(config) {
  const segments = config.remotePath.split('/').filter(Boolean);
  if (segments.length <= 1) return { ok: true };
  let accum = '';
  for (let i = 0; i < segments.length - 1; i += 1) {
    accum = accum ? `${accum}/${segments[i]}` : segments[i];
    let res;
    try {
      res = await fetch(dirUrl(config, accum), {
        method: 'MKCOL',
        headers: authHeaders(config.username, config.password, { 'Content-Length': '0' }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      const msg = cleanError(e);
      return { ok: false, error: `创建云端同步文件夹失败：${msg}。请检查网络与 WebDAV 地址。` };
    }
    const status = res.status;
    if (status === 401 || status === 403) return { ok: false, error: friendlyHttpError(status, '创建云端同步文件夹') };
    // 201 已创建 / 405 已存在 / 2xx / 3xx 重定向均视为文件夹可用；409 可能是已存在或父级提示，继续后续步骤
    if (status === 409) continue;
    if (status >= 400 && status !== 405) {
      // 其它错误先继续：若目录确实不可用，后续 PUT 会返回更准确的错误
      continue;
    }
  }
  return { ok: true };
}

async function pullWebdavSync(body) {
  const config = normalizeConfig(body);
  if (!config.ok) return config;
  try {
    const res = await fetch(fileUrl(config), {
      method: 'GET',
      headers: authHeaders(config.username, config.password, { Accept: 'application/json, */*' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // 坚果云在父文件夹不存在时对 GET 返回 409（而不是 404）
    if (res.status === 404 || res.status === 409) return { ok: true, exists: false };
    if (!res.ok) return { ok: false, error: friendlyHttpError(res.status, '读取云端同步文件') };
    const text = await res.text();
    if (!text.trim()) return { ok: true, exists: false };
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      return { ok: false, error: '云端同步文件损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
    }
    return { ok: true, exists: true, file };
  } catch (e) {
    const msg = cleanError(e);
    return { ok: false, error: `连接云端同步服务失败：${msg}。请检查网络与 WebDAV 地址。` };
  }
}

async function pushWebdavSync(body) {
  const config = normalizeConfig(body);
  if (!config.ok) return config;
  if (!body || typeof body.file !== 'object' || body.file === null) {
    return { ok: false, error: '缺少要上传的同步数据' };
  }
  let text;
  try {
    text = JSON.stringify(body.file);
  } catch {
    return { ok: false, error: '同步数据无法序列化' };
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_PUSH_BYTES) {
    return { ok: false, error: '本地数据超过 30MB，无法通过 WebDAV 同步，请改用备份文件' };
  }
  const putOnce = async () => {
    return fetch(fileUrl(config), {
      method: 'PUT',
      headers: authHeaders(config.username, config.password, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: text,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  };
  try {
    const dirs = await ensureParentDirs(config);
    if (!dirs.ok) return { ok: false, error: dirs.error };
    let res = await putOnce();
    if (res.status === 404 || res.status === 409) {
      // 文件夹可能尚未生效：重新逐级创建后再试一次
      await ensureParentDirs(config);
      res = await putOnce();
    }
    if (!res.ok) return { ok: false, error: friendlyHttpError(res.status, '上传云端同步文件') };
    return { ok: true };
  } catch (e) {
    const msg = cleanError(e);
    return { ok: false, error: `连接云端同步服务失败：${msg}。请检查网络与 WebDAV 地址。` };
  }
}

/* ==================== 自定义 HTTP 同步接口 ==================== */
function normalizeHttpConfig(body) {
  const endpoint = String((body && (body.endpoint || body.url)) || '').trim();
  const token = String((body && body.token) || '').trim();
  let parsed;
  try {
    parsed = new URL(endpoint);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    return { ok: false, error: 'HTTP 同步接口地址无效，需以 http:// 或 https:// 开头' };
  }
  return { ok: true, provider: 'http', endpoint, token };
}

function httpHeaders(token, extra = {}) {
  const headers = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function friendlyHttpProviderError(status, action) {
  if (status === 401 || status === 403) return `HTTP 同步接口鉴权失败（HTTP ${status}），请检查接口 Token 是否正确`;
  if (status === 404) return `HTTP 同步接口不存在（HTTP 404），请检查接口地址`;
  if (status === 405) return 'HTTP 同步接口不允许该操作（HTTP 405），需要支持 GET（拉取）与 PUT（上传）';
  if (status === 413 || status === 507) return `云端空间不足或文件过大（HTTP ${status}）`;
  return `${action}失败（HTTP ${status}）`;
}

async function pullHttpSync(body) {
  const config = normalizeHttpConfig(body);
  if (!config.ok) return config;
  try {
    const res = await fetch(config.endpoint, {
      method: 'GET',
      headers: httpHeaders(config.token, { Accept: 'application/json, */*' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 404) return { ok: true, exists: false };
    if (!res.ok) return { ok: false, error: friendlyHttpProviderError(res.status, '读取云端同步数据') };
    const text = await res.text();
    if (!text.trim()) return { ok: true, exists: false };
    try {
      return { ok: true, exists: true, file: JSON.parse(text) };
    } catch {
      return { ok: false, error: '云端同步数据损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
    }
  } catch (e) {
    return { ok: false, error: `连接 HTTP 同步接口失败：${cleanError(e)}` };
  }
}

async function pushHttpSync(body) {
  const config = normalizeHttpConfig(body);
  if (!config.ok) return config;
  if (!body || typeof body.file !== 'object' || body.file === null) return { ok: false, error: '缺少要上传的同步数据' };
  let text;
  try {
    text = JSON.stringify(body.file);
  } catch {
    return { ok: false, error: '同步数据无法序列化' };
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_PUSH_BYTES) return { ok: false, error: '本地数据超过 30MB，无法通过 HTTP 接口同步' };
  try {
    const res = await fetch(config.endpoint, {
      method: 'PUT',
      headers: httpHeaders(config.token, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: text,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: friendlyHttpProviderError(res.status, '上传云端同步数据') };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `连接 HTTP 同步接口失败：${cleanError(e)}` };
  }
}

/* ==================== GitHub Gist 同步 ==================== */
const GITHUB_API = 'https://api.github.com';
const GIST_FILENAME = 'game-boosting-sync.json';

function normalizeGistConfig(body) {
  const token = String((body && body.token) || '').trim();
  const gistId = String((body && body.gistId) || '').trim();
  if (!token) return { ok: false, error: '请填写 GitHub Token（在 GitHub Settings → Developer settings 生成，需勾选 gist 权限）' };
  return { ok: true, provider: 'gist', token, gistId };
}

function githubHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'daigan-sync',
    ...extra,
  };
}

function friendlyGistError(status, action) {
  if (status === 401) return 'GitHub Token 无效或已过期（HTTP 401）';
  if (status === 403) return 'GitHub 拒绝访问（HTTP 403）：请确认 Token 具有 gist 权限，或稍后重试';
  if (status === 404) return 'GitHub Gist 不存在（HTTP 404），请清空 Gist ID 后重新同步以创建新的 Gist';
  if (status === 422) return 'GitHub Gist 数据无效（HTTP 422）';
  return `${action}失败（HTTP ${status}）`;
}

async function pullGistSync(body) {
  const config = normalizeGistConfig(body);
  if (!config.ok) return config;
  if (!config.gistId) return { ok: true, exists: false };
  try {
    const res = await fetch(`${GITHUB_API}/gists/${encodeURIComponent(config.gistId)}`, {
      method: 'GET',
      headers: githubHeaders(config.token),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 404) return { ok: true, exists: false };
    if (!res.ok) return { ok: false, error: friendlyGistError(res.status, '读取 GitHub Gist') };
    const json = await res.json();
    const file = json && json.files ? json.files[GIST_FILENAME] : null;
    if (!file) return { ok: true, exists: false };
    let content = String(file.content || '');
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(String(file.raw_url), {
        method: 'GET',
        headers: githubHeaders(config.token, { Accept: '*/*' }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!rawRes.ok) return { ok: false, error: friendlyGistError(rawRes.status, '读取 GitHub Gist 原始文件') };
      content = await rawRes.text();
    }
    if (!content.trim()) return { ok: true, exists: false };
    try {
      return { ok: true, exists: true, file: JSON.parse(content) };
    } catch {
      return { ok: false, error: '云端同步文件损坏（不是有效的 JSON），已停止同步，当前数据未改变' };
    }
  } catch (e) {
    return { ok: false, error: `连接 GitHub Gist 失败：${cleanError(e)}` };
  }
}

async function pushGistSync(body) {
  const config = normalizeGistConfig(body);
  if (!config.ok) return config;
  if (!body || typeof body.file !== 'object' || body.file === null) return { ok: false, error: '缺少要上传的同步数据' };
  let text;
  try {
    text = JSON.stringify(body.file);
  } catch {
    return { ok: false, error: '同步数据无法序列化' };
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_PUSH_BYTES) return { ok: false, error: '本地数据超过 30MB，无法通过 GitHub Gist 同步' };
  try {
    if (config.gistId) {
      const res = await fetch(`${GITHUB_API}/gists/${encodeURIComponent(config.gistId)}`, {
        method: 'PATCH',
        headers: githubHeaders(config.token, { 'Content-Type': 'application/json; charset=utf-8' }),
        body: JSON.stringify({ files: { [GIST_FILENAME]: { content: text } } }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) return { ok: false, error: friendlyGistError(res.status, '更新 GitHub Gist') };
      return { ok: true, gistId: config.gistId };
    }
    const res = await fetch(`${GITHUB_API}/gists`, {
      method: 'POST',
      headers: githubHeaders(config.token, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: JSON.stringify({ description: '代肝台云端同步数据（私有）', public: false, files: { [GIST_FILENAME]: { content: text } } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: friendlyGistError(res.status, '创建 GitHub Gist') };
    const json = await res.json();
    return { ok: true, gistId: json && typeof json.id === 'string' ? json.id : '' };
  } catch (e) {
    return { ok: false, error: `连接 GitHub Gist 失败：${cleanError(e)}` };
  }
}

/* ==================== 统一入口：按 provider 分发 ==================== */
export async function pullRemoteSync(body) {
  const provider = String((body && body.provider) || 'webdav');
  if (provider === 'http') return pullHttpSync(body);
  if (provider === 'gist') return pullGistSync(body);
  return pullWebdavSync(body);
}

export async function pushRemoteSync(body) {
  const provider = String((body && body.provider) || 'webdav');
  if (provider === 'http') return pushHttpSync(body);
  if (provider === 'gist') return pushGistSync(body);
  return pushWebdavSync(body);
}
