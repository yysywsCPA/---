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

export function estimateBytes(data: AppData): number {
  try {
    return new TextEncoder().encode(JSON.stringify(data)).length;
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
  const sizeBytes = estimateBytes(data);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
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
