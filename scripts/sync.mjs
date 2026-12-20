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

export async function pullRemoteSync(body) {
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
