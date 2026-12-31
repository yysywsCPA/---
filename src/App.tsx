import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ToastHost } from '@/components/ToastHost';
import { ConfirmHost } from '@/components/ConfirmHost';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useAppStore } from '@/store/appStore';
import { getNextTimedExpiry } from '@/domain/priceTags';

// 路由级代码分割：各页面按需加载，降低首屏脚本体积与启动耗时
const HomePage = lazy(() => import('@/features/home/HomePage').then((m) => ({ default: m.HomePage })));
const OrdersPage = lazy(() => import('@/features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const OrderFormPage = lazy(() => import('@/features/orders/OrderFormPage').then((m) => ({ default: m.OrderFormPage })));
const OrderDetailPage = lazy(() => import('@/features/orders/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })));
const PricePage = lazy(() => import('@/features/price/PricePage').then((m) => ({ default: m.PricePage })));
const BackupPage = lazy(() => import('@/features/backup/BackupPage').then((m) => ({ default: m.BackupPage })));

function RouteFallback() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      正在加载页面…
    </div>
  );
}

export default function App() {
  useEffect(() => {
    let timer: number | undefined;
    let scheduling = false;
    // 按最近的限时到期时间精确调度；没有限时项目时不创建任何定时器，避免每秒空转
    const schedule = () => {
      if (scheduling) return;
      scheduling = true;
      try {
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
        const now = Date.now();
        useAppStore.getState().expireTimedItems(now);
        const next = getNextTimedExpiry(useAppStore.getState().items, now);
        if (next !== null) {
          timer = window.setTimeout(schedule, Math.max(0, next - now + 50));
        }
      } finally {
        scheduling = false;
      }
    };
    schedule();
    const unsubscribe = useAppStore.subscribe((state, prev) => {
      if (state.items !== prev.items) schedule();
    });
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  return (
    <ErrorBoundary>
      <HashRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<HomePage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/new" element={<OrderFormPage />} />
              <Route path="/orders/:id/edit" element={<OrderFormPage />} />
              <Route path="/orders/:id" element={<OrderDetailPage />} />
              <Route path="/price" element={<PricePage />} />
              <Route path="/backup" element={<BackupPage />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Route>
          </Routes>
        </Suspense>
        <ToastHost />
        <ConfirmHost />
      </HashRouter>
    </ErrorBoundary>
  );
}
