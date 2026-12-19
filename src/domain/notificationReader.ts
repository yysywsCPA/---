import type { Platform } from '@/data/types';

export class UnsupportedReaderError extends Error {
  readonly code = 'UNSUPPORTED_READER';
  constructor(platformName: string) {
    super(`「${platformName}」无法自动读取通知，请手动录入`);
    this.name = 'UnsupportedReaderError';
  }
}

export interface IncomingNotification {
  title: string;
  content: string;
  sourceUrl?: string;
  receivedAt?: string;
}

export interface NotificationReader {
  supports(platform: Platform): boolean;
  read(platform: Platform): Promise<IncomingNotification[]>;
}

// 预留适配器注册表；第一版不注册任何实现（纯浏览器无法跨域读取已登录的第三方页面）。
const readers: NotificationReader[] = [];

export function registerReader(reader: NotificationReader): void {
  readers.push(reader);
}

export function getReaderFor(platform: Platform): NotificationReader | null {
  return readers.find((r) => r.supports(platform)) ?? null;
}

export function platformSupportsAutoRead(platform: Platform): boolean {
  return getReaderFor(platform) !== null;
}

export async function readPlatformNotifications(platform: Platform): Promise<IncomingNotification[]> {
  const reader = getReaderFor(platform);
  if (!reader) throw new UnsupportedReaderError(platform.name);
  return reader.read(platform);
}

export function unsupportedReaderMessage(platformName: string): string {
  return `「${platformName}」无法自动读取通知。请在内嵌网页或新标签中查看，然后手动录入 / 粘贴消息。`;
}
