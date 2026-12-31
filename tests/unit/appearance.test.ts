import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { BG_COLOR_PRESETS, getAppearanceStyle, MAX_BG_IMAGE_CHARS, validateAppearance } from '@/domain/appearance';
import { parseBackupText } from '@/domain/backup';
import { buildSeed } from '@/data/seed';

const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('appearance settings (background color / background image)', () => {
  beforeEach(reset);

  it('validates colors and background images', () => {
    expect(validateAppearance({})).toBeNull();
    expect(validateAppearance({ bgColor: '', bgImage: '' })).toBeNull();
    expect(validateAppearance({ bgColor: '#A1b2C3' })).toBeNull();
    expect(validateAppearance({ bgColor: 'red' })).toContain('背景颜色格式不正确');
    expect(validateAppearance({ bgColor: '#12345' })).toContain('背景颜色格式不正确');
    expect(validateAppearance({ bgImage: PNG_DATA_URL })).toBeNull();
    expect(validateAppearance({ bgImage: 'https://example.com/a.png' })).toContain('背景图片格式不正确');
    expect(validateAppearance({ bgImage: 'data:text/html;base64,AAAA' })).toContain('背景图片格式不正确');
    expect(validateAppearance({ bgImage: `data:image/png;base64,${'A'.repeat(MAX_BG_IMAGE_CHARS)}` })).toContain('背景图片过大');
  });

  it('builds appearance styles: default undefined, color first, image takes precedence', () => {
    expect(getAppearanceStyle({})).toBeUndefined();
    expect(getAppearanceStyle({ bgColor: '', bgImage: '' })).toBeUndefined();
    expect(getAppearanceStyle({ bgColor: 'invalid' })).toBeUndefined();
    expect(getAppearanceStyle({ bgColor: '#dbeafe' })).toEqual({ backgroundImage: 'none', backgroundColor: '#dbeafe' });
    const imgStyle = getAppearanceStyle({ bgColor: '#dbeafe', bgImage: PNG_DATA_URL });
    expect(imgStyle?.backgroundImage).toContain(PNG_DATA_URL);
    expect(imgStyle?.backgroundSize).toBe('cover');
    expect(imgStyle?.backgroundPosition).toBe('center');
    expect(imgStyle?.backgroundRepeat).toBe('no-repeat');
    // 预设颜色包含“默认渐变”（空值）以及多个可选颜色
    expect(BG_COLOR_PRESETS[0].value).toBe('');
    expect(BG_COLOR_PRESETS.length).toBeGreaterThan(3);
  });

  it('stores appearance settings through the store, persists them and round-trips through backups', () => {
    const store = () => useAppStore.getState();
    expect(store().settings.bgColor ?? '').toBe('');
    expect(store().settings.bgImage ?? '').toBe('');

    // 设置背景颜色（规范化为小写）
    expect(store().setAppearance({ bgColor: '#DBEAFE' })).toEqual({ ok: true });
    expect(store().settings.bgColor).toBe('#dbeafe');
    expect(store().settings.bgImage ?? '').toBe('');

    // 非法颜色被拒绝且不修改当前设置
    const bad = store().setAppearance({ bgColor: 'blue' });
    expect(bad.ok).toBe(false);
    expect(store().settings.bgColor).toBe('#dbeafe');

    // 设置背景图片后优先显示图片；颜色仍然保留
    expect(store().setAppearance({ bgImage: PNG_DATA_URL })).toEqual({ ok: true });
    expect(store().settings.bgImage).toBe(PNG_DATA_URL);
    expect(store().settings.bgColor).toBe('#dbeafe');
    expect(getAppearanceStyle(store().settings)?.backgroundImage).toContain(PNG_DATA_URL);

    // 非法图片被拒绝
    const badImg = store().setAppearance({ bgImage: 'javascript:alert(1)' });
    expect(badImg.ok).toBe(false);
    expect(store().settings.bgImage).toBe(PNG_DATA_URL);

    // 持久化到本地存储
    const raw = JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}');
    expect(raw.data.settings.bgColor).toBe('#dbeafe');
    expect(raw.data.settings.bgImage).toBe(PNG_DATA_URL);

    // 随备份导出 / 导入保留
    const backup = store().exportBackup();
    expect(backup.ok).toBe(true);
    if (!backup.ok) return;
    const parsed = parseBackupText(backup.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.settings.bgColor).toBe('#dbeafe');
      expect(parsed.data.settings.bgImage).toBe(PNG_DATA_URL);
    }

    // 移除背景图片后回退到颜色；恢复默认后清空
    expect(store().setAppearance({ bgImage: '' })).toEqual({ ok: true });
    expect(store().settings.bgImage ?? '').toBe('');
    expect(getAppearanceStyle(store().settings)).toEqual({ backgroundImage: 'none', backgroundColor: '#dbeafe' });
    expect(store().setAppearance({ bgColor: '', bgImage: '' })).toEqual({ ok: true });
    expect(store().settings.bgColor ?? '').toBe('');
    expect(getAppearanceStyle(store().settings)).toBeUndefined();
  });

  it('rejects invalid appearance values when loading backups', () => {
    const data = buildSeed('2026-12-31T00:00:00.000Z');
    const backup = {
      app: 'work-life-app',
      schemaVersion: 1,
      exportedAt: '2026-12-31T00:00:00.000Z',
      data: { ...data, settings: { appTitle: '游戏代肝个人后台', bgColor: 'not-a-color', bgImage: '' } },
    };
    const res = parseBackupText(JSON.stringify(backup));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('背景颜色');
  });
});
