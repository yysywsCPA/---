import type { CSSProperties } from 'react';
import type { AppSettings } from '@/data/types';

/** 背景图片 data URL 的最大字符数（约 3MB），避免撑爆浏览器本地存储 */
export const MAX_BG_IMAGE_CHARS = 3_000_000;

export const BG_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export const BG_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export interface BgColorPreset {
  name: string;
  value: string;
}

/** 预设背景颜色；value 为空表示恢复默认渐变背景 */
export const BG_COLOR_PRESETS: BgColorPreset[] = [
  { name: '默认渐变', value: '' },
  { name: '天空蓝', value: '#dbeafe' },
  { name: '薄荷绿', value: '#dcfce7' },
  { name: '暖杏', value: '#fef3c7' },
  { name: '淡紫', value: '#ede9fe' },
  { name: '樱粉', value: '#fce7f3' },
  { name: '雾灰', value: '#e2e8f0' },
];

export interface AppearancePatch {
  bgColor?: string;
  bgImage?: string;
}

/** 校验外观设置：颜色需为 #RRGGBB 或空，图片需为受支持的图片 data URL 或空。 */
export function validateAppearance(patch: { bgColor?: string | null; bgImage?: string | null }): string | null {
  const color = patch.bgColor ?? '';
  if (color !== '' && !BG_COLOR_RE.test(color)) return '背景颜色格式不正确，请使用 #RRGGBB 格式';
  const image = patch.bgImage ?? '';
  if (image !== '') {
    if (!BG_IMAGE_DATA_URL_RE.test(image)) return '背景图片格式不正确，仅支持 PNG / JPG / WebP / GIF 图片';
    if (image.length > MAX_BG_IMAGE_CHARS) return '背景图片过大，请选择更小的图片';
  }
  return null;
}

/**
 * 根据设置生成背景样式：
 * - 设置了背景图片时优先显示图片（铺满屏幕、居中、不重复）；
 * - 否则设置了背景颜色时显示纯色；
 * - 都未设置时返回 undefined，沿用 CSS 默认渐变背景。
 */
export function getAppearanceStyle(
  settings: Pick<AppSettings, 'bgColor' | 'bgImage'> | null | undefined,
): CSSProperties | undefined {
  const image = settings?.bgImage ?? '';
  if (image && BG_IMAGE_DATA_URL_RE.test(image)) {
    return {
      backgroundImage: `linear-gradient(rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.16)), url("${image}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      backgroundAttachment: 'fixed',
    };
  }
  const color = settings?.bgColor ?? '';
  if (color && BG_COLOR_RE.test(color)) {
    return { backgroundImage: 'none', backgroundColor: color };
  }
  return undefined;
}
