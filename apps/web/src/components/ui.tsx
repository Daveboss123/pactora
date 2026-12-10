import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Copy, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ buttons */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-strong active:bg-primary-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'border border-danger/35 bg-surface text-danger hover:bg-danger-soft',
  quiet: 'bg-surface-2 text-ink hover:bg-line'
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-[13px]',
  md: 'h-11 gap-2 px-3.5 text-sm sm:h-9',
  lg: 'h-11 gap-2 px-5 text-sm'
};

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className?: string) {
  return cn(
    'pressable inline-flex select-none items-center justify-center rounded-md font-medium whitespace-nowrap',
    'disabled:pointer-events-none disabled:opacity-55',
    buttonVariants[variant],
    buttonSizes[size],
    className
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- forms */

const fieldClass =
  'w-full rounded-md border border-control bg-surface px-3 text-sm text-ink placeholder:text-ink-3 ' +
  'transition-colors hover:border-ink-3 focus:border-primary ' +
  'aria-invalid:border-danger aria-invalid:hover:border-danger ' +
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-2';

export const controlClass = fieldClass;

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClass, 'h-11 py-2 sm:h-9', className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={rows} className={cn(fieldClass, 'min-h-[88px] resize-y py-2 leading-6', className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(fieldClass, 'h-11 appearance-none pr-9 sm:h-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
    </div>
  );
}

type FieldControlProps = {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

export function Field({
  label,
  hint,
  error,
  optional = false,
  className,
  children
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactElement<FieldControlProps>;
}) {
  const generated = useId();
  const controlId = children.props.id ?? generated;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={controlId} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium text-ink">
        {label}
        {optional ? <span className="font-normal text-ink-3">Optional</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="text-xs leading-4 text-ink-2">
          {hint}
        </p>
      ) : null}
      {cloneControl(children, controlId, describedBy, Boolean(error))}
      {error ? (
        <p id={errorId} className="text-[12.5px] leading-4 font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function cloneControl(children: ReactElement<FieldControlProps>, id: string, describedBy: string | undefined, invalid: boolean) {
  const props: FieldControlProps = {
    id,
    'aria-describedby': describedBy,
    'aria-invalid': invalid ? true : undefined
  };
  return cloneElement(children, props);
}

/* ------------------------------------------------------------------- badges */

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'primary';

const badgeTones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  primary: 'bg-primary-soft text-primary-strong'
};

const dotTones: Record<Tone, string> = {
  neutral: 'bg-ink-3',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  primary: 'bg-primary'
};

export function Badge({ tone = 'neutral', dot = true, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs leading-4 font-medium whitespace-nowrap',
        badgeTones[tone],
        className
      )}
    >
      {dot ? <span className={cn('size-1.5 shrink-0 rounded-full', dotTones[tone])} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------- cards */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('rounded-lg border border-line bg-surface', className)}>{children}</section>;
}

export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-base leading-6 font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-1 max-w-2xl text-[13px] leading-5 text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------- table */

export function TableShell({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return (
    <div className={cn('scroll-slim overflow-x-auto rounded-lg border border-line bg-surface', className)}>
      <table className="w-full min-w-[680px] border-collapse text-sm" aria-label={label}>
        {children}
      </table>
    </div>
  );
}

export function Th({ children, numeric = false, className }: { children?: ReactNode; numeric?: boolean; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-line bg-surface-2/70 px-4 py-2.5 text-[12px] leading-4 font-medium text-ink-2 whitespace-nowrap',
        numeric ? 'text-right' : 'text-left',
        className
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, numeric = false, className, colSpan }: { children?: ReactNode; numeric?: boolean; className?: string; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn('border-b border-line px-4 py-3 align-middle text-ink last:border-0', numeric && 'text-right tabular', className)}>
      {children}
    </td>
  );
}

export function Tr({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cn('transition-colors duration-100 hover:bg-canvas/80', className)}>{children}</tr>;
}

/* --------------------------------------------------------------------- misc */

export function Mono({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('font-mono text-[12.5px] tracking-tight text-ink-2', className)}>
      {children}
    </span>
  );
}

export function CopyButton({ value, label = 'Copy', className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (typeof navigator === 'undefined' || !navigator.clipboard) return null;

  return (
    <button
      type="button"
      className={cn('inline-flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink', className)}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </button>
  );
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink-2" role="status">
      <LoaderCircle className={cn('size-4 animate-spin', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ popover */

type PopoverContextValue = { close: () => void };
const PopoverContext = createContext<PopoverContextValue>({ close: () => undefined });
export const usePopover = () => useContext(PopoverContext);

export function Popover({
  label,
  children,
  align = 'start',
  width = 240,
  className,
  panelClassName,
  ariaLabel,
  triggerLabel
}: {
  label: ReactNode;
  children: ReactNode;
  align?: 'start' | 'end';
  width?: number;
  className?: string;
  panelClassName?: string;
  ariaLabel?: string;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = (restoreFocus = true) => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const height = panel.current?.offsetHeight ?? 0;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < height + 16 && rect.top > height + 16 ? rect.top - height - 6 : rect.bottom + 6;
    const left = align === 'end' ? Math.max(8, rect.right - width) : Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    setPosition({ top, left });
    panel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open, align, width]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || trigger.current?.contains(target)) return;
      setOpen(false);
      setPosition(null);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    const onReflow = () => close(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open]);

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (current + 1) % items.length : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div className={cn('relative', className)}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={triggerLabel ?? ariaLabel}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center rounded-md text-left focus-visible:outline-offset-2"
      >
        {label}
      </button>
      {open
        ? createPortal(
            <PopoverContext.Provider value={{ close: () => close(true) }}>
              <div
                ref={panel}
                role="menu"
                aria-label={ariaLabel}
                onKeyDown={onPanelKeyDown}
                style={{ top: position?.top ?? -9999, left: position?.left ?? -9999, width }}
                className={cn(
                  'fixed z-50 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-overlay',
                  panelClassName
                )}
              >
                {children}
              </div>
            </PopoverContext.Provider>,
            document.body
          )
        : null}
    </div>
  );
}

export function MenuItem({
  children,
  onSelect,
  to,
  icon,
  selected = false,
  disabled = false
}: {
  children: ReactNode;
  onSelect?: () => void;
  to?: string;
  icon?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
}) {
  const { close } = usePopover();
  const className = cn(
    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] leading-5 text-ink transition-colors',
    'hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none disabled:opacity-50',
    selected && 'font-medium'
  );
  const content = (
    <>
      {icon ? <span className="flex size-4 shrink-0 items-center justify-center text-ink-2">{icon}</span> : null}
      <span className="min-w-0 flex-1">{children}</span>
      {selected ? <Check className="size-4 shrink-0 text-primary" aria-hidden="true" /> : null}
    </>
  );

  if (to) {
    return (
      <Link role="menuitem" to={to} onClick={close} className={className}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        onSelect?.();
        close();
      }}
      className={className}
    >
      {content}
    </button>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pt-2 pb-1 text-[11.5px] font-medium text-ink-3">{children}</div>;
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" role="separator" />;
}

/* -------------------------------------------------------------------- dialog */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  returnFocusTo,
  width = 'lg'
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  returnFocusTo?: HTMLElement | null;
  width?: 'sm' | 'md' | 'lg';
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    const opener = returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const focusable = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, returnFocusTo]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-line bg-surface shadow-overlay sm:max-h-[86vh] sm:rounded-lg',
          width === 'sm' ? 'sm:max-w-md' : width === 'md' ? 'sm:max-w-xl' : 'sm:max-w-2xl'
        )}
      >
        <div className="flex items-start gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[15px] leading-[22px] font-semibold wrap-anywhere text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-[13px] leading-5 text-ink-2">
                {description}
              </p>
            ) : null}
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink sm:size-9"
          >
            <XIcon />
          </button>
        </div>
        <div role="region" aria-label="Dialog content" tabIndex={0} className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
