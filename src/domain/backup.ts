import type { AppData } from '@/data/types';
import { appDataSchema, backupFileSchema, checkIntegrity, issueSummary } from '@/data/schema';
import { fileTimestamp } from '@/lib/date';

export const BACKUP_APP = 'work-life-app';
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface BackupFile {
  app: typeof BACKUP_APP;
  schemaVersion: 1;
  exportedAt: string;
  data: AppData;
}

export function buildBackup(data: AppData, now = new Date()): BackupFile {
  return {
    app: BACKUP_APP,
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    data: { ...data, meta: { schemaVersion: 1, lastBackupAt: null } },
  };
}

export function backupFilename(date = new Date()): string {
  return `work-life-backup-${fileTimestamp(date)}.json`;
}

export function serializeBackup(file: BackupFile): string {
  return JSON.stringify(file, null, 2);
}

export type ParseResult = { ok: true; data: AppData; file: BackupFile } | { ok: false; error: string };

export function parseBackupText(text: string): ParseResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: '备份文件为空' };
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: '备份文件过大（超过 50MB），无法导入' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: '文件不是有效的 JSON，无法解析' };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: '备份文件格式不正确' };
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || obj.app !== BACKUP_APP) {
    if (typeof obj.schemaVersion === 'number' && obj.schemaVersion !== 1) {
      return { ok: false, error: '备份文件版本不兼容，仅支持版本 1' };
    }
    return { ok: false, error: '不是本应用导出的备份文件' };
  }
  const parsed = backupFileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: `备份内容校验失败：${issueSummary(parsed.error)}` };
  const integrity = checkIntegrity(parsed.data.data);
  if (integrity) return { ok: false, error: `备份数据不完整：${integrity}` };
  const data: AppData = {
    ...parsed.data.data,
    meta: { schemaVersion: 1, lastBackupAt: null },
  };
  return {
    ok: true,
    data,
    file: { ...parsed.data, data },
  };
}

export function parseBackupObject(raw: unknown): ParseResult {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: '备份文件格式不正确' };
  try {
    return parseBackupText(JSON.stringify(raw));
  } catch {
    return { ok: false, error: '备份文件无法序列化' };
  }
}

export function validateAppData(raw: unknown): { ok: true; data: AppData } | { ok: false; error: string } {
  const parsed = appDataSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: issueSummary(parsed.error) };
  const integrity = checkIntegrity(parsed.data);
  if (integrity) return { ok: false, error: integrity };
  return { ok: true, data: parsed.data };
}
