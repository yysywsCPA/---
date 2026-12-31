import { useRef, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { toast } from '@/store/uiStore';
import { Button, GlassCard } from '@/components/ui';
import { BG_COLOR_PRESETS } from '@/domain/appearance';
import { fileToBackgroundDataUrl } from '@/lib/imageProof';

/** 外观设置：自定义背景颜色或背景图片（保存在本地设置中，随备份导出）。 */
export function AppearancePanel() {
  const settings = useAppStore((s) => s.settings);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const bgColor = settings.bgColor ?? '';
  const bgImage = settings.bgImage ?? '';

  const applyColor = (color: string) => {
    const res = setAppearance({ bgColor: color });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(color ? '背景颜色已更新' : '已恢复默认背景');
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const dataUrl = await fileToBackgroundDataUrl(file);
      const res = setAppearance({ bgImage: dataUrl });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('背景图片已更新');
    } catch (e) {
      toast.error((e as Error).message || '背景图片处理失败');
    } finally {
      setBusy(false);
    }
  };

  const removeImage = () => {
    const res = setAppearance({ bgImage: '' });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(bgColor ? '已移除背景图片，恢复背景颜色' : '已移除背景图片，恢复默认背景');
  };

  const resetAll = () => {
    const res = setAppearance({ bgColor: '', bgImage: '' });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('已恢复默认背景');
  };

  return (
    <GlassCard className="stack-sm appearance-panel" data-testid="appearance-panel">
      <h3 className="section-title">外观设置</h3>
      <p className="page-desc">
        自定义软件背景：可以设置纯色背景，也可以上传一张自己的图片作为背景。设置会保存在本机并随备份导出，只影响当前浏览器。
      </p>

      <div className="appearance-row">
        <div className="appearance-label">当前背景</div>
        <div className="appearance-current" data-testid="appearance-current">
          {bgImage ? '自定义背景图片' : bgColor ? `纯色 ${bgColor}` : '默认渐变背景'}
        </div>
      </div>

      <div className="appearance-block">
        <div className="appearance-label">背景颜色</div>
        <div className="appearance-swatches" role="group" aria-label="预设背景颜色">
          {BG_COLOR_PRESETS.map((preset) => {
            const active = !bgImage && bgColor === preset.value;
            return (
              <button
                key={preset.name}
                type="button"
                className={`appearance-swatch ${preset.value === '' ? 'appearance-swatch-default' : ''} ${active ? 'active' : ''}`}
                style={preset.value ? { backgroundColor: preset.value } : undefined}
                aria-label={`背景颜色 ${preset.name}`}
                aria-pressed={active}
                title={preset.name}
                onClick={() => applyColor(preset.value)}
              >
                {preset.value === '' ? '默认' : ''}
              </button>
            );
          })}
          <label className="appearance-color-picker">
            <span>自定义颜色</span>
            <input
              type="color"
              aria-label="选择背景颜色"
              data-testid="bg-color-input"
              value={bgColor || '#e9f0fb'}
              onChange={(e) => applyColor(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="appearance-block">
        <div className="appearance-label">背景图片</div>
        <div className="appearance-image-row">
          {bgImage && (
            <div
              className="appearance-preview"
              data-testid="appearance-image-preview"
              role="img"
              aria-label="当前背景图片预览"
              style={{ backgroundImage: `url("${bgImage}")` }}
            />
          )}
          <div className="appearance-actions">
            <Button icon="upload" disabled={busy} onClick={() => fileRef.current?.click()}>
              {bgImage ? '更换背景图片' : '选择背景图片'}
            </Button>
            <Button disabled={busy || !bgImage} onClick={removeImage}>
              移除背景图
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="选择背景图片文件"
              data-testid="bg-image-file"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                e.target.value = '';
                void handleFile(file);
              }}
            />
          </div>
        </div>
        <div className="hint-box">
          背景图片会压缩后保存在本机；设置背景图片后优先显示图片背景，移除后回退到背景颜色（或默认渐变）。支持 PNG / JPG / WebP / GIF。
        </div>
      </div>

      <div className="appearance-actions">
        <Button disabled={busy || (!bgColor && !bgImage)} onClick={resetAll}>
          恢复默认背景
        </Button>
      </div>
    </GlassCard>
  );
}
