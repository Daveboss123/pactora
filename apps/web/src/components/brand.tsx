import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src="/brand/pactora-mark.png"
      width={128}
      height={128}
      alt=""
      className={cn('block size-7 shrink-0 rounded-md', className)}
    />
  );
}

export function BrandLogo({ compact = false, small = false }: { compact?: boolean; small?: boolean }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center', small ? 'gap-2' : 'gap-2.5')}>
      <BrandMark className={small ? 'size-5' : undefined} />
      {compact ? null : (
        <img
          src="/brand/pactora-wordmark.png"
          width={420}
          height={86}
          alt="Pactora"
          className={cn('block w-auto', small ? 'h-3' : 'h-[17px]')}
        />
      )}
    </span>
  );
}
