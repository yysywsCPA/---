import type { Platform, PlatformReaderConfig } from '@/data/types';
import { makeDefaultReader } from '@/data/seed';

export interface ReaderNotification {
  title: string;
  content: string;
  sourceUrl?: string;
  timeText?: string;
}

export type ReaderReadResult =
  | { ok: true; notifications: ReaderNotification[]; pageUrl?: string }
  | { ok: false; error: string; code?: string };

export function effectiveReaderConfig(platform: Platform): PlatformReaderConfig {
  return platform.reader ?? makeDefaultReader(platform.url);
}

export function parseReaderTime(text: string | undefined | null, fallbackIso: string): string {
  const t = (text ?? '').trim();
  if (!t) return fallbackIso;
  const direct = new Date(t);
  if (!Number.isNaN(direct.getTime())) return direct.toISOString();
  const m = t.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  return fallbackIso;
}

function validHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`本地读取服务返回错误（HTTP ${res.status}）`);
  }
  return (await res.json()) as T;
}

export async function readPlatformNotificationsViaLocal(platform: Platform): Promise<ReaderReadResult> {
  const cfg = effectiveReaderConfig(platform);
  if (!cfg.enabled) return { ok: false, error: '该平台未启用自动读取，请在平台管理中开启并配置通知页地址。', code: 'DISABLED' };
  const listUrl = (cfg.listUrl || platform.url || '').trim();
  if (!validHttpUrl(listUrl)) return { ok: false, error: '通知页地址无效，请以 http:// 或 https:// 开头。', code: 'INVALID_URL' };
  try {
    return await postJson<ReaderReadResult>('/api/reader/read', {
      platformId: platform.id,
      listUrl,
      itemSelector: cfg.itemSelector,
      titleSelector: cfg.titleSelector,
      contentSelector: cfg.contentSelector,
      linkSelector: cfg.linkSelector,
      timeSelector: cfg.timeSelector,
      maxItems: 30,
    });
  } catch (e) {
    return {
      ok: false,
      code: 'LOCAL_SERVICE_UNAVAILABLE',
      error: `无法连接本地读取服务：${(e as Error).message}。请通过 npm start 或「启动应用.bat」启动应用后重试。`,
    };
  }
}

export async function openReaderLoginWindow(platform: Platform): Promise<{ ok: true; pageUrl?: string } | { ok: false; error: string }> {
  const cfg = effectiveReaderConfig(platform);
  const url = (cfg.listUrl || platform.url || '').trim();
  if (!validHttpUrl(url)) return { ok: false, error: '请先为该平台配置有效的网页地址 / 通知页地址。' };
  try {
    const res = await postJson<{ ok: boolean; pageUrl?: string; error?: string }>('/api/reader/open', { url });
    if (!res.ok) return { ok: false, error: res.error ?? '无法打开读取窗口' };
    return { ok: true, pageUrl: res.pageUrl };
  } catch (e) {
    return {
      ok: false,
      error: `无法连接本地读取服务：${(e as Error).message}。请通过 npm start 或「启动应用.bat」启动应用后重试。`,
    };
  }
}

export async function closeReaderWindowViaLocal(): Promise<void> {
  try {
    await postJson('/api/reader/close', {});
  } catch {
    // ignore
  }
}
