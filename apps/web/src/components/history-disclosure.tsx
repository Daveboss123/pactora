import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function HistoryDisclosure({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  if (!count) return null;

  return (
    <details className="group min-w-0 rounded-md border border-line bg-canvas">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-md px-3.5 py-2 text-[13px] font-medium text-ink hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{label}</span>
        <span className="rounded border border-line bg-surface px-1.5 text-xs font-normal tabular text-ink-2">{count}</span>
        <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="min-w-0 rounded-b-md border-t border-line bg-surface px-3.5 py-3.5">{children}</div>
    </details>
  );
}
