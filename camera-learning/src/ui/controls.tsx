import {
  createElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/* ───────────── Button ───────────── */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'reward';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Stretch to the container width. */
  wide?: boolean;
  icon?: ReactNode;
  /** Gentle attention pulse for the one action a child should press next. */
  pulse?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  wide,
  icon,
  pulse,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'ui-btn',
        'ui-btn-' + variant,
        'ui-btn-' + size,
        wide && 'ui-btn-wide',
        pulse && 'ui-btn-pulse',
        className
      )}
      {...rest}
    >
      {icon}
      <span className="ui-btn-label">{children}</span>
    </button>
  );
}

/* ───────────── IconButton ───────────── */

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only buttons always carry a spoken label. */
  label: string;
  variant?: 'plain' | 'outline' | 'solid';
  size?: 'md' | 'lg';
  /** Small counter / state text shown next to the icon (e.g. "50:50"). */
  children: ReactNode;
}

export function IconButton({
  label,
  variant = 'plain',
  size = 'md',
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx('ui-iconbtn', 'ui-iconbtn-' + variant, 'ui-iconbtn-' + size, className)}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ───────────── Switch (role="switch") ───────────── */

export function Switch({
  checked,
  onChange,
  label,
  hint,
  icon,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={cx('ui-row', disabled && 'is-disabled')}>
      {icon && <span className="ui-row-icon">{icon}</span>}
      <span className="ui-row-text">
        <span className="ui-row-label" id={id + '-l'}>
          {label}
        </span>
        {hint && (
          <span className="ui-row-hint" id={id + '-h'}>
            {hint}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id + '-l'}
        aria-describedby={hint ? id + '-h' : undefined}
        disabled={disabled}
        className="ui-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="ui-switch-thumb" />
      </button>
    </div>
  );
}

/* ───────────── Segmented control (radio group) ───────────── */

export interface SegmentedOption<T extends string | number | boolean> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function Segmented<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  wrap,
  hideLabel,
  disabled,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  /** Allow options to flow onto several lines (long lists on narrow screens). */
  wrap?: boolean;
  hideLabel?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = options.findIndex((o) => o.value === value);

  const move = (delta: number) => {
    const next = (Math.max(0, index) + delta + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div className="ui-field">
      <span className={cx('ui-field-label', hideLabel && 'sr-only')} id={id}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={cx('ui-seg', 'ui-seg-' + size, wrap && 'ui-seg-wrap')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            move(1);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            move(-1);
          }
        }}
      >
        {options.map((o, i) => {
          const selected = o.value === value;
          return (
            <button
              key={String(o.value)}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected || (index < 0 && i === 0) ? 0 : -1}
              disabled={disabled}
              className={cx('ui-seg-item', selected && 'is-selected')}
              onClick={() => onChange(o.value)}
            >
              {o.icon}
              <span>{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── Chip / stat counter ───────────── */

export function Chip({
  icon,
  tone = 'neutral',
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & {
  icon?: ReactNode;
  tone?: 'neutral' | 'reward' | 'info' | 'good' | 'bad' | 'brand';
}) {
  return (
    <span className={cx('ui-chip', 'ui-chip-' + tone, className)} {...rest}>
      {icon}
      {children !== undefined && children !== null && children !== '' && (
        <span className="ui-chip-text">{children}</span>
      )}
    </span>
  );
}

/** A chip that is a button (e.g. the movement goal opens the sticker album). */
export function ChipButton({
  icon,
  tone = 'neutral',
  className,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
  tone?: 'neutral' | 'reward' | 'info' | 'good' | 'bad' | 'brand';
}) {
  return (
    <button type={type} className={cx('ui-chip', 'ui-chip-btn', 'ui-chip-' + tone, className)} {...rest}>
      {icon}
      {children !== undefined && children !== null && children !== '' && (
        <span className="ui-chip-text">{children}</span>
      )}
    </button>
  );
}

/* ───────────── ProgressBar ───────────── */

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = 'green',
  className,
}: {
  value: number;
  max?: number;
  /** Spoken description, e.g. "Câu 2 trên 5". */
  label: string;
  tone?: 'green' | 'blue' | 'yellow' | 'red';
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div
      className={cx('ui-progress', 'ui-progress-' + tone, className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(Math.max(0, Math.min(max, value)))}
    >
      <div className="ui-progress-fill" style={{ width: pct + '%' }} />
    </div>
  );
}

/* ───────────── Card ───────────── */

export function Card({
  as: Tag = 'div',
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' | 'article' | 'form' }) {
  return createElement(Tag, { className: cx('ui-card', className), ...rest }, children);
}

/* ───────────── Banner (inline feedback) ───────────── */

export function Banner({
  tone,
  icon,
  children,
  onDismiss,
  role = 'status',
  className,
}: {
  tone: 'good' | 'bad' | 'info' | 'reward';
  icon?: ReactNode;
  children: ReactNode;
  onDismiss?: () => void;
  role?: 'status' | 'alert';
  className?: string;
}) {
  return (
    <div className={cx('ui-banner', 'ui-banner-' + tone, className)} role={role}>
      {icon && <span className="ui-banner-icon">{icon}</span>}
      <span className="ui-banner-text">{children}</span>
      {onDismiss && (
        <button type="button" className="ui-banner-close" aria-label="Đóng thông báo" onClick={onDismiss}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}

/* ───────────── Menu (button + popover list) ───────────── */

export function Menu({
  label,
  trigger,
  items,
}: {
  label: string;
  trigger: ReactNode;
  items: Array<{ label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>('.ui-menu-trigger')?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    listRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('button') || []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div className="ui-menu" ref={rootRef}>
      <button
        type="button"
        className="ui-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open && (
        <div className="ui-menu-list" role="menu" aria-label={label} ref={listRef} onKeyDown={onListKey}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={cx('ui-menu-item', item.danger && 'is-danger')}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export { cx };
