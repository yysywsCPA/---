const DEFAULT_REMOTE_PATH = 'game-boosting-sync.json';
const MAX_PUSH_BYTES = 30 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20000;

function cleanError(err) {
  return String((err && err.message) || err || '未知错误').split('\n')[0].slice(0, 300);
}

function normalizeConfig(body) {
  const baseUrl = String((body && body.baseUrl) || '').trim();
  const username = String((body && body.username) || '').trim();
  const password = String((body && body.password) || '');
  let remotePath = String((body && body.remotePath) || DEFAULT_REMOTE_PATH).trim().replace(/^\/+/, '');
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
  if (!remotePath || remotePath.split('/').some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, error: '云端文件路径无效' };
  }
  if (!remotePath.endsWith('.json')) remotePath += '.json';
  return { ok: true, baseUrl, username, password, remotePath };
}

function authHeaders(username, password, extra = {}) {
  return {
    Authorization: `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`,
    ...extra,
  };
}

function remoteUrl(config, pathSuffix = '') {
  const base = config.baseUrl.endsWith('/') ? config.baseUrl : `${config.baseUrl}/`;
  const fullPath = pathSuffix ? `${pathSuffix.replace(/\/+$/, '')}/` : '';
  const encoded = [...fullPath.split('/').filter(Boolean), ...(pathSuffix ? [] : config.remotePath.split('/'))]
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  if (pathSuffix) {
    const segments = [...fullPath.split('/').filter(Boolean)].map((seg) => encodeURIComponent(seg));
    return `${base}${segments.join('/')}/`;
  }
  return `${base}${encoded}`;
}

function friendlyHttpError(status, action) {
  if (status === 401 || status === 403) {
    return `坚果云账号或应用密码错误 / 无权限（HTTP ${status}）。请确认使用坚果云「第三方应用管理」生成的应用密码，而不是登录密码。`;
  }
  if (status === 404) return `云端文件不存在（HTTP 404）`;
  if (status === 405) return `WebDAV 服务不允许该操作（HTTP 405）`;
  if (status === 507 || status === 413) return `云端空间不足或文件过大（HTTP ${status}）`;
  return `${action}失败（HTTP ${status}）`;
}

async function ensureParentDirs(config) {
  const segments = config.remotePath.split('/').filter(Boolean);
  if (segments.length <= 1) return;
  let accum = '';
  for (let i = 0; i < segments.length - 1; i += 1) {
    accum = accum ? `${accum}/${segments[i]}` : segments[i];
    try {
      await fetch(remoteUrl(config, accum), {
        method: 'MKCOL',
        headers: authHeaders(config.username, config.password),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      // 目录可能已存在或服务不支持 MKCOL，后续 PUT 会返回更明确的错误
    }
  }
}

export async function pullRemoteSync(body) {
  const config = normalizeConfig(body);
  if (!config.ok) return config;
  try {
    const res = await fetch(remoteUrl(config), {
      method: 'GET',
      headers: authHeaders(config.username, config.password, { Accept: 'application/json, */*' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 404) return { ok: true, exists: false };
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

export async function pushRemoteSync(body) {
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
  try {
    await ensureParentDirs(config);
    const res = await fetch(remoteUrl(config), {
      method: 'PUT',
      headers: authHeaders(config.username, config.password, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: text,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: friendlyHttpError(res.status, '上传云端同步文件') };
    return { ok: true };
  } catch (e) {
    const msg = cleanError(e);
    return { ok: false, error: `连接云端同步服务失败：${msg}。请检查网络与 WebDAV 地址。` };
  }
}
