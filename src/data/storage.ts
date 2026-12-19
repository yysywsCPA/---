import type { AppData } from './types';
import { appDataSchema, checkIntegrity } from './schema';

export const STORAGE_KEY = 'gongzuo-shenghuo-app:v1';
export const SIZE_WARN_BYTES = 4 * 1024 * 1024;

export interface StorageEnvelope {
  schemaVersion: 1;
  savedAt: string;
  data: AppData;
}

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; data: AppData }
  | { kind: 'corrupt'; raw: string; error: string };

export interface SaveResult {
  ok: boolean;
  savedAt?: string;
  error?: string;
  sizeBytes?: number;
  quotaWarning?: boolean;
}

export function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 计算字符串的 UTF-8 字节数（按码点直接计数，不额外分配编码缓冲区）。 */
function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else bytes += 3;
  }
  return bytes;
}

export function estimateBytes(data: AppData): number {
  try {
    return utf8ByteLength(JSON.stringify(data));
  } catch {
    return 0;
  }
}

export function loadData(): LoadResult {
  const storage = getStorage();
  if (!storage) return { kind: 'corrupt', raw: '', error: '当前浏览器无法访问本地存储' };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (e) {
    return { kind: 'corrupt', raw: '', error: `读取本地存储失败：${(e as Error).message}` };
  }
  if (raw === null) return { kind: 'empty' };
  try {
    const envelope = JSON.parse(raw) as unknown;
    if (typeof envelope !== 'object' || envelope === null) throw new Error('数据不是对象');
    const obj = envelope as Record<string, unknown>;
    if (obj.schemaVersion !== 1) throw new Error('不支持的数据版本');
    const parsed = appDataSchema.safeParse(obj.data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(issue ? `${issue.path.join('.') || '根'}：${issue.message}` : '数据格式不正确');
    }
    const integrity = checkIntegrity(parsed.data);
    if (integrity) throw new Error(integrity);
    return { kind: 'ok', data: parsed.data };
  } catch (e) {
    return { kind: 'corrupt', raw, error: (e as Error).message || '数据解析失败' };
  }
}

export function saveData(data: AppData, savedAtOverride?: string): SaveResult {
  const storage = getStorage();
  if (!storage) return { ok: false, error: '浏览器本地存储不可用' };
  const savedAt = savedAtOverride && !Number.isNaN(new Date(savedAtOverride).getTime()) ? savedAtOverride : new Date().toISOString();
  const envelope: StorageEnvelope = { schemaVersion: 1, savedAt, data };
  // 只序列化一次：数据 JSON 复用为体积统计与写入内容，避免每次保存重复 JSON.stringify + TextEncoder
  let dataJson: string;
  let json: string;
  let sizeBytes: number;
  try {
    dataJson = JSON.stringify(data);
    sizeBytes = utf8ByteLength(dataJson);
    json = `{"schemaVersion":${envelope.schemaVersion},"savedAt":${JSON.stringify(savedAt)},"data":${dataJson}}`;
  } catch (e) {
    return { ok: false, error: `保存失败：${(e as Error).message || '数据无法序列化'}`, sizeBytes: 0 };
  }
  try {
    storage.setItem(STORAGE_KEY, json);
  } catch (e) {
    const err = e as Error;
    const isQuota = err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''));
    return { ok: false, error: isQuota ? '本地存储空间已满，请先导出备份并清理部分数据' : `保存失败：${err.message || '未知错误'}`, sizeBytes };
  }
  return { ok: true, savedAt, sizeBytes, quotaWarning: sizeBytes > SIZE_WARN_BYTES };
}

export function clearStoredData(): void {
  try {
    getStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
