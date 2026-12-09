import { useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { isUnauthorised, listAuditOrders, listOrganizations, me } from '@/lib/api';
import { signOut } from '@/lib/auth';
import { displayOrderReference } from '@/lib/format';
import { BrandLogo } from '@/components/brand';
import { ErrorPanel, FormError, PageHeader, useDocumentTitle } from '@/components/states';
import { AgreementBadge } from '@/components/status';
import { Button, Card } from '@/components/ui';

export function AuditLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const account = useQuery({ queryKey: ['me'], queryFn: me });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (account.isError && isUnauthorised(account.error)) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }

  const leave = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
      client.clear();
      navigate('/sign-in', { replace: true });
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only-focusable fixed top-3 left-3 z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">Skip to content</a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Link to="/audit" className="inline-flex min-h-11 items-center rounded-md" aria-label="Pactora shared orders">
            <BrandLogo />
          </Link>
          {account.isSuccess ? <Button variant="ghost" loading={busy} onClick={() => void leave()}>Sign out</Button> : null}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1040px] px-4 py-6 sm:px-6 sm:py-8">
        {failed ? <FormError className="mb-4">Couldn’t sign out. Try again.</FormError> : null}
        {account.isPending ? <p role="status" className="text-sm text-ink-2">Loading account…</p> : account.isError ? (
          <ErrorPanel error={account.error} onRetry={() => void account.refetch()} />
        ) : <Outlet />}
      </main>
    </div>
  );
}

export function AuditOrdersPage() {
  useDocumentTitle('Orders shared with you');
  const ownOrganizations = useQuery({ queryKey: ['organizations'], queryFn: listOrganizations });
  const orders = useInfiniteQuery({
    queryKey: ['audit-orders', 'list'],
    queryFn: ({ pageParam }) => listAuditOrders({ after: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.length === 30 ? page.at(-1)?.id : undefined
  });
  const rows = orders.data?.pages.flat() ?? [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Orders shared with you" description="Review orders that a buyer or supplier shared with you for read-only access." />
      {orders.isPending ? <p role="status" className="text-sm text-ink-2">Loading shared orders…</p> : orders.isError && !orders.data ? (
        <ErrorPanel error={orders.error} onRetry={() => void orders.refetch()} />
      ) : (
        <Card>
          {rows.length ? (
            <ul className="divide-y divide-line">
              {rows.map((row) => (
                <li key={row.id}>
                  <Link to={`/audit/orders/${row.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md px-4 py-3.5 hover:bg-surface-2">
                    <span title={row.public_reference} className="min-w-0 font-mono text-[13px] break-all text-ink">{displayOrderReference(row.public_reference)}</span>
                    <AgreementBadge value={row.agreement} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="px-5 py-6 text-sm text-ink-2">No orders have been shared with this account.</p>}
        </Card>
      )}
      {orders.hasNextPage ? <Button className="self-start" loading={orders.isFetchingNextPage} disabled={orders.isFetching} onClick={() => void orders.fetchNextPage()}>Load more orders</Button> : null}
      {orders.isFetchNextPageError ? <FormError>Couldn’t load more orders. Try again.</FormError> : null}
      {ownOrganizations.data?.length ? <Link to="/app" className="inline-flex min-h-11 items-center self-start rounded-md text-sm font-medium text-primary hover:text-primary-strong">Go to workspace</Link> : null}
    </div>
  );
}
