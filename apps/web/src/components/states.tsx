import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, RefreshCw, TriangleAlert } from 'lucide-react';
import { ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button, Mono } from './ui';
import type { Tone } from './ui';

export function useDocumentTitle(title: string, suffix = 'Pactora') {
  useEffect(() => {
    document.title = title ? `${title} · ${suffix}` : suffix;
  }, [title, suffix]);
}

export function PageHeader({
  title,
  description,
  actions,
  meta
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {meta ? <div className="mb-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
        <h1 className="text-[clamp(1.625rem,3vw,2.125rem)] leading-tight font-semibold tracking-[-0.03em] wrap-anywhere text-ink">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SectionTitle({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[15px] leading-6 font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] leading-5 text-ink-2">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className
}: {
  icon?: ReactNode;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start rounded-lg border border-line bg-surface px-6 py-10 sm:items-center sm:px-10 sm:text-center', className)}>
      {icon ? (
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-2" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <h3 className="text-[15px] leading-6 font-semibold text-ink">{title}</h3>
      <div className="mt-1 max-w-md text-sm leading-6 text-ink-2">{description}</div>
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

const noticeTones: Record<Tone, { wrapper: string; icon: ReactNode }> = {
  neutral: { wrapper: 'border-line bg-surface-2 text-ink', icon: <Info className="size-4" aria-hidden="true" /> },
  success: { wrapper: 'border-success/25 bg-success-soft text-success', icon: <CircleCheck className="size-4" aria-hidden="true" /> },
  warning: { wrapper: 'border-warning/30 bg-warning-soft text-warning', icon: <TriangleAlert className="size-4" aria-hidden="true" /> },
  danger: { wrapper: 'border-danger/25 bg-danger-soft text-danger', icon: <CircleAlert className="size-4" aria-hidden="true" /> },
  info: { wrapper: 'border-info/25 bg-info-soft text-info', icon: <Info className="size-4" aria-hidden="true" /> },
  primary: { wrapper: 'border-primary/20 bg-primary-soft text-primary-strong', icon: <Info className="size-4" aria-hidden="true" /> }
};

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  className,
  live = false
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  live?: boolean;
}) {
  const style = noticeTones[tone];
  return (
    <div
      role={live ? 'status' : undefined}
      className={cn('flex items-start gap-3 rounded-lg border px-4 py-3.5 text-sm leading-6', style.wrapper, className)}
    >
      <span className="mt-0.5 shrink-0">{style.icon}</span>
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn('text-[13px] leading-5', title && 'mt-0.5')}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}

export function FormError({ children, className }: { children?: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className={cn('flex items-start gap-2.5 rounded-md border border-danger/25 bg-danger-soft px-3.5 py-3 text-[13px] leading-5 text-danger', className)}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function describeError(error: unknown): { title: string; body: string; canRetry: boolean } {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'FORBIDDEN':
        return { title: 'You do not have access', body: error.message, canRetry: false };
      case 'SCOPED_ORGANIZATION':
        return { title: 'Limited supplier access', body: error.message, canRetry: false };
      case 'CHAIN_DIVERGENCE':
        return { title: 'This record is paused', body: error.message, canRetry: false };
      case 'NOT_FOUND':
        return { title: 'Not found', body: 'This record does not exist for the organisation you are viewing.', canRetry: false };
      default:
        return { title: 'This did not load', body: error.message, canRetry: error.status >= 500 || error.status === 429 };
    }
  }
  return { title: 'This did not load', body: errorMessage(error), canRetry: true };
}

export function ErrorPanel({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const detail = describeError(error);
  return (
    <div className={cn('rounded-lg border border-line bg-surface px-5 py-6', className)} role="alert">
      <div className="flex items-start gap-3">
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{detail.title}</p>
          <p className="mt-1 max-w-xl text-[13px] leading-5 text-ink-2">{detail.body}</p>
          {error instanceof ApiError && error.requestId ? (
            <p className="mt-2 text-xs text-ink-3">
              Reference <Mono>{error.requestId}</Mono>
            </p>
          ) : null}
          {detail.canRetry && onRetry ? (
            <Button className="mt-4" variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} aria-hidden="true" />;
}

export function LoadingTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface" role="status" aria-label="Loading records">
      <div className="flex gap-6 border-b border-line bg-surface-2/70 px-4 py-3">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-3 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex gap-6 px-4 py-4">
            {Array.from({ length: columns }, (_, column) => (
              <Skeleton key={column} className={cn('h-4 flex-1', column === 0 && 'max-w-[28%]')} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Details({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('divide-y divide-line text-sm', className)}>{children}</dl>;
}

export function Detail({ label, children, align = 'start' }: { label: ReactNode; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-[13px] leading-5 text-ink-2">{label}</dt>
      <dd className={cn('min-w-0 leading-5 text-ink', align === 'end' && 'tabular sm:text-right')}>{children}</dd>
    </div>
  );
}
