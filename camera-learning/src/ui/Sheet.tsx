import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconClose } from './icons';
import { IconButton, cx } from './controls';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal surface: a bottom sheet on phones, a centred card on larger screens.
 * Focus is trapped inside, Esc closes (when `onClose` is given) and focus returns to the opener.
 * It renders in place (no portal) so it stays visible inside a fullscreen game element.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  size = 'md',
  placement = 'auto',
  icon,
  className,
  labelledBy,
}: {
  title?: string;
  /** Omit for blocking dialogs that must be answered with one of their own buttons. */
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** `auto`: bottom sheet on narrow screens, centred otherwise. */
  placement?: 'auto' | 'center';
  icon?: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const opener = document.activeElement as HTMLElement | null;
    // Prefer the first real control; fall back to the panel itself so Tab starts inside.
    const first =
      panel.querySelector<HTMLElement>('[data-autofocus]') ||
      panel.querySelector<HTMLElement>('.ui-sheet-body ' + FOCUSABLE.split(', ').join(', .ui-sheet-body ')) ||
      panel.querySelector<HTMLElement>(FOCUSABLE);
    (first || panel).focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeRef.current) {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
      if (items.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const firstEl = items[0],
        lastEl = items[items.length - 1];
      const active = document.activeElement as HTMLElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        firstEl.focus();
      } else if (e.shiftKey && (active === firstEl || active === panel)) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className={cx('ui-scrim', 'ui-scrim-' + placement)}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy || (title ? titleId : undefined)}
        tabIndex={-1}
        className={cx('ui-sheet', 'ui-sheet-' + size, className)}
      >
        {(title || onClose) && (
          <div className="ui-sheet-head">
            {icon && <span className="ui-sheet-icon">{icon}</span>}
            {title && (
              <h2 className="ui-sheet-title" id={titleId}>
                {title}
              </h2>
            )}
            {onClose && (
              <IconButton label="Đóng" onClick={onClose} className="ui-sheet-close">
                <IconClose />
              </IconButton>
            )}
          </div>
        )}
        <div className="ui-sheet-body">{children}</div>
        {footer && <div className="ui-sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** Short message that floats above the screen and disappears on its own (the caller owns the timer). */
export function Toast({
  children,
  icon,
  tone = 'neutral',
  role = 'status',
  className,
}: {
  children: ReactNode;
  icon?: ReactNode;
  tone?: 'neutral' | 'good' | 'reward' | 'bad';
  role?: 'status' | 'alert';
  className?: string;
}) {
  return (
    <div className={cx('ui-toast', 'ui-toast-' + tone, className)} role={role}>
      {icon && <span className="ui-toast-icon">{icon}</span>}
      <span className="ui-toast-text">{children}</span>
    </div>
  );
}
