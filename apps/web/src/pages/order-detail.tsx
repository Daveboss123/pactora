import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { getOrder, listActivity, listDocuments, listInvoices, listReceipts, listReconciliations } from '@/lib/api';
import { activityLabel, orderActivityActions } from '@/lib/activity';
import { displayOrderReference, formatBytes, formatDate, formatDateTime, formatMoney, formatQuantity, lineSubtotalMinor, plural, relativeTime, shortId, truncateMiddle } from '@/lib/format';
import { orderActor } from '@/lib/order-operations';
import type { ActivityRecord, DocumentRecord, Me, OrderDetail, Organization, Terms } from '@/lib/types';
import { canCreateOrder, canManage, useWorkspace } from '@/components/app-shell';
import { DeliveryWork } from '@/components/delivery-work';
import { Disputes } from '@/components/disputes';
import { AuditorGrants } from '@/components/auditor-grants';
import { HistoryDisclosure } from '@/components/history-disclosure';
import { InvitationSection } from '@/components/invitations';
import { InvoiceWork } from '@/components/invoice-work';
import { OrderSection } from '@/components/order-section';
import { OrderSigning } from '@/components/order-signing';
import { ErrorPanel, Notice, PageHeader, Skeleton, useDocumentTitle } from '@/components/states';
import { AgreementBadge, agreementStatus, fulfillmentStatus, reconciliationStatus } from '@/components/status';
import { Badge, Button, Card, CardHeader, CopyButton, Dialog, Mono, Select, TableShell, Td, Th, Tr } from '@/components/ui';
import { EvidenceDownload } from '@/components/evidence';

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { org, me } = useWorkspace();
  return <OrderRecord key={`${org.id}:${org.role}:${id}`} id={id} org={org} me={me} />;
}

export function AuditOrderDetailPage() {
  const { id = '' } = useParams();
  return <OrderRecord key={id} id={id} />;
}

function OrderRecord({ id, org, me }: { id: string; org?: Organization; me?: Me }) {
  const ordersPath = org ? '/app/orders' : '/audit';
  const ordersLabel = org ? 'Purchase orders' : 'Orders shared with you';
  const orderQuery = useQuery({ queryKey: ['order', org?.id ?? 'audit', id], queryFn: () => getOrder(id, org?.id), enabled: Boolean(id) });
  const order = orderQuery.data;
  const reference = order ? displayOrderReference(order.reference) : null;

  useDocumentTitle(reference ? `Order ${reference}` : 'Purchase order');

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
  const documents = useQuery({
    queryKey: ['documents', id],
    queryFn: () => listDocuments(id, { limit: 100 }),
    enabled: Boolean(order)
  });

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
  const previousTerms = order.versions.filter(({ id }) => id !== order.terms?.id && id !== order.pendingTerms?.id).reverse();
  const currentInvoiceCount = invoices.data?.filter((invoice) => invoice.current).length ?? 0;
  const actor = orderActor(order, org);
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
              <span title={order.reference} className="min-w-0 font-mono text-[16px] leading-6 tracking-tight break-all sm:text-[22px] sm:leading-7">{reference}</span>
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
          {activityLabel(order.terminal.operation)} is recorded against this order. The full agreement and version history remain
          available below.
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
          {order.chainKey && order.agreement !== 'DRAFT' ? (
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

      {org && me ? <OrderSigning order={order} org={org} me={me} /> : null}

      <section aria-labelledby="order-sections-title" className="flex flex-col gap-3">
        <div>
          <h2 id="order-sections-title" className="text-[15px] font-semibold text-ink">Order sections</h2>
          <p className="mt-0.5 text-[13px] text-ink-2">Open the section you need.</p>
        </div>

        <OrderSection id="terms" title="Order terms"
          description={order.pendingTerms ? 'Amendment awaiting a decision' : order.draft ? 'Private draft' : order.terms ? `Version ${order.terms.version}` : 'No confirmed terms yet'}
          initiallyOpen={Boolean(order.draft || order.pendingTerms) || order.agreement === 'PENDING_SUPPLIER'}>
          {order.pendingTerms ? (
            <Card>
              <CardHeader title="Proposed amendment" description="A later version of the terms has been proposed and is waiting for a decision."
                actions={<Badge tone="warning">Waiting for a decision</Badge>} />
              <div className="p-5">
                <CommitmentRow label="Version" value={`v${order.pendingTerms.version}`} commitment={order.pendingTerms.commitment} />
                <TermsTable terms={order.pendingTerms.body} />
              </div>
            </Card>
          ) : null}

          {order.draft ? (
            <Card>
              <CardHeader title="Draft terms" description="Private to the buyer organisation. Sharing and signing happen after the draft is reviewed."
                actions={
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">Draft v{order.draftRevision}</Badge>
                    {supplierAccess ? (
                      <Link to={`/app/orders/${order.id}/edit`} className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2">
                        Edit draft
                      </Link>
                    ) : null}
                  </div>
                } />
              <div className="p-5"><TermsTable terms={order.draft} /></div>
            </Card>
          ) : order.terms ? (
            <Card>
              <CardHeader
                title={order.agreement === 'PENDING_SUPPLIER' || order.agreement === 'DECLINED' ? 'Offered terms' : 'Current terms'}
                description={order.agreement === 'PENDING_SUPPLIER' ? 'The buyer shared these terms. Review them before accepting or declining the offer.' : 'These are the current terms. A confirmed amendment creates a new version.'}
                actions={<Badge tone="neutral">Version {order.terms.version}</Badge>} />
              <div className="p-5">
                <CommitmentRow label="Commitment" value={`Terms v${order.terms.version}`} commitment={order.terms.commitment} />
                <TermsTable terms={order.terms.body} />
                {previousTerms.length ? (
                  <div className="mt-4">
                    <HistoryDisclosure label="See previous terms" count={previousTerms.length}>
                      <ol className="divide-y divide-line">
                        {previousTerms.map((version) => (
                          <li key={version.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
                            <Badge tone="neutral" dot={false}>{version.kind === 'amendment' ? 'Amendment' : 'Terms'}</Badge>
                            <span className="text-[13px] font-medium text-ink">Version {version.version}</span>
                            <Mono title={version.commitment} className="ml-auto">{shortId(version.commitment, 12)}</Mono>
                            <CopyButton value={version.commitment} label={`Copy version ${version.version} commitment`} className="size-11 sm:size-8" />
                          </li>
                        ))}
                      </ol>
                    </HistoryDisclosure>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Terms" description="No accepted terms are recorded for this order yet." />
              <p className="px-5 py-8 text-sm text-ink-2">The accepted terms will appear here once recorded.</p>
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
        </OrderSection>

        <OrderSection id="deliveries" title="Deliveries" description={fulfillmentStatus[order.fulfillment].label}>
          <DeliveryWork order={order} actor={actor} me={me} receipts={receipts.data ?? []}
            loading={receipts.isPending && hasTerms} error={receipts.isError ? receipts.error : null} onRetry={() => void receipts.refetch()} />
        </OrderSection>

        <OrderSection id="invoices" title="Invoices and checks" description={currentInvoiceCount ? `${plural(currentInvoiceCount, 'current invoice')} · ${reconciliationStatus[order.reconciliation].label}` : 'Invoice records and comparisons'}>
          <InvoiceWork order={order} actor={actor} receipts={receipts.data ?? []} receiptsReady={receipts.isSuccess}
            invoices={{
              rows: invoices.data ?? [], loading: invoices.isPending && hasTerms, error: invoices.isError ? invoices.error : null,
              retry: () => void invoices.refetch()
            }}
            checks={{
              rows: reconciliations.data ?? [], loading: reconciliations.isPending && hasTerms, error: reconciliations.isError ? reconciliations.error : null,
              retry: () => void reconciliations.refetch()
            }} />
        </OrderSection>

        <OrderSection id="issues" title="Issues and resolutions"
          description={order.reconciliation === 'RESOLUTION_PENDING' ? 'Resolution awaiting a decision' : order.reconciliation === 'UNDER_REVIEW' ? 'An issue needs attention' : 'Responses, evidence and decisions'}>
          <Disputes order={order} actor={actor} me={me} receipts={receipts.data ?? []} invoices={invoices.data ?? []} checks={reconciliations.data ?? []} />
        </OrderSection>

        <OrderSection id="activity" title="Activity" description="Recorded actions and transaction details">
          <Card>
            <CardHeader title="Activity" description="Recorded actions on this order, including chain-authorised actions." />
            <div className="p-5"><OrderActivity orderId={id} /></div>
          </Card>
        </OrderSection>

        <OrderSection id="documents" title="Documents" description="Evidence attachments">
          <OrderDocuments rows={documents.data ?? []} loading={documents.isPending && Boolean(order)} error={documents.isError ? documents.error : null}
            onRetry={() => void documents.refetch()} />
        </OrderSection>

        {auditorAccess && org ? (
          <OrderSection id="access" title="Order access" description="Manage read-only auditor access">
            <Card>
              <CardHeader title="Order access" description="Auditors can read this order and its shared evidence. They do not join your organisation and cannot approve or edit records." />
              <div className="flex flex-col gap-4 p-5">
                <InvitationSection orgId={org.id} scope={{ kind: 'auditor', orderId: order.id }} />
                <AuditorGrants orderId={order.id} orgId={org.id} />
              </div>
            </Card>
          </OrderSection>
        ) : null}
      </section>

      <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Link to={ordersPath} className="-my-2 inline-flex items-center gap-1.5 self-start rounded py-2 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {org ? 'Back to purchase orders' : 'Back to shared orders'}
        </Link>
        <details className="min-w-0 text-[12.5px] text-ink-2">
          <summary className="w-fit cursor-pointer rounded py-3 font-medium hover:text-ink">Full order reference</summary>
          <div className="mb-1 flex min-w-0 items-center gap-2">
            <Mono className="break-all">{order.reference}</Mono>
            <CopyButton value={order.reference} label="Copy full order reference" className="size-11 shrink-0 sm:size-8" />
          </div>
        </details>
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
  return String(lineSubtotalMinor(line.quantity, line.unitPriceMinor));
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

function OrderActivity({ orderId }: { orderId: string }) {
  const [action, setAction] = useState('');
  const [selected, setSelected] = useState<ActivityRecord | null>(null);
  const activity = useQuery({
    queryKey: ['activity', orderId, action],
    queryFn: () => listActivity(orderId, { limit: 30, ...(action ? { action } : {}) })
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-[230px]">
          <label htmlFor="activity-filter" className="sr-only">
            Filter recorded activity
          </label>
          <Select id="activity-filter" value={action} onChange={(event) => setAction(event.target.value)}>
            <option value="">All recorded actions</option>
            {orderActivityActions.map((value) => (
              <option key={value} value={value}>
                {activityLabel(value)}
              </option>
            ))}
          </Select>
        </div>
        {action ? (
          <Button variant="ghost" size="sm" onClick={() => setAction('')}>
            Clear filter
          </Button>
        ) : null}
      </div>

      {activity.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : activity.isError ? (
        <ErrorPanel error={activity.error} onRetry={() => void activity.refetch()} />
      ) : activity.data?.length ? (
        <ActivityList rows={activity.data} onSelect={setSelected} />
      ) : (
        <p className="text-sm text-ink-2">
          {action ? 'No recorded activity matches this filter.' : 'No activity recorded yet.'}
        </p>
      )}

      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Transaction detail"
        description="The transaction recorded on-chain for this activity entry."
      >
        {selected ? <TransactionDetail row={selected} /> : null}
      </Dialog>
    </div>
  );
}

function ActivityList({ rows, onSelect }: { rows: ActivityRecord[]; onSelect: (row: ActivityRecord) => void }) {
  return (
    <ol className="relative">
      {rows.map((row, index) => (
        <li key={row.id} className="relative flex gap-3 pb-4 last:pb-0">
          {index < rows.length - 1 ? <span className="absolute top-5 bottom-0 left-[5px] w-px bg-line" aria-hidden="true" /> : null}
          <span className="relative mt-1.5 size-2.5 shrink-0 rounded-full border border-line bg-surface" aria-hidden="true">
            {row.tx_hash ? <span className={row.action === 'gno.unmatched' ? 'absolute inset-0.5 rounded-full bg-warning' : 'absolute inset-0.5 rounded-full bg-success'} /> : null}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] leading-5 font-medium text-ink">{activityLabel(row.action)}</p>
            <p className="text-[11.5px] leading-4 text-ink-3">
              <span title={formatDateTime(row.created_at)}>{relativeTime(row.created_at)}</span>
              {row.tx_hash ? (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono" title={row.tx_hash}>
                    {shortId(row.tx_hash, 8)}
                  </span>
                  {row.block_height ? <span className="ml-1">at {row.block_height}</span> : null}
                  <span className="mx-1.5">·</span>
                  <button
                    type="button"
                    onClick={() => onSelect(row)}
                    className="rounded font-medium text-primary hover:text-primary-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    aria-label={`View transaction details for ${activityLabel(row.action)}`}
                  >
                    Details
                  </button>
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

function TransactionDetail({ row }: { row: ActivityRecord }) {
  const unmatched = row.action === 'gno.unmatched';
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[104px_minmax(0,1fr)] items-baseline gap-x-4 gap-y-3 text-[13px] leading-5">
        <dt className="text-ink-2">Action</dt>
        <dd className="font-medium text-ink">{activityLabel(row.action)}</dd>
        <dt className="text-ink-2">Recorded</dt>
        <dd className="text-ink">{formatDateTime(row.created_at)}</dd>
        <dt className="text-ink-2">Transaction</dt>
        <dd className="flex min-w-0 items-center gap-1">
          <Mono className="break-all">{row.tx_hash}</Mono>
          {row.tx_hash ? <CopyButton value={row.tx_hash} label="Copy transaction hash" /> : null}
        </dd>
        <dt className="text-ink-2">Block</dt>
        <dd className="text-ink tabular">{row.block_height ?? '—'}</dd>
        <dt className="text-ink-2">Position</dt>
        <dd className="text-ink tabular">
          {row.tx_index !== undefined && row.tx_index !== null ? `Transaction ${row.tx_index}` : '—'}
          {row.event_index !== undefined && row.event_index !== null ? ` · Event ${row.event_index}` : ''}
        </dd>
        <dt className="text-ink-2">Status</dt>
        <dd>
          <Badge tone={unmatched ? 'warning' : 'success'} dot={false}>
            {unmatched ? 'On-chain · Unmatched' : 'Confirmed in a block'}
          </Badge>
        </dd>
      </dl>

      {row.receipt ? (
        <div>
          <p className="mb-1.5 text-[12px] font-medium text-ink-3">Realm event proof</p>
          <pre className="rounded-md border border-line bg-surface-2 px-3 py-2 font-mono text-[11.5px] leading-5 break-all whitespace-pre-wrap text-ink-2">
            {String(row.receipt)}
          </pre>
        </div>
      ) : null}

      <p className="text-[12px] leading-5 text-ink-3">
        {unmatched
          ? 'Pactora saw this transaction on-chain but could not match it to a signing request. It did not advance this order.'
          : 'A confirmed transaction proves which wallet authorised this action. It does not prove that a delivery, invoice or claim is accurate.'}
      </p>
    </div>
  );
}

function OrderDocuments({
  rows,
  loading,
  error,
  onRetry
}: {
  rows: DocumentRecord[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Documents"
        description="Private files for this order. Access is limited to the owning organisation and authorised viewers of shared records."
      />
      <div className="p-5">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <ErrorPanel error={error} onRetry={onRetry} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-ink-2">
            No documents recorded yet. Evidence attached to deliveries, invoices or issues appears here.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-5 font-medium break-all text-ink">{row.filename}</p>
                  <p className="mt-0.5 text-[11.5px] leading-4 text-ink-3">
                    {formatBytes(row.size)} · {formatDate(row.created_at)} ·{' '}
                    <span className="font-mono" title={row.sha256}>
                      {shortId(row.sha256, 12)}
                    </span>
                  </p>
                  <p className="mt-1 text-[11.5px] text-ink-3">
                    {row.ready ? 'Stored and integrity-checked' : 'Upload did not finish; no file is available.'}
                  </p>
                </div>
                <div className="shrink-0">
                  {row.ready ? (
                    <EvidenceDownload id={row.id} filename={row.filename} />
                  ) : (
                    <Badge tone="warning">Incomplete upload</Badge>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
