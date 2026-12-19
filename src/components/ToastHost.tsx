import { useUiStore } from '@/store/uiStore';
import { Icon } from './icons';

export function ToastHost() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
          <span className="toast-icon">
            <Icon name={t.type === 'success' ? 'check' : t.type === 'error' ? 'alert' : 'note'} size={16} />
          </span>
          <span className="toast-msg">{t.message}</span>
          <button type="button" className="toast-close" aria-label="关闭提示" onClick={() => dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
