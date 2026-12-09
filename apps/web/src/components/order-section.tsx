import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export function OrderSection({ id, title, description, initiallyOpen = false, children }: {
  id: string; title: string; description: string; initiallyOpen?: boolean; children: ReactNode;
}) {
  const { hash } = useLocation();
  const section = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(initiallyOpen || hash === `#${id}`);

  useEffect(() => {
    if (hash !== `#${id}`) return;
    setOpen(true);
    section.current?.scrollIntoView({ block: 'start' });
  }, [hash, id]);

  return (
    <details ref={section} id={id} open={open} className="min-w-0 scroll-mt-20" onToggle={(event) => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
    }}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-3 hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">{title}</span>
          <span className="mt-0.5 block text-xs text-ink-2">{description}</span>
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </summary>
      <div className="flex min-w-0 flex-col gap-4 pt-3 pb-1">{children}</div>
    </details>
  );
}
