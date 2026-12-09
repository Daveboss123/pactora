import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, FilePlus2, Link2, Search } from 'lucide-react';
import { listRelationships } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { canCreateOrder, useWorkspace } from '@/components/app-shell';
import { InvitationSection } from '@/components/invitations';
import { EmptyState, ErrorPanel, LoadingTable, PageHeader, useDocumentTitle } from '@/components/states';
import { Badge, Button, Card, CardHeader, TableShell, Td, Th, Tr } from '@/components/ui';

export function SuppliersPage() {
  const { org } = useWorkspace();
  const supplierSide = org.mode === 'supplier';
  useDocumentTitle(supplierSide ? 'Buyers' : 'Suppliers');

  const relationships = useQuery({
    queryKey: ['relationships', org.id, 'all'],
    queryFn: () => listRelationships(org.id, { limit: 100 }),
    enabled: !org.scoped_order_id
  });
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const allRows = relationships.data ?? [];
  const rows = useMemo(
    () =>
      query
        ? allRows.filter((row) =>
            [row.counterparty.name, row.counterparty.businessType, row.counterparty.country].some((value) =>
              value?.toLowerCase().includes(query)
            )
          )
        : allRows,
    [allRows, query]
  );
  const scoped = rows.filter((row) => row.scoped_order_id).length;

  if (org.scoped_order_id) return <Navigate to="/app/orders" replace />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={supplierSide ? 'Buyers' : 'Suppliers'}
        description={
          supplierSide
            ? 'Buyer organisations that have invited this supplier to an order. Each relationship shows whether access is for the whole organisation or one order.'
            : 'Counterparties with a recorded relationship to this organisation. A relationship is created when a supplier claims an invitation.'
        }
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

      {allRows.length ? (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <label htmlFor="supplier-search" className="sr-only">
            {supplierSide ? 'Search buyers' : 'Search suppliers'}
          </label>
          <input
            id="supplier-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={supplierSide ? 'Search buyers' : 'Search suppliers'}
            className="h-11 w-full rounded-md border border-line bg-surface pr-9 pl-9 text-sm text-ink placeholder:text-ink-3 transition-colors hover:border-ink-3/70 focus:border-primary focus:outline-none sm:h-9"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear supplier search"
              className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              ×
            </button>
          ) : null}
        </div>
      ) : null}

      {allRows.length ? (
        <p className="text-[12.5px] text-ink-2">
          {query ? `${rows.length} of ${allRows.length}` : allRows.length}{' '}
          {allRows.length === 1 ? 'relationship' : 'relationships'}
          {scoped ? ` · ${scoped} limited to a single order` : ''}
        </p>
      ) : null}

      {relationships.isPending ? (
        <LoadingTable rows={4} columns={4} />
      ) : relationships.isError ? (
        <ErrorPanel error={relationships.error} onRetry={() => void relationships.refetch()} />
      ) : allRows.length === 0 ? (
        <EmptyState
          icon={<Building2 className="size-5" />}
          title={supplierSide ? 'No buyer relationships yet' : 'No supplier relationships yet'}
          description={
            supplierSide
              ? 'When a buyer invites this organisation to an order, the buyer appears here with the scope of access.'
              : 'Invite a regular supplier below, or invite a supplier directly from a draft order. The relationship appears here once they claim the invitation.'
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
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Search className="size-5" />}
          title="No matching relationships"
          description={`No ${supplierSide ? 'buyer' : 'supplier'} name, business type or country contains “${search.trim()}”.`}
          action={
            <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
              Clear search
            </Button>
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface sm:hidden">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-[10.5px] font-semibold text-ink-2"
                    aria-hidden="true"
                  >
                    {row.counterparty.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 font-medium text-ink">{row.counterparty.name}</p>
                    <p className="text-[12px] leading-4 text-ink-2">{row.counterparty.businessType}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {row.scoped_order_id ? (
                        <>
                          <Badge tone="info" dot={false}>
                            <Link2 className="size-3" aria-hidden="true" />
                            One order
                          </Badge>
                          <Link
                            to={`/app/orders/${row.scoped_order_id}`}
                            className="inline-flex h-11 items-center rounded-md text-[12px] font-medium text-primary hover:text-primary-strong"
                          >
                            Open order
                          </Link>
                        </>
                      ) : (
                        <Badge tone="neutral">Full organisation</Badge>
                      )}
                      <span className="text-[11.5px] text-ink-3">Since {formatDate(row.created_at)}</span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <TableShell
            label={supplierSide ? 'Buyer relationships' : 'Supplier relationships'}
            className="hidden sm:block"
          >
            <thead>
              <tr>
                <Th>Organisation</Th>
                <Th>Business type</Th>
                <Th>Access</Th>
                <Th>Relationship since</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td>
                    <span className="flex items-center gap-2 font-medium">
                      <span className="flex size-7 items-center justify-center rounded-md border border-line bg-surface-2 text-[10.5px] font-semibold text-ink-2">
                        {row.counterparty.name.slice(0, 2).toUpperCase()}
                      </span>
                      {row.counterparty.name}
                    </span>
                  </Td>
                  <Td className="text-[12.5px] text-ink-2">{row.counterparty.businessType}</Td>
                  <Td>
                    {row.scoped_order_id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Badge tone="info" dot={false}>
                          <Link2 className="size-3" aria-hidden="true" />
                          One order
                        </Badge>
                        <Link
                          to={`/app/orders/${row.scoped_order_id}`}
                          className="text-[12px] font-medium text-primary hover:text-primary-strong"
                        >
                          Open order
                        </Link>
                      </span>
                    ) : (
                      <Badge tone="neutral">Full organisation</Badge>
                    )}
                  </Td>
                  <Td className="text-[12.5px] whitespace-nowrap text-ink-2">{formatDate(row.created_at)}</Td>
                </Tr>
              ))}
            </tbody>
          </TableShell>
        </>
      )}

      {rows.length ? (
        <p className="text-[12px] leading-5 text-ink-3">
          Showing up to 100 relationships. Supplier invitations are issued from a draft order by an owner, admin or purchasing member.
        </p>
      ) : null}
      {canCreateOrder(org) ? (
        <Card>
          <CardHeader title="Ongoing supplier relationships" description="Invite a supplier to work with this organisation. This invitation does not give them access to any draft order." />
          <div className="p-5">
            <InvitationSection key={`${org.id}:${org.role}`} orgId={org.id} scope={{ kind: 'supplier' }} />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
