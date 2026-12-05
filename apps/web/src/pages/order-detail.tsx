import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileText, Landmark, ReceiptText, Scale } from 'lucide-react';
import { getOrder, listActivity, listInvoices, listReceipts, listReconciliations } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney, formatQuantity, relativeTime, shortId, truncateMiddle } from '@/lib/format';
import type { ActivityRecord, InvoiceRecord, OrderDetail, Organization, ReceiptRecord, ReconciliationRecord, Terms } from '@/lib/types';
import { canCreateOrder, canManage, useWorkspace } from '@/components/app-shell';
import { InvitationSection } from '@/components/invitations';
import { Details, Detail, ErrorPanel, Notice, PageHeader, Skeleton, useDocumentTitle } from '@/components/states';
import {
  AgreementBadge,
  FulfillmentBadge,
  ReconciliationBadge,
  agreementStatus,
  fulfillmentStatus,
  reconciliationStatus
} from '@/components/status';
import { Badge, Card, CardHeader, CopyButton, Mono, TableShell, Td, Th, Tr } from '@/components/ui';

const actionLabels: Record<string, string> = {
  'organization.created': 'Organisation created',
  'organization.updated': 'Organisation details updated',
  'membership.changed': 'Member access changed',
  'invitation.created': 'Invitation created',
  'invitation.reissued': 'Invitation reissued',
  'invitation.revoked': 'Invitation revoked',
  'invitation.accepted': 'Invitation accepted',
  'order.created': 'Order created',
  'order.edited': 'Draft edited',
  'order.submitted': 'Order sent to supplier',
  'order.accepted': 'Order accepted',
  'order.declined': 'Order declined',
  'order.amended': 'Amendment proposed',
  'order.amendment_accepted': 'Amendment accepted',
  'order.received': 'Delivery recorded',
  'order.receipt_acknowledged': 'Delivery acknowledged',
  'order.invoice_recorded': 'Invoice recorded',
  'order.reconciled': 'Invoice checked',
  'order.discrepancy_raised': 'Issue raised',
  'order.discrepancy_responded': 'Response recorded',
  'order.discrepancy_resolved': 'Issue resolved',
  'order.closed': 'Order closed',
  'order.cancelled': 'Order cancelled'
};

function actionLabel(action: string) {
  return actionLabels[action] ?? action.replace(/[._]/g, ' ').replace(/^./, (character) => character.toUpperCase());
}

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { org } = useWorkspace();
  return <OrderRecord key={`${org.id}:${org.role}:${id}`} id={id} org={org} />;
}

export function AuditOrderDetailPage() {
  const { id = '' } = useParams();
  return <OrderRecord key={id} id={id} />;
}

function OrderRecord({ id, org }: { id: string; org?: Organization }) {
  const ordersPath = org ? '/app/orders' : '/audit';
  const ordersLabel = org ? 'Purchase orders' : 'Orders shared with you';
  const orderQuery = useQuery({ queryKey: ['order', org?.id ?? 'audit', id], queryFn: () => getOrder(id, org?.id), enabled: Boolean(id) });
  const order = orderQuery.data;

  useDocumentTitle(order ? `Order ${order.reference}` : 'Purchase order');

  const hasTerms = Boolean(order?.terms);
  const receipts = useQuery({
    queryKey: ['receipts', id],
    queryFn: () => listReceipts(id),
    enabled: Boolean(id) && hasTerms
  });
  const invoices = useQuery({
    queryKey: ['invoices', id],
    queryFn: () => listInvoices(id, { limit: 50 }),
    enabled: Boolean(id) && hasTerms
  });
  const reconciliations = useQuery({
    queryKey: ['reconciliations', id],
    queryFn: () => listReconciliations(id, { limit: 50 }),
    enabled: Boolean(id) && hasTerms
  });
  const activity = useQuery({ queryKey: ['activity', id], queryFn: () => listActivity(id, { limit: 30 }), enabled: Boolean(order) });

  if (orderQuery.isPending) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (orderQuery.isError) {
    return (
      <div className="flex flex-col gap-4">
        <Link to={ordersPath} className="-my-2 inline-flex w-fit items-center gap-1.5 rounded py-2 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {ordersLabel}
        </Link>
        <ErrorPanel error={orderQuery.error} onRetry={() => void orderQuery.refetch()} />
      </div>
    );
  }
  if (!order) return null;

  const side = org?.id === order.buyerId ? 'Buying' : org?.id === order.supplierId ? 'Selling' : 'Read-only';
  const currentTerms = order.terms?.body ?? null;
  const termsCurrency = currentTerms?.currency ?? order.draft?.currency ?? org?.profile.currency ?? 'USD';
  const supplierAccess = org && side === 'Buying' && order.agreement === 'DRAFT' && canCreateOrder(org);
  const auditorAccess = org && side !== 'Read-only' && order.agreement !== 'DRAFT' && canManage(org.role);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link to={ordersPath} className="-mt-2 mb-1 inline-flex items-center gap-1.5 rounded py-2 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {ordersLabel}
        </Link>
        <PageHeader
          title={
            <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-ink-2">Purchase order</span>
              <span className="min-w-0 font-mono text-[16px] leading-6 tracking-tight break-all sm:text-[22px] sm:leading-7">{order.reference}</span>
            </span>
          }
          meta={
            <>
              <AgreementBadge value={order.agreement} />
              <Badge tone="neutral" dot={false}>
                {side}
              </Badge>
              <Badge tone="neutral" dot={false}>
                Revision {order.revision}
              </Badge>
            </>
          }
          description={org ? 'The shared record for this order: terms, deliveries and invoice checks.' : 'You can review this purchase record but cannot change it.'}
        />
      </div>

      {order.syncConflict ? (
        <Notice tone="danger" title="This order is paused">
          A chain divergence is being reconciled by an operator. Read the record, but avoid new actions until it clears.
        </Notice>
      ) : null}

      {order.terminal ? (
        <Notice tone="info" title={`Closure ${order.terminal.operation.includes('accept') ? 'accepted' : 'proposed'}`}>
          {actionLabel(order.terminal.operation)} is recorded against this order. The full agreement and version history remain available
          below.
        </Notice>
      ) : null}

      <Card>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-4">
          <Fact label="Status" value={agreementStatus[order.agreement].label} />
          <Fact label="Fulfilment" value={fulfillmentStatus[order.fulfillment].label} />
          <Fact label="Invoice check" value={reconciliationStatus[order.reconciliation].label} />
          <Fact label="Due date" value={currentTerms ? formatDate(currentTerms.dueDate) : order.draft ? formatDate(order.draft.dueDate) : 'Not set'} />
        </dl>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-3">
          <span className="text-[12px] text-ink-3">Order record</span>
          {order.chainKey ? (
            <>
              <Mono title={order.chainKey}>{truncateMiddle(order.chainKey, 18, 8)}</Mono>
              <CopyButton value={order.chainKey} label="Copy order record key" />
            </>
          ) : (
            <span className="text-[12.5px] text-ink-2">Not recorded on-chain yet</span>
          )}
          <span className="ml-auto text-[12px] text-ink-3">
            {side === 'Buying' ? 'Buyer organisation' : side === 'Selling' ? 'Supplier organisation' : 'Read-only access'}
          </span>
        </div>
      </Card>

      {order.pendingTerms ? (
        <Card>
          <CardHeader
            title="Proposed amendment"
            description="A later version of the terms has been proposed and is waiting for a decision."
            actions={<Badge tone="warning">Waiting for a decision</Badge>}
          />
          <div className="p-5">
            <CommitmentRow label="Version" value={`v${order.pendingTerms.version}`} commitment={order.pendingTerms.commitment} />
            <TermsTable terms={order.pendingTerms.body} />
          </div>
        </Card>
      ) : null}

      {order.draft ? (
        <Card>
          <CardHeader
            title="Draft terms"
            description="Private to the buyer organisation. Sharing and signing happen after the draft is reviewed."
            actions={<Badge tone="neutral">Draft v{order.draftRevision}</Badge>}
          />
          <div className="p-5">
            <TermsTable terms={order.draft} />
          </div>
        </Card>
      ) : order.terms ? (
        <Card>
          <CardHeader
            title="Accepted terms"
            description="The version both organisations accepted. Later changes create a new version instead of overwriting this one."
            actions={<Badge tone="success">Version {order.terms.version}</Badge>}
          />
          <div className="p-5">
            <CommitmentRow label="Commitment" value={`Terms v${order.terms.version}`} commitment={order.terms.commitment} />
            <TermsTable terms={order.terms.body} />
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Terms" description="No accepted terms are recorded for this order yet." />
          <div className="px-5 py-8 text-sm text-ink-2">
            {order.agreement === 'PENDING_SUPPLIER'
              ? 'The buyer has shared draft terms. The supplier decision appears here once both sides act.'
              : order.agreement === 'DRAFT'
                ? 'This order is still a buyer draft. No terms have been shared.'
                : 'The accepted terms will appear here once recorded.'}
          </div>
        </Card>
      )}

      {supplierAccess && org ? (
        <Card>
          <CardHeader title="Supplier access" description={order.supplierId
            ? 'A supplier is linked to this draft. They can view it once you share the order.'
            : 'Invite the supplier for this order. They can claim the invitation now, but won’t see the draft until you share it.'} />
          <div className="p-5">
            <InvitationSection orgId={org.id} scope={{ kind: 'supplier', orderId: order.id }} canIssue={!order.supplierId} />
          </div>
        </Card>
      ) : null}

      <DeliveryCard
        receipts={receipts.data ?? []}
        loading={receipts.isPending && hasTerms}
        error={receipts.isError ? receipts.error : null}
        onRetry={() => void receipts.refetch()}
        enabled={hasTerms}
      />

      <InvoiceCard
        invoices={invoices.data ?? []}
        loading={invoices.isPending && hasTerms}
        error={invoices.isError ? invoices.error : null}
        onRetry={() => void invoices.refetch()}
        enabled={hasTerms}
      />

      <ReconciliationCard
        rows={reconciliations.data ?? []}
        loading={reconciliations.isPending && hasTerms}
        error={reconciliations.isError ? reconciliations.error : null}
        onRetry={() => void reconciliations.refetch()}
        enabled={hasTerms}
        currency={termsCurrency}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Version history" description="Every recorded version of the terms, kept in order." />
          <div className="p-5">
            {order.versions.length ? (
              <ol className="divide-y divide-line">
                {order.versions.map((version) => (
                  <li key={version.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
                    <Badge tone={version.kind === 'amendment' ? 'warning' : 'neutral'} dot={false}>
                      {version.kind === 'amendment' ? 'Amendment' : 'Terms'}
                    </Badge>
                    <span className="text-[13px] font-medium text-ink">Version {version.version}</span>
                    <Mono title={version.commitment} className="ml-auto">
                      {shortId(version.commitment, 12)}
                    </Mono>
                    <CopyButton value={version.commitment} label="Copy commitment" />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-2">No versions recorded yet. Versions appear after an acceptance is confirmed.</p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Activity" description="Recorded actions on this order." />
          <div className="p-5">
            {activity.isPending ? (
              <div className="space-y-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : activity.isError ? (
              <ErrorPanel error={activity.error} onRetry={() => void activity.refetch()} />
            ) : activity.data?.length ? (
              <ActivityList rows={activity.data} />
            ) : (
              <p className="text-sm text-ink-2">No activity recorded yet.</p>
            )}
          </div>
        </Card>
      </div>

      {auditorAccess && org ? (
        <Card>
          <CardHeader title="Order access" description="Auditors can read this order and its shared evidence. They do not join your organisation and cannot approve or edit records." />
          <div className="p-5">
            <InvitationSection orgId={org.id} scope={{ kind: 'auditor', orderId: order.id }} />
          </div>
        </Card>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Link to={ordersPath} className="-my-2 inline-flex items-center gap-1.5 self-start rounded py-2 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {org ? 'Back to purchase orders' : 'Back to shared orders'}
        </Link>
        <span className="min-w-0 font-mono text-[11.5px] break-all text-ink-3 sm:text-[12px]">Order ID {shortId(order.id, 12)}</span>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11.5px] leading-4 font-medium text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-[13px] leading-5 font-medium text-ink">{value}</dd>
    </div>
  );
}

function CommitmentRow({ label, value, commitment }: { label: string; value: string; commitment: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-3">
      <span className="text-[12px] text-ink-3">{label}</span>
      <span className="text-[12.5px] font-medium text-ink">{value}</span>
      <Mono title={commitment} className="ml-auto">
        {truncateMiddle(commitment, 14, 8)}
      </Mono>
      <CopyButton value={commitment} label="Copy commitment" />
    </div>
  );
}

function lineTotal(line: Terms['lines'][number]) {
  return String((BigInt(line.quantity) * BigInt(line.unitPriceMinor) + 500n) / 1000n);
}

function TermsTable({ terms }: { terms: Terms }) {
  const subtotal = terms.lines.reduce((sum, line) => sum + BigInt(lineTotal(line)), 0n);
  return (
    <div>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface sm:hidden">
        {terms.lines.map((line) => (
          <li key={line.sku} className="px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] leading-5 font-medium text-ink">{line.description}</p>
                <p className="mt-0.5 font-mono text-[11.5px] text-ink-3">
                  {line.sku} · per {line.unit}
                </p>
              </div>
              <p className="shrink-0 text-[13px] leading-5 font-medium text-ink tabular">
                {formatMoney(lineTotal(line), terms.currency)}
              </p>
            </div>
            <p className="mt-1 text-[12px] text-ink-2 tabular">
              {formatQuantity(line.quantity)} × {formatMoney(line.unitPriceMinor, terms.currency)}
            </p>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 bg-surface-2/60 px-4 py-2.5">
          <span className="text-[12.5px] font-medium text-ink-2">Subtotal</span>
          <span className="text-[13px] font-semibold text-ink tabular">{formatMoney(String(subtotal), terms.currency)}</span>
        </li>
      </ul>

      <TableShell label="Order line items" className="hidden min-w-0 sm:block">
        <thead>
          <tr>
            <Th>SKU</Th>
            <Th>Description</Th>
            <Th>Unit</Th>
            <Th numeric>Quantity</Th>
            <Th numeric>Unit price</Th>
            <Th numeric>Line total</Th>
          </tr>
        </thead>
        <tbody>
          {terms.lines.map((line) => (
            <Tr key={line.sku}>
              <Td className="font-mono text-[12px] whitespace-nowrap">{line.sku}</Td>
              <Td>{line.description}</Td>
              <Td className="text-[12.5px] text-ink-2">{line.unit}</Td>
              <Td numeric>{formatQuantity(line.quantity)}</Td>
              <Td numeric>{formatMoney(line.unitPriceMinor, terms.currency)}</Td>
              <Td numeric className="font-medium">
                {formatMoney(lineTotal(line), terms.currency)}
              </Td>
            </Tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <Td colSpan={4} className="border-b-0" />
            <Td numeric className="border-b-0 text-[12.5px] font-medium text-ink-2">
              Subtotal
            </Td>
            <Td numeric className="border-b-0 font-semibold">
              {formatMoney(String(subtotal), terms.currency)}
            </Td>
          </tr>
        </tfoot>
      </TableShell>
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-3">
        <div>
          <p className="text-[11.5px] text-ink-3">Due date</p>
          <p className="text-[13px] text-ink">{formatDate(terms.dueDate)}</p>
        </div>
        <div>
          <p className="text-[11.5px] text-ink-3">Currency</p>
          <p className="text-[13px] text-ink">{terms.currency}</p>
        </div>
        {terms.notes ? (
          <div className="min-w-[200px] flex-1">
            <p className="text-[11.5px] text-ink-3">Notes</p>
            <p className="text-[13px] leading-5 whitespace-pre-line text-ink-2">{terms.notes}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DeliveryCard({
  receipts,
  loading,
  error,
  onRetry,
  enabled
}: {
  receipts: ReceiptRecord[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  enabled: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title="Deliveries"
        description="Delivery records confirmed against this order. A shipment notice alone does not count as received."
        actions={
          <span className="hidden size-8 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-2 sm:flex" aria-hidden="true">
            <ReceiptText className="size-4" />
          </span>
        }
      />
      {!enabled ? (
        <p className="px-5 py-6 text-sm text-ink-2">Delivery records appear after the terms are accepted.</p>
      ) : loading ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : error ? (
        <div className="p-5">
          <ErrorPanel error={error} onRetry={onRetry} />
        </div>
      ) : receipts.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-2">
          No delivery has been recorded. The buyer's receiving team records accepted, damaged and rejected quantities line by line.
        </p>
      ) : (
        <>
          <TableShell label="Recorded deliveries" className="rounded-none border-0 border-t border-line">
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Delivery date</Th>
                <Th numeric>Lines</Th>
                <Th>State</Th>
                <Th className="text-right">Record</Th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((receipt) => (
                <Tr key={receipt.id}>
                  <Td className="font-medium">{receipt.body.reference}</Td>
                  <Td className="text-[12.5px] whitespace-nowrap text-ink-2">{formatDate(receipt.body.date)}</Td>
                  <Td numeric>{receipt.body.lines.length}</Td>
                  <Td>
                    {receipt.contest_id ? (
                      <Badge tone="danger">Contested</Badge>
                    ) : receipt.acknowledged_by ? (
                      <Badge tone="success">Acknowledged</Badge>
                    ) : (
                      <Badge tone="warning">Not acknowledged</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Mono title={receipt.digest}>{shortId(receipt.digest, 10)}</Mono>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableShell>
          <div className="px-5 py-3">
            {receipts.map((receipt) => (
              <div key={receipt.id} className="border-t border-line py-3 first:border-0 first:pt-0 last:pb-0">
                <p className="text-[12px] font-medium text-ink-2">{receipt.body.reference} · accepted quantities</p>
                <dl className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1.5 text-[12.5px]">
                  {receipt.body.lines.map((line) => (
                    <div key={line.sku} className="flex items-baseline gap-1.5">
                      <dt className="font-mono text-[11.5px] text-ink-3">{line.sku}</dt>
                      <dd className="text-ink">
                        {formatQuantity(line.accepted)} {line.unit}
                        {line.damaged !== '0' ? <span className="ml-1 text-danger">{formatQuantity(line.damaged)} damaged</span> : null}
                        {line.rejected !== '0' ? <span className="ml-1 text-danger">{formatQuantity(line.rejected)} rejected</span> : null}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function InvoiceCard({
  invoices,
  loading,
  error,
  onRetry,
  enabled
}: {
  invoices: InvoiceRecord[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  enabled: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title="Invoices"
        description="Immutable invoice versions recorded by the buyer. A correction creates a new version and keeps the old one."
        actions={
          <span className="hidden size-8 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-2 sm:flex" aria-hidden="true">
            <Landmark className="size-4" />
          </span>
        }
      />
      {!enabled ? (
        <p className="px-5 py-6 text-sm text-ink-2">Invoices are recorded after the terms are accepted.</p>
      ) : loading ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : error ? (
        <div className="p-5">
          <ErrorPanel error={error} onRetry={onRetry} />
        </div>
      ) : invoices.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-2">No invoice has been recorded yet.</p>
      ) : (
        <TableShell label="Recorded invoices" className="rounded-none border-0 border-t border-line">
          <thead>
            <tr>
              <Th>Invoice</Th>
              <Th>Invoice date</Th>
              <Th numeric>Total</Th>
              <Th>State</Th>
              <Th className="text-right">Version</Th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <Tr key={invoice.id}>
                <Td className="font-medium">{invoice.body.number}</Td>
                <Td className="text-[12.5px] whitespace-nowrap text-ink-2">{formatDate(invoice.body.date)}</Td>
                <Td numeric className="font-medium">
                  {formatMoney(invoice.body.totalMinor, invoice.body.currency)}
                </Td>
                <Td>
                  {invoice.current ? <Badge tone="success">Current</Badge> : <Badge tone="neutral">Superseded</Badge>}
                </Td>
                <Td numeric className="text-[12.5px] text-ink-2">
                  v{invoice.version}
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </Card>
  );
}

function ReconciliationCard({
  rows,
  loading,
  error,
  onRetry,
  enabled,
  currency
}: {
  rows: ReconciliationRecord[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  enabled: boolean;
  currency: string;
}) {
  return (
    <Card>
      <CardHeader
        title="Invoice checks"
        description="A deterministic comparison of accepted terms, received quantities and one invoice version. A check is not an accounting opinion."
        actions={
          <span className="hidden size-8 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-2 sm:flex" aria-hidden="true">
            <Scale className="size-4" />
          </span>
        }
      />
      {!enabled ? (
        <p className="px-5 py-6 text-sm text-ink-2">Invoice checks appear after an invoice is compared to the accepted terms.</p>
      ) : loading ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : error ? (
        <div className="p-5">
          <ErrorPanel error={error} onRetry={onRetry} />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-2">
          No invoice has been checked yet. The buyer's finance team runs the comparison and can export the reviewed result.
        </p>
      ) : (
        <TableShell label="Invoice checks" className="rounded-none border-0 border-t border-line">
          <thead>
            <tr>
              <Th>Result</Th>
              <Th numeric>Issues</Th>
              <Th>Reviewed</Th>
              <Th>Invoice basis</Th>
              <Th className="text-right">Recorded</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const issues = row.result?.issues ?? [];
              const types = [...new Set(issues.map((issue) => issue.type))];
              return (
                <Tr key={row.id}>
                  <Td>
                    <ReconciliationBadge value={row.result?.status === 'MATCHED' ? 'MATCHED' : 'MISMATCH_FOUND'} />
                  </Td>
                  <Td numeric>{issues.length}</Td>
                  <Td>{row.reviewed ? <Badge tone="success">Reviewed</Badge> : <Badge tone="neutral">Not reviewed</Badge>}</Td>
                  <Td className="text-[12.5px] text-ink-2">
                    {row.invoice_basis?.length ? `${row.invoice_basis.length} invoice version${row.invoice_basis.length === 1 ? '' : 's'}` : '—'}
                    {types.length ? <span className="block text-[11.5px] text-ink-3">{types.join(', ').toLowerCase()}</span> : null}
                  </Td>
                  <Td numeric className="text-[12.5px] whitespace-nowrap text-ink-2">
                    <span title={formatDateTime(row.created_at)}>{relativeTime(row.created_at)}</span>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
      {rows.length ? (
        <p className="px-5 py-3 text-[11.5px] leading-5 text-ink-3">
          Amounts in invoice checks use the invoice currency ({currency}). Open the reviewed comparison through the API export for exact
          expected and observed values.
        </p>
      ) : null}
    </Card>
  );
}

function ActivityList({ rows }: { rows: ActivityRecord[] }) {
  return (
    <ol className="relative">
      {rows.map((row, index) => (
        <li key={row.id} className="relative flex gap-3 pb-4 last:pb-0">
          {index < rows.length - 1 ? <span className="absolute top-5 bottom-0 left-[5px] w-px bg-line" aria-hidden="true" /> : null}
          <span className="relative mt-1.5 size-2.5 shrink-0 rounded-full border border-line bg-surface" aria-hidden="true">
            {row.tx_hash ? <span className="absolute inset-0.5 rounded-full bg-success" /> : null}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] leading-5 font-medium text-ink">{actionLabel(row.action)}</p>
            <p className="text-[11.5px] leading-4 text-ink-3">
              <span title={formatDateTime(row.created_at)}>{relativeTime(row.created_at)}</span>
              {row.tx_hash ? (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono" title={row.tx_hash}>
                    {shortId(row.tx_hash, 8)}
                  </span>
                  {row.block_height ? <span className="ml-1">at {row.block_height}</span> : null}
                </>
              ) : (
                <>
                  <span className="mx-1.5">·</span>
                  <span>Not chain-recorded</span>
                </>
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
