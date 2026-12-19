import { useEffect } from 'react';
import { useUiStore } from '@/store/uiStore';
import { Button } from './ui';

export function ConfirmHost() {
  const state = useUiStore((s) => s.confirmState);
  const resolve = useUiStore((s) => s.resolveConfirm);
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        resolve(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, resolve]);
  if (!state) return null;
  const { options } = state;
  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) resolve(false);
      }}
    >
      <div className="modal-card modal-sm confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title" className="modal-title">
          {options.title}
        </h2>
        {options.message && <p className="confirm-message">{options.message}</p>}
        <div className="modal-footer confirm-footer">
          <Button
            onClick={() => resolve(false)}
            autoFocus
          >
            {options.cancelText ?? '取消'}
          </Button>
          <Button variant="primary" onClick={() => resolve(true)} className={options.danger ? 'btn-danger-solid' : undefined}>
            {options.confirmText ?? '确认'}
          </Button>
        </div>
      </div>
    </div>
  );
}
