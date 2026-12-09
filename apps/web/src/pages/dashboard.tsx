import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FileText, Plus } from 'lucide-react';
import { listOrders, listWorkQueue } from '@/lib/api';
import { chainRegistered } from '@/lib/signing';
import { displayOrderReference, plural, relativeTime } from '@/lib/format';
import type { OrderSummary, WorkItem } from '@/lib/types';
import { canCreateOrder, useWorkspace } from '@/components/app-shell';
import { ErrorPanel, LoadingTable, Notice, PageHeader, useDocumentTitle } from '@/components/states';
import { AgreementBadge, modeLabels } from '@/components/status';
import { Badge, Card, CardHeader, TableShell, Td, Th, Tr } from '@/components/ui';
import { cn } from '@/lib/utils';

function reasonsFor(item: WorkItem) {
  const reasons: { label: string; tone: 'warning' | 'danger' | 'info' | 'neutral' }[] = [];
  if (item.sync_conflict) reasons.push({ label: 'Record paused', tone: 'danger' });
  if (item.own_pending_signature) reasons.push({ label: 'Your signature', tone: 'warning' });
  if (item.supplier_decision_needed) reasons.push({ label: 'Respond to order', tone: 'warning' });
  if (item.amendment_decision_needed) reasons.push({ label: 'Review amendment', tone: 'warning' });
  if (item.final_decision_needed) reasons.push({ label: 'Confirm closure', tone: 'warning' });
  if (item.unacknowledged_receipts > 0)
    reasons.push({ label: `${plural(item.unacknowledged_receipts, 'receipt')} to acknowledge`, tone: 'info' });
  if (item.open_discrepancies > 0) reasons.push({ label: `${plural(item.open_discrepancies, 'open issue')}`, tone: 'danger' });
  if (item.unread_notifications > 0) reasons.push({ label: `${item.unread_notifications} unread`, tone: 'neutral' });
  return reasons;
}

function needsAction(item: WorkItem) {
  return (
    item.sync_conflict ||
    item.own_pending_signature ||
    item.supplier_decision_needed ||
    item.amendment_decision_needed ||
    item.final_decision_needed ||
    item.unacknowledged_receipts > 0 ||
    item.open_discrepancies > 0
  );
}

export function DashboardPage() {
  useDocumentTitle('Overview');
  const { org } = useWorkspace();
  const queue = useQuery({
    queryKey: ['work-queue', org.id],
    queryFn: () => listWorkQueue(org.id, { limit: 100 })
  });
  const recent = useQuery({
    queryKey: ['orders', org.id, 'recent'],
    queryFn: () => listOrders(org.id, { sort: 'newest', limit: 6 })
  });

  const items = queue.data ?? [];
  const active = items.filter(needsAction);
  const waiting = items.filter((item) => !needsAction(item));
  const signatureCount = items.filter((item) => item.own_pending_signature).length;
  const decisionCount = items.filter(
    (item) => item.supplier_decision_needed || item.amendment_decision_needed || item.final_decision_needed
  ).length;
  const receipts = items.reduce((total, item) => total + item.unacknowledged_receipts, 0);
  const issues = items.reduce((total, item) => total + item.open_discrepancies, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        meta={
          <>
            <Badge tone="neutral" dot={false}>
              {modeLabels[org.mode]}
            </Badge>
            {org.scoped_order_id ? (
              <Badge tone="info" dot={false}>
                Limited to one order
              </Badge>
            ) : null}
          </>
        }
        description={
          org.mode === 'supplier'
            ? 'Orders from buyers, deliveries and invoice checks that involve this organisation.'
            : 'Purchase orders, deliveries and invoice checks that involve this organisation.'
        }
        actions={
          canCreateOrder(org) ? (
            <Link
              to="/app/orders/new"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-primary-strong sm:h-9"
            >
              <Plus className="size-4" aria-hidden="true" />
              New purchase order
            </Link>
          ) : null
        }
      />

      {org.sync_conflict ? (
        <Notice tone="danger" title="This organisation's record is paused">
          An operator needs to reconcile a chain divergence before direct actions can continue. Nothing has been lost; avoid making
          changes until it clears.
        </Notice>
      ) : null}

      {!chainRegistered(org) ? (
        <Notice tone="info" title="Not registered on-chain yet">
          Draft orders can be prepared now. Registering the organisation's signing wallet is required before an approval can be signed
          and confirmed. Owners and admins manage this in Settings.
        </Notice>
      ) : null}

      {org.scoped_order_id ? (
        <Notice tone="neutral" title="Supplier access for one order">
          This workspace only shows the order you were invited to. Other buyer records stay hidden.
        </Notice>
      ) : null}

      <section aria-label="Work summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Needs your signature', value: signatureCount, hint: 'Prepared and waiting for your wallet' },
          { label: 'Decisions to make', value: decisionCount, hint: 'Orders, amendments or closures' },
          { label: 'Receipts to acknowledge', value: receipts, hint: 'Recorded deliveries' },
          { label: 'Open issues', value: issues, hint: 'Discrepancies under review' }
        ].map((tile) => (
          <div key={tile.label} className="rounded-lg border border-line bg-surface px-4 py-3.5">
            <p className="text-[12.5px] leading-4 font-medium text-ink-2">{tile.label}</p>
            <p className="mt-1.5 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular">{tile.value}</p>
            <p className="mt-0.5 hidden text-[11.5px] leading-4 text-ink-3 sm:block">{tile.hint}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-[15px] leading-6 font-semibold text-ink">Work queue</h2>
            <p className="mt-0.5 text-[13px] leading-5 text-ink-2">Orders that are open or waiting on a decision.</p>
          </div>
          <Link
            to="/app/orders"
            className="-my-2 flex shrink-0 items-center gap-1 rounded-md py-2 text-[13px] font-medium whitespace-nowrap text-primary hover:text-primary-strong"
          >
            All orders
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {queue.isPending ? (
          <LoadingTable rows={4} columns={3} />
        ) : queue.isError ? (
          <ErrorPanel error={queue.error} onRetry={() => void queue.refetch()} />
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface px-6 py-10">
            <div className="flex size-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-2" aria-hidden="true">
              <FileText className="size-5" />
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-ink">Nothing needs you right now</h3>
            <p className="mt-1 max-w-lg text-sm leading-6 text-ink-2">
              {org.mode === 'supplier'
                ? 'When a buyer invites this organisation to an order, it appears here with the terms to accept.'
                : 'New orders, deliveries, invoices and disputes appear here as they involve your organisation.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {canCreateOrder(org) ? (
                <Link
                  to="/app/orders/new"
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-strong sm:h-9"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  New purchase order
                </Link>
              ) : (
                <Link
                  to="/app/orders"
                  className="inline-flex h-11 items-center rounded-md border border-line bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-2 sm:h-9"
                >
                  View purchase orders
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <ul className="divide-y divide-line">
              {[...active, ...waiting].map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/app/orders/${item.id}`}
                    className="grid gap-2.5 px-4 py-3.5 transition-colors hover:bg-canvas/80 sm:grid-cols-[304px_minmax(0,1fr)_150px_16px] sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0">
                      <p title={item.public_reference} className="truncate font-mono text-[12.5px] font-medium text-ink">{displayOrderReference(item.public_reference)}</p>
                      <p className="mt-0.5 text-[11.5px] text-ink-3">{item.side === 'buyer' ? 'Buying' : 'Selling'}</p>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <AgreementBadge value={item.agreement} />
                      {reasonsFor(item).map((reason) => (
                        <Badge key={reason.label} tone={reason.tone} dot={false}>
                          {reason.label}
                        </Badge>
                      ))}
                      {reasonsFor(item).length === 0 ? (
                        <span className="text-[12.5px] text-ink-3">No action needed</span>
                      ) : null}
                    </div>
                    <p className="text-[12px] text-ink-3 sm:text-right">
                      Updated <span className="text-ink-2">{relativeTime(item.updated_at)}</span>
                    </p>
                    <ArrowRight className="hidden size-4 text-ink-3 sm:block" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section>
        <Card>
          <CardHeader
            title="Recently updated"
            description="The latest six orders visible to this organisation, including closed and cancelled records."
            actions={
              <Link to="/app/orders" className="-my-2 inline-flex items-center py-2 text-[13px] font-medium text-primary hover:text-primary-strong">
                View all
              </Link>
            }
          />
          {recent.isPending ? (
            <div className="p-4">
              <LoadingTable rows={3} columns={4} />
            </div>
          ) : recent.isError ? (
            <div className="p-4">
              <ErrorPanel error={recent.error} onRetry={() => void recent.refetch()} />
            </div>
          ) : !recent.data?.length ? (
            <p className="px-5 py-8 text-sm text-ink-2">No orders yet.</p>
          ) : (
            <RecentOrders rows={recent.data} />
          )}
        </Card>
      </section>
    </div>
  );
}

function RecentOrders({ rows }: { rows: OrderSummary[] }) {
  return (
    <>
      <ul className="divide-y divide-line sm:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link to={`/app/orders/${row.id}`} className="block px-4 py-3">
              <p title={row.public_reference} className="font-mono text-[12.5px] font-medium break-all text-primary">{displayOrderReference(row.public_reference)}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <AgreementBadge value={row.agreement} />
                {row.sync_conflict ? <Badge tone="danger">Paused</Badge> : null}
                <span className="text-[11.5px] text-ink-3">
                  Rev. {row.revision} · {relativeTime(row.updated_at)}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <TableShell label="Recently updated purchase orders" className="hidden rounded-none border-0 sm:block">
        <thead>
          <tr>
            <Th>Reference</Th>
            <Th>Status</Th>
            <Th>Revision</Th>
            <Th className="text-right">Updated</Th>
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
                <div className="flex items-center gap-1.5">
                  <AgreementBadge value={row.agreement} />
                  {row.sync_conflict ? <Badge tone="danger">Paused</Badge> : null}
                </div>
              </Td>
              <Td className="text-[12.5px] text-ink-2">Rev. {row.revision}</Td>
              <Td numeric className={cn('text-[12.5px] text-ink-2')}>
                {relativeTime(row.updated_at)}
              </Td>
            </Tr>
          ))}
        </tbody>
      </TableShell>
    </>
  );
}
