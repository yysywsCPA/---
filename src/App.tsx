import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ToastHost } from '@/components/ToastHost';
import { ConfirmHost } from '@/components/ConfirmHost';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HomePage } from '@/features/home/HomePage';
import { MessagesPage } from '@/features/messages/MessagesPage';
import { OrdersPage } from '@/features/orders/OrdersPage';
import { OrderFormPage } from '@/features/orders/OrderFormPage';
import { OrderDetailPage } from '@/features/orders/OrderDetailPage';
import { PricePage } from '@/features/price/PricePage';
import { BackupPage } from '@/features/backup/BackupPage';

export default function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<Navigate to="/home" replace />} />
            <Route path="/home" element={<HomePage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/new" element={<OrderFormPage />} />
            <Route path="/orders/:id/edit" element={<OrderFormPage />} />
            <Route path="/orders/:id" element={<OrderDetailPage />} />
            <Route path="/price" element={<PricePage />} />
            <Route path="/backup" element={<BackupPage />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Route>
        </Routes>
        <ToastHost />
        <ConfirmHost />
      </HashRouter>
    </ErrorBoundary>
  );
}
