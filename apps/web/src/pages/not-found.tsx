import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/app-shell';
import { useDocumentTitle } from '@/components/states';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="mx-auto flex w-full max-w-[1040px] items-center px-5 py-5 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 rounded-md" aria-label="Pactora home">
          <BrandMark className="size-7" />
          <span className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Pactora</span>
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 pb-24 sm:px-8">
        <p className="font-mono text-[12px] font-medium text-ink-3">404</p>
        <h1 className="mt-2 text-[28px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">This page is not here</h1>
        <p className="mt-2 text-sm leading-6 text-ink-2">
          The link may be old, or the record may not be available to the organisation you are viewing. Nothing has changed in your
          workspace.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            to="/app"
            className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong sm:h-9"
          >
            Go to workspace
          </Link>
          <Link
            to="/"
            className="inline-flex h-11 items-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2 sm:h-9"
          >
            Pactora home
          </Link>
        </div>
      </main>
    </div>
  );
}
