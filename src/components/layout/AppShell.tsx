import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '@/store/appStore';
import { useUiStore, toast, confirmDialog } from '@/store/uiStore';
import { Icon, type IconName } from '@/components/icons';
import { Button, IconButton } from '@/components/ui';
import { formatDateTimeSec } from '@/lib/date';
import { downloadText } from '@/lib/download';
import { getPendingOrders } from '@/domain/selectors';
import { cx } from '@/lib/cls';
import { GlobalManualMessageModal } from '@/features/messages/MessageFormModal';
import { APP_TITLE_MAX_LENGTH } from '@/data/appInfo';
import { readSyncConfig, syncNow } from '@/domain/sync';

const NAV: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/home', label: '首页', icon: 'home' },
  { to: '/messages', label: '消息聚合', icon: 'inbox' },
  { to: '/orders', label: '代肝订单', icon: 'orders' },
  { to: '/price', label: '价目表管理', icon: 'price' },
  { to: '/backup', label: '数据备份', icon: 'backup' },
];

function pageMeta(pathname: string): { title: string; back?: string } {
  if (pathname.startsWith('/home')) return { title: '首页' };
  if (pathname.startsWith('/messages')) return { title: '消息聚合' };
  if (pathname === '/orders/new') return { title: '新建订单', back: '/orders' };
  if (/^\/orders\/[^/]+\/edit$/.test(pathname)) return { title: '编辑订单', back: pathname.replace(/\/edit$/, '') };
  if (/^\/orders\/[^/]+$/.test(pathname)) return { title: '订单详情', back: '/orders' };
  if (pathname.startsWith('/orders')) return { title: '代肝订单' };
  if (pathname.startsWith('/price')) return { title: '价目表管理' };
  if (pathname.startsWith('/backup')) return { title: '数据备份' };
  return { title: '首页' };
}

function SaveIndicator() {
  const saveState = useAppStore((s) => s.saveState);
  const lastSavedAt = useAppStore((s) => s.lastSavedAt);
  const saveError = useAppStore((s) => s.saveError);
  const quotaWarning = useAppStore((s) => s.quotaWarning);
  const retrySave = useAppStore((s) => s.retrySave);
  if (saveState === 'error') {
    return (
      <button
        type="button"
        className="save-indicator save-error"
        title={saveError ?? '保存失败'}
        onClick={() => {
          const ok = retrySave();
          if (ok) toast.success('已重新保存到本机');
          else toast.error(useAppStore.getState().saveError ?? '保存失败，请先导出备份');
        }}
      >
        <span className="save-dot" />
        保存失败 · 点击重试
      </button>
    );
  }
  return (
    <>
      {quotaWarning && (
        <span className="quota-warning" title="本地数据接近浏览器存储上限，建议导出备份并清理旧数据">
          数据量较大，建议备份
        </span>
      )}
      <span className="save-indicator save-ok" title={saveError ?? '所有更改已自动保存在当前浏览器本地'}>
        <span className="save-dot" />
        {lastSavedAt ? `已保存到本机 ${formatDateTimeSec(lastSavedAt).slice(11)}` : '已保存到本机'}
      </span>
    </>
  );
}

function BrandTitle() {
  const appTitle = useAppStore((s) => s.settings.appTitle);
  const setAppTitle = useAppStore((s) => s.setAppTitle);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(appTitle);

  useEffect(() => {
    if (!editing) setDraft(appTitle);
  }, [appTitle, editing]);

  const startEdit = () => {
    setDraft(appTitle);
    setEditing(true);
  };
  const save = () => {
    const res = setAppTitle(draft);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('项目标题已更新');
    setEditing(false);
  };
  const cancel = () => {
    setDraft(appTitle);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="brand-edit-row">
        <input
          className="brand-name-input"
          aria-label="项目标题"
          data-testid="app-title-input"
          autoFocus
          value={draft}
          maxLength={APP_TITLE_MAX_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
        />
        <button type="button" className="brand-mini-btn brand-mini-save" aria-label="保存项目标题" title="保存（回车）" onClick={save}>
          <Icon name="check" size={13} />
        </button>
        <button type="button" className="brand-mini-btn" aria-label="取消修改项目标题" title="取消（Esc）" onClick={cancel}>
          <Icon name="close" size={13} />
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="brand-name brand-name-btn"
      onClick={startEdit}
      title="点击修改项目标题"
      aria-label={`修改项目标题：${appTitle}`}
      data-testid="app-title-button"
    >
      <span className="brand-name-text">{appTitle}</span>
      <Icon name="edit" size={12} className="brand-edit-icon" />
    </button>
  );
}

function RecoveryScreen() {
  const issue = useAppStore((s) => s.loadIssue);
  const resetCorrupt = useAppStore((s) => s.resetCorrupt);
  if (!issue) return null;
  return (
    <div className="recovery-screen">
      <div className="glass-card recovery-card">
        <h1 className="page-title">本地数据读取失败</h1>
        <p className="page-desc">
          浏览器里保存的数据无法解析：{issue.error}。为避免覆盖原始数据，应用没有自动写入新数据。
        </p>
        <p className="muted">可以先下载损坏数据副本留档，再重置为初始数据（重置会覆盖当前本地数据，且无法撤销）。</p>
        <div className="row row-wrap">
          <Button
            icon="download"
            onClick={() => downloadText(`corrupted-data-${Date.now()}.json`, issue.raw || '{"raw":""}', 'application/json')}
          >
            下载损坏数据副本
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              const ok = await confirmDialog({
                title: '重置为初始数据？',
                message: '这会覆盖当前浏览器中无法读取的本地数据，重置后不可恢复。',
                confirmText: '确认重置',
                danger: true,
              });
              if (!ok) return;
              if (resetCorrupt()) toast.success('已重置为初始数据');
              else toast.error(useAppStore.getState().saveError ?? '重置失败');
            }}
          >
            重置为初始数据
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const loadIssue = useAppStore((s) => s.loadIssue);
  const messages = useAppStore((s) => s.messages);
  const orders = useAppStore((s) => s.orders);
  const openManualMessage = useUiStore((s) => s.openManualMessage);
  const meta = pageMeta(location.pathname);
  const isOrderForm = location.pathname === '/orders/new' || /^\/orders\/[^/]+\/edit$/.test(location.pathname);
  const pendingOrders = getPendingOrders(orders).length;
  const pendingMessages = messages.filter((m) => !m.read || !m.handled).length;
  const appTitle = useAppStore((s) => s.settings.appTitle);

  useEffect(() => {
    document.title = `${meta.title} · ${appTitle}`;
  }, [meta.title, appTitle]);

  // 开启自动同步后：应用启动、重新可见/联网、每 60 秒静默同步一次（最新数据为准）
  useEffect(() => {
    const cfg = readSyncConfig();
    if (!cfg.enabled || !cfg.autoSync) return;
    let disposed = false;
    const run = () => {
      if (disposed) return;
      void syncNow()
        .then((res) => {
          if (disposed) return;
          if (res.ok && res.action !== 'same') toast.info(`自动同步：${res.message}`);
        })
        .catch(() => {});
    };
    const timer = setTimeout(run, 800);
    const interval = setInterval(run, 60000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
    };
  }, []);

  if (loadIssue) {
    return (
      <>
        <div className="app-bg" aria-hidden="true">
          <div className="bg-blob bg-blob-1" />
          <div className="bg-blob bg-blob-2" />
          <div className="bg-blob bg-blob-3" />
        </div>
        <RecoveryScreen />
      </>
    );
  }

  return (
    <>
      <div className="app-bg" aria-hidden="true">
        <div className="bg-blob bg-blob-1" />
        <div className="bg-blob bg-blob-2" />
        <div className="bg-blob bg-blob-3" />
      </div>
      <div className="app-shell">
        <aside className="sidebar" aria-label="主导航">
          <div className="brand">
            <div className="brand-logo" aria-hidden="true">
              <Icon name="note" size={21} />
            </div>
            <div>
              <BrandTitle />
              <div className="brand-sub">本地专属工作台</div>
            </div>
          </div>
          <nav className="nav-list">
            {NAV.map((item) => {
              const badge = item.to === '/orders' ? pendingOrders : item.to === '/messages' ? pendingMessages : 0;
              return (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => cx('nav-item', isActive && 'active')}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                  {badge > 0 && <span className="nav-count">{badge > 99 ? '99+' : badge}</span>}
                </NavLink>
              );
            })}
          </nav>
          <div className="sidebar-foot">
            数据仅保存在本机浏览器
            <br />
            清理浏览器数据前请先备份
          </div>
        </aside>
        <div className="main">
          <header className="topbar">
            <div className="topbar-left">
              {meta.back && <IconButton icon="arrowLeft" label="返回" onClick={() => navigate(meta.back as string)} />}
              <h1 className="topbar-title">{meta.title}</h1>
            </div>
            <div className="topbar-actions">
              <SaveIndicator />
              <Button icon="plus" onClick={() => navigate('/orders/new')} disabled={isOrderForm}>
                新建订单
              </Button>
              <Button variant="primary" icon="note" onClick={() => openManualMessage(null)}>
                手动录入消息
              </Button>
            </div>
          </header>
          <main className="content">
            <Outlet />
          </main>
        </div>
      </div>
      <GlobalManualMessageModal />
    </>
  );
}
