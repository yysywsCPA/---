import { useEffect, useRef, useState } from 'react';
import type { Platform } from '@/data/types';
import { useUiStore, toast } from '@/store/uiStore';
import { Button, IconButton } from '@/components/ui';
import { Icon } from '@/components/icons';
import { copyText } from '@/lib/clipboard';

const LOAD_TIMEOUT_MS = 8000;

export function EmbeddedWebPanel({ platform, onClose }: { platform: Platform; onClose: () => void }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [showSlowNotice, setShowSlowNotice] = useState(false);
  const loadedRef = useRef(false);
  const openManualMessage = useUiStore((s) => s.openManualMessage);

  useEffect(() => {
    loadedRef.current = false;
    setStatus('loading');
    setShowSlowNotice(false);
    const timer = setTimeout(() => {
      // iframe 的 load 事件在被 X-Frame-Options / CSP 拦截或连接失败时也可能触发，
      // 因此加载完成后仍需在 8 秒时给出“打不开”的提示，避免页面一片空白却没有任何说明。
      if (loadedRef.current) setShowSlowNotice(true);
      else setStatus('failed');
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [platform.id, reloadKey]);

  const openExternal = () => {
    window.open(platform.url, '_blank', 'noopener,noreferrer');
  };

  const copyUrl = async () => {
    const ok = await copyText(platform.url);
    if (ok) toast.success('平台地址已复制');
    else toast.error('复制失败');
  };

  return (
    <section className="web-panel" aria-label={`${platform.name} 网页版面板`} data-testid="web-panel">
      <div className="web-toolbar">
        <span className="web-title">
          <Icon name="globe" size={17} />
          <strong>{platform.name}</strong>
          <span className="web-url" title={platform.url}>
            {platform.url}
          </span>
        </span>
        <div className="row">
          <IconButton icon="refresh" label="刷新网页" onClick={() => setReloadKey((k) => k + 1)} />
          <IconButton icon="external" label="在新标签打开" onClick={openExternal} />
          <IconButton icon="copy" label="复制地址" onClick={copyUrl} />
          <IconButton icon="close" label="关闭网页面板" onClick={onClose} />
        </div>
      </div>
      <div className="web-notice">
        <Icon name="lock" size={15} />
        <span className="grow">内嵌网页仅供自行登录 / 查看，无法自动读取该平台通知。如需记录，请手动录入或粘贴。</span>
        <button type="button" className="link-btn" onClick={openExternal}>
          打不开？用浏览器打开
        </button>
        <Button size="sm" icon="note" onClick={() => openManualMessage(platform.id)}>
          手动录入
        </Button>
      </div>
      <div className="web-frame-wrap">
        {status === 'failed' ? (
          <div className="web-fallback" data-testid="web-fallback">
            <div className="empty-icon">
              <Icon name="alert" size={26} />
            </div>
            <h3>页面无法在 App 内打开</h3>
            <p>该平台可能禁止被嵌入（X-Frame-Options / CSP），或加载超时。主应用不受影响，可以改用浏览器打开。</p>
            <div className="row row-wrap">
              <Button variant="primary" icon="external" onClick={openExternal}>
                用浏览器打开
              </Button>
              <Button icon="copy" onClick={copyUrl}>
                复制地址
              </Button>
              <Button icon="note" onClick={() => openManualMessage(platform.id)}>
                手动录入消息
              </Button>
            </div>
          </div>
        ) : (
          <>
            <iframe
              key={reloadKey}
              title={`${platform.name} 网页版`}
              className="web-frame"
              src={platform.url}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
              referrerPolicy="no-referrer"
              onLoad={() => {
                loadedRef.current = true;
                setStatus('loaded');
              }}
              onError={() => {
                loadedRef.current = true;
                setStatus('failed');
              }}
            />
            {status === 'loading' && <div className="web-loading">正在加载网页版…</div>}
            {status === 'loaded' && showSlowNotice && (
              <div className="web-fallback-bar" data-testid="web-fallback">
                <div className="web-fallback-bar-text">
                  <strong>页面无法在 App 内打开？</strong>
                  <span>若面板空白、无法登录或显示异常，请改用浏览器打开（主应用不受影响）。</span>
                </div>
                <div className="row row-wrap">
                  <Button size="sm" variant="primary" icon="external" onClick={openExternal}>
                    用浏览器打开
                  </Button>
                  <Button size="sm" icon="copy" onClick={copyUrl}>
                    复制地址
                  </Button>
                  <Button size="sm" icon="note" onClick={() => openManualMessage(platform.id)}>
                    手动录入消息
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setShowSlowNotice(false)}>
                    页面显示正常
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
