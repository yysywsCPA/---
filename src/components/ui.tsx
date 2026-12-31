import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { cx as clsx } from '@/lib/cls';
import { centsToInput, parseYuanToCents } from '@/domain/money';
import type { Cents } from '@/data/types';
import { Icon, type IconName } from './icons';

// ---------- Buttons ----------
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'default' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: IconName;
}

export function Button({ variant = 'default', size = 'md', icon, children, className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={clsx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  tone?: 'default' | 'danger' | 'primary';
}

export function IconButton({ icon, label, tone = 'default', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button type={type} className={clsx('icon-btn', tone !== 'default' && `icon-btn-${tone}`, className)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={17} />
    </button>
  );
}

// ---------- Surfaces ----------
export function GlassCard({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx('glass-card', className)} {...rest}>
      {children}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet'; className?: string }) {
  return <span className={clsx('badge', `badge-${tone}`, className)}>{children}</span>;
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={clsx('toggle', checked && 'toggle-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

// ---------- Form controls ----------
interface FieldProps {
  label: string;
  required?: boolean;
  error?: string | null;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, required, error, hint, htmlFor, children, className }: FieldProps) {
  return (
    <div className={clsx('field', className)}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
        {required && <span className="required-mark">*</span>}
      </label>
      {children}
      {hint && !error && <div className="field-hint">{hint}</div>}
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx('input', className)} {...rest} />;
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx('input textarea', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('input select', className)} {...rest}>
      {children}
    </select>
  );
}

interface MoneyInputProps {
  value: Cents | null;
  onChange: (cents: Cents | null) => void;
  placeholder?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
  id?: string;
  className?: string;
  ariaLabel?: string;
}

export function MoneyInput({ value, onChange, placeholder, disabled, allowEmpty = true, id, className, ariaLabel }: MoneyInputProps) {
  const [text, setText] = useState(centsToInput(value));
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current) return;
    const parsed = parseYuanToCents(text);
    if (parsed !== value) setText(centsToInput(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={clsx('money-input', className)}>
      <span className="money-prefix">¥</span>
      <input
        id={id}
        aria-label={ariaLabel}
        className="input money-field"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder ?? '0.00'}
        disabled={disabled}
        value={text}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          if (v.trim() === '') {
            if (allowEmpty !== false) onChange(null);
            return;
          }
          const cents = parseYuanToCents(v);
          if (cents !== null) onChange(cents);
        }}
        onBlur={() => {
          focused.current = false;
          if (allowEmpty === false && text.trim() === '') {
            onChange(0);
            setText('0.00');
            return;
          }
          const cents = parseYuanToCents(text);
          if (cents === null) setText(centsToInput(value));
          else setText(centsToInput(cents));
        }}
      />
    </div>
  );
}

interface QuantityInputProps {
  value: number;
  onChange: (value: number) => void;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function QuantityInput({ value, onChange, id, ariaLabel, className }: QuantityInputProps) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  return (
    <div className={clsx('qty-input', className)}>
      <button type="button" className="qty-btn" aria-label="减少数量" onClick={() => onChange(Math.max(0.01, Math.round((value - 1) * 100) / 100))}>
        −
      </button>
      <input
        id={id}
        aria-label={ariaLabel ?? '数量'}
        className="input qty-field"
        inputMode="decimal"
        value={text}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.]/g, '');
          setText(v);
          const n = Number(v);
          if (v !== '' && Number.isFinite(n) && n > 0) onChange(Math.round(n * 100) / 100);
        }}
        onBlur={() => {
          focused.current = false;
          setText(String(value));
        }}
      />
      <button type="button" className="qty-btn" aria-label="增加数量" onClick={() => onChange(Math.round((value + 1) * 100) / 100)}>
        +
      </button>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={clsx('search-input', className)}>
      <Icon name="search" size={16} />
      <input
        className="input search-field"
        type="search"
        aria-label={ariaLabel ?? placeholder ?? '搜索'}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function FilterChip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={clsx('chip', active && 'chip-active')} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          className={clsx('segmented-item', value === o.value && 'segmented-active')}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Feedback ----------
export function EmptyState({
  icon = 'inbox',
  title,
  description,
  actions,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon name={icon} size={26} />
      </div>
      <div className="empty-title">{title}</div>
      {description && <div className="empty-desc">{description}</div>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

// ---------- Overlays ----------
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  closeOnOverlay?: boolean;
}

export function Modal({ open, onClose, title, children, footer, size = 'md', closeOnOverlay = true }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => {
      const body = panelRef.current?.querySelector('.modal-body');
      if (!body) return;
      // 用户已经在弹窗内开始输入 / 操作时不再抢焦点，避免把正在输入的内容带偏
      const active = document.activeElement;
      if (active && body.contains(active)) return;
      // 优先聚焦显式标记 data-autofocus 的控件，避免被前面出现的下拉框 / 按钮抢走焦点
      const target =
        body.querySelector<HTMLElement>('[data-autofocus]') ??
        body.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea, button');
      target?.focus();
    }, 0);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
    // 只在打开 / 关闭时执行：父组件重渲染导致 onClose 变化时不应重新抢焦点
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (closeOnOverlay && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={clsx('modal-card', `modal-${size}`)} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panelRef}>
        <div className="modal-head">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
          <IconButton icon="close" label="关闭" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  width,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="drawer-layer">
      <div className="drawer-overlay" onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" style={width ? { width: `min(${width}px, 94vw)` } : undefined}>
        <div className="drawer-head">
          <div className="drawer-title">{title}</div>
          <IconButton icon="close" label="关闭" onClick={onClose} />
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
