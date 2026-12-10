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
import { Badge, Card, CardHeader, TableShell, Td, Th, Tr, buttonClass } from '@/components/ui';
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
              className={buttonClass('primary')}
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

      <section aria-labelledby="work-summary" className="rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
          <h2 id="work-summary" className="text-base font-semibold">Work summary</h2>
          {queue.isPending ? <p className="text-xs text-ink-3" role="status">Loading counts…</p> : null}
          {queue.isError ? <p className="text-xs text-ink-3">Counts unavailable</p> : null}
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-lg border-t border-line bg-line xl:grid-cols-4">
          {[
            { label: 'Needs your signature', value: signatureCount, hint: 'Prepared and waiting for your wallet' },
            { label: 'Decisions to make', value: decisionCount, hint: 'Orders, amendments or closures' },
            { label: 'Receipts to acknowledge', value: receipts, hint: 'Recorded deliveries' },
            { label: 'Open issues', value: issues, hint: 'Discrepancies under review' }
          ].map((tile) => (
            <div key={tile.label} className="flex min-w-0 flex-col justify-between bg-surface px-4 py-4 sm:px-5">
              <dt className="text-[13px] leading-5 font-medium text-ink-2">{tile.label}</dt>
              <dd>
                <p className="mt-2 text-3xl leading-none font-semibold tracking-tight text-ink tabular">{queue.isSuccess ? tile.value : '—'}</p>
                <p className="mt-2 hidden text-xs leading-4 text-ink-3 sm:block">{tile.hint}</p>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <h2 className="text-xl leading-7 font-semibold tracking-tight text-ink">Work queue</h2>
            <p className="mt-1 text-[13px] leading-5 text-ink-2">Orders that are open or waiting on a decision.</p>
          </div>
          <Link
            to="/app/orders"
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-md text-sm font-medium text-primary hover:text-primary-strong hover:underline"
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
          <div className="rounded-lg border border-line bg-surface px-5 py-8 sm:px-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-line bg-canvas text-primary-strong" aria-hidden="true">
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
                <Link to="/app/orders/new" className={buttonClass('secondary')}>
                  <Plus className="size-4" aria-hidden="true" />
                  New purchase order
                </Link>
              ) : (
                <Link to="/app/orders" className={buttonClass('secondary')}>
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
                    className="grid gap-3 px-4 py-4 transition-colors hover:bg-canvas focus-visible:-outline-offset-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto_16px] md:items-center md:gap-4 sm:px-5"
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
                    <p className="text-xs text-ink-3 md:text-right">
                      Updated <span className="text-ink-2">{relativeTime(item.updated_at)}</span>
                    </p>
                    <ArrowRight className="hidden size-4 text-ink-3 md:block" aria-hidden="true" />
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
