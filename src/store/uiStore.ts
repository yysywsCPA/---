import { create } from 'zustand';
import { uid } from '@/lib/id';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmState {
  options: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

interface UiStore {
  toasts: ToastItem[];
  confirmState: ConfirmState | null;
  manualMessage: { open: boolean; platformId: string | null };
  pushToast: (type: ToastType, message: string) => void;
  dismissToast: (id: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;
  openManualMessage: (platformId?: string | null) => void;
  closeManualMessage: () => void;
}

export const useUiStore = create<UiStore>()((set, get) => ({
  toasts: [],
  confirmState: null,
  manualMessage: { open: false, platformId: null },

  pushToast: (type, message) => {
    const id = uid();
    set({ toasts: [...get().toasts, { id, type, message }] });
    const ttl = type === 'error' ? 5000 : 3000;
    setTimeout(() => {
      get().dismissToast(id);
    }, ttl);
  },

  dismissToast: (id) => {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },

  confirm: (options) => {
    const existing = get().confirmState;
    if (existing) existing.resolve(false);
    return new Promise<boolean>((resolve) => {
      set({ confirmState: { options, resolve } });
    });
  },

  resolveConfirm: (ok) => {
    const current = get().confirmState;
    if (!current) return;
    set({ confirmState: null });
    current.resolve(ok);
  },

  openManualMessage: (platformId = null) => set({ manualMessage: { open: true, platformId } }),
  closeManualMessage: () => set({ manualMessage: { open: false, platformId: null } }),
}));

export const toast = {
  success: (message: string) => useUiStore.getState().pushToast('success', message),
  error: (message: string) => useUiStore.getState().pushToast('error', message),
  info: (message: string) => useUiStore.getState().pushToast('info', message),
};

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return useUiStore.getState().confirm(options);
}
