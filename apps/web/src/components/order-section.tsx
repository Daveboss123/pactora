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
      <summary className={cn(
        'flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-lg border border-l-2 border-line bg-surface px-4 py-3 transition-colors hover:bg-surface-2 [&::-webkit-details-marker]:hidden',
        open && 'border-l-primary'
      )}>
        <span className="min-w-0">
          <span className="block text-base leading-6 font-semibold text-ink">{title}</span>
          <span className="mt-0.5 block text-[13px] leading-5 text-ink-2">{description}</span>
        </span>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2" aria-hidden="true">
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </span>
      </summary>
      <div className="flex min-w-0 flex-col gap-4 pt-3 pb-1">{children}</div>
    </details>
  );
}
