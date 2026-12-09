import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FilePlus2, Search, SlidersHorizontal } from 'lucide-react';
import { listOrders } from '@/lib/api';
import { displayOrderReference, relativeTime } from '@/lib/format';
import type { AgreementStatus } from '@/lib/types';
import { canCreateOrder, useWorkspace } from '@/components/app-shell';
import { EmptyState, ErrorPanel, LoadingTable, PageHeader, useDocumentTitle } from '@/components/states';
import { AgreementBadge, agreementStatus, modeLabels } from '@/components/status';
import { Badge, Button, Input, Select, TableShell, Td, Th, Tr } from '@/components/ui';

const statuses: AgreementStatus[] = ['DRAFT', 'PENDING_SUPPLIER', 'AMENDMENT_PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'COMPLETED'];

export function OrdersPage() {
  useDocumentTitle('Purchase orders');
  const { org } = useWorkspace();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<AgreementStatus | ''>('');
  const [side, setSide] = useState<'buyer' | 'supplier' | ''>('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setSearch('');
    setQuery('');
    setStatus('');
    setSide('');
    setSort('newest');
  }, [org.id]);

  const orders = useInfiniteQuery({
    queryKey: ['orders', org.id, { query, status, side, sort }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listOrders(org.id, {
        limit: 30,
        after: pageParam,
        q: query || undefined,
        agreement: status || undefined,
        side: side || undefined,
        sort
      }),
    getNextPageParam: (lastPage) => (lastPage.length === 30 ? lastPage[lastPage.length - 1]?.id : undefined)
  });

  const rows = orders.data?.pages.flat() ?? [];
  const filtered = Boolean(query || status || side);
  const clearFilters = () => {
    setSearch('');
    setQuery('');
    setStatus('');
    setSide('');
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Purchase orders"
        meta={
          <Badge tone="neutral" dot={false}>
            {modeLabels[org.mode]}
          </Badge>
        }
        description="Agreed terms, delivery records and invoice checks for every order this organisation takes part in."
        actions={
          canCreateOrder(org) ? (
            <Link
              to="/app/orders/new"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-primary-strong sm:h-9"
            >
              <FilePlus2 className="size-4" aria-hidden="true" />
              New purchase order
            </Link>
          ) : null
        }
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-[320px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <label htmlFor="order-search" className="sr-only">
              Search purchase orders
            </label>
            <Input
              id="order-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search reference"
              className="pl-9"
              type="search"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[168px]">
              <label htmlFor="order-status" className="sr-only">
                Status
              </label>
              <Select id="order-status" value={status} onChange={(event) => setStatus(event.target.value as AgreementStatus | '')}>
                <option value="">All statuses</option>
                {statuses.map((value) => (
                  <option key={value} value={value}>
                    {agreementStatus[value].label}
                  </option>
                ))}
              </Select>
            </div>
            {org.mode === 'both' ? (
              <div className="w-[140px]">
                <label htmlFor="order-side" className="sr-only">
                  Side
                </label>
                <Select id="order-side" value={side} onChange={(event) => setSide(event.target.value as 'buyer' | 'supplier' | '')}>
                  <option value="">Both sides</option>
                  <option value="buyer">Buying</option>
                  <option value="supplier">Selling</option>
                </Select>
              </div>
            ) : null}
            <div className="w-[130px]">
              <label htmlFor="order-sort" className="sr-only">
                Sort
              </label>
              <Select id="order-sort" value={sort} onChange={(event) => setSort(event.target.value as 'newest' | 'oldest')}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </Select>
            </div>
          </div>
        </div>

        {filtered ? (
          <div className="flex items-center gap-2 text-[12.5px] text-ink-2">
            <SlidersHorizontal className="size-3.5 text-ink-3" aria-hidden="true" />
            <span>
              {rows.length} {rows.length === 1 ? 'result' : 'results'} with filters
            </span>
            <button type="button" onClick={clearFilters} className="rounded font-medium text-primary hover:text-primary-strong">
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      {orders.isPending ? (
        <LoadingTable rows={6} columns={5} />
      ) : orders.isError ? (
        <ErrorPanel error={orders.error} onRetry={() => void orders.refetch()} />
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="No orders match these filters"
            description="Try a different reference, status or side. Filters apply to the orders this organisation can see."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<FilePlus2 className="size-5" />}
            title={org.mode === 'supplier' ? 'No orders from buyers yet' : 'No purchase orders yet'}
            description={
              org.mode === 'supplier'
                ? 'When a buyer invites this organisation to an order, the terms appear here to accept or amend.'
                : 'Create a draft with the agreed terms, then invite the supplier. The order stays private until it is shared.'
            }
            action={
              canCreateOrder(org) ? (
                <Link
                  to="/app/orders/new"
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-strong sm:h-9"
                >
                  <FilePlus2 className="size-4" aria-hidden="true" />
                  New purchase order
                </Link>
              ) : null
            }
          />
        )
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface sm:hidden">
            {rows.map((row) => (
              <li key={row.id}>
                <Link to={`/app/orders/${row.id}`} className="block px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p title={row.public_reference} className="min-w-0 font-mono text-[12.5px] font-medium break-all text-primary">
                      {displayOrderReference(row.public_reference)}
                    </p>
                    <span className="shrink-0 text-[11.5px] text-ink-3">{relativeTime(row.updated_at)}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <AgreementBadge value={row.agreement} />
                    {row.sync_conflict ? <Badge tone="danger">Paused</Badge> : null}
                    <span className="text-[11.5px] text-ink-3">Revision {row.revision}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <TableShell label="Purchase orders" className="hidden sm:block">
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Status</Th>
                <Th>Revision</Th>
                <Th>Updated</Th>
                <Th className="text-right" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td className="whitespace-nowrap">
                    <Link to={`/app/orders/${row.id}`} title={row.public_reference} className="font-mono text-[12.5px] font-medium text-primary hover:text-primary-strong">
                      {displayOrderReference(row.public_reference)}
                    </Link>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AgreementBadge value={row.agreement} />
                      {row.sync_conflict ? <Badge tone="danger">Paused</Badge> : null}
                    </div>
                  </Td>
                  <Td className="text-[12.5px] text-ink-2">v{row.revision}</Td>
                  <Td className="text-[12.5px] whitespace-nowrap text-ink-2">
                    <span title={new Date(row.updated_at).toLocaleString()}>{relativeTime(row.updated_at)}</span>
                  </Td>
                  <Td className="text-right">
                    <Link
                      to={`/app/orders/${row.id}`}
                      className="inline-flex h-8 items-center rounded-md px-2 text-[12.5px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                    >
                      Open
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableShell>
          {orders.hasNextPage ? (
            <div className="flex justify-center">
              <Button variant="secondary" loading={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()}>
                Load more orders
              </Button>
            </div>
          ) : (
            <p className="text-center text-[12px] text-ink-3">
              {rows.length} {rows.length === 1 ? 'order' : 'orders'} shown
            </p>
          )}
        </div>
      )}
    </div>
  );
}
