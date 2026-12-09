import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { affectedLabel, getDiscrepancy, issueTypeLabels, listDiscrepancies, outcomeLabels } from '@/lib/disputes';
import type { DiscrepancyRow } from '@/lib/disputes';
import { shortId } from '@/lib/format';
import { chainRegistered } from '@/lib/signing';
import type { AffectedRecord, Narrative, RaiseDetails, ResolutionDetails } from '@/lib/signing';
import type { InvoiceRecord, Me, OrderDetail, ReceiptRecord, ReconciliationRecord, Terms } from '@/lib/types';
import type { OrderActor } from '@/lib/order-operations';
import { EvidenceDownload, EvidenceField, useEvidenceDraft } from './evidence';
import { SigningWalletField, useOrganisationSigningWallet, usePrepareSigning } from './prepare-signing';
import { ErrorPanel, FormError, Notice } from './states';
import { Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from './ui';

const settingsClass = 'inline-flex min-h-11 items-center rounded-md text-sm font-medium text-primary hover:text-primary-strong';

const writerRoles = {
  buyer: ['owner', 'admin', 'purchasing', 'finance'],
  supplier: ['owner', 'admin', 'supplier_admin', 'supplier_operator']
} as const;

const operationLabels: Record<string, string> = {
  raise: 'Issue raised',
  respond: 'Response recorded',
  resolve_propose: 'Resolution proposed',
  resolve_accept: 'Resolution accepted',
  resolve_reject: 'Resolution rejected'
};

export function Disputes({ order, actor, me, receipts, invoices, checks }: {
  order: OrderDetail;
  actor?: OrderActor;
  me?: Me;
  receipts: ReceiptRecord[];
  invoices: InvoiceRecord[];
  checks: ReconciliationRecord[];
}) {
  const terms = order.terms?.body;
  const shown = Boolean(terms) && !['DRAFT', 'PENDING_SUPPLIER', 'DECLINED'].includes(order.agreement);
  const rows = useQuery({ queryKey: ['discrepancies', order.id], queryFn: () => listDiscrepancies(order.id), enabled: shown });
  const [entry, setEntry] = useState<'raise' | null>(null);
  const [feedback, setFeedback] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const canRaise = Boolean(actor?.active && terms && (writerRoles[actor.buying ? 'buyer' : 'supplier'] as readonly string[]).includes(actor.org.role));

  return (
    <Card>
      <CardHeader title="Issues and resolutions" description="Each issue keeps its evidence, response and outcome on the order. Nothing is settled until both sides accept the resolution." />
      {!shown || !terms ? <p className="p-5 text-sm text-ink-2">Issues can be raised once the terms are accepted.</p> : (
        <div className="flex flex-col gap-4 p-5">
          {feedback ? <Notice tone="success" live>{feedback}</Notice> : null}
          {canRaise && actor && me ? (
            entry === 'raise'
              ? <RaiseForm order={order} actor={actor} me={me} terms={terms} receipts={receipts} invoices={invoices} checks={checks} onCancel={() => setEntry(null)} />
              : <Button variant="primary" className="self-start" aria-expanded={false} onClick={() => { setEntry('raise'); setFeedback(''); }}>Raise an issue</Button>
          ) : null}
          {rows.isPending ? <p role="status" className="text-sm text-ink-2">Loading issues…</p> : rows.isError ? (
            <ErrorPanel error={rows.error} onRetry={() => void rows.refetch()} />
          ) : rows.data.length ? (
            <ul className="divide-y divide-line">
              {rows.data.map((row) => (
                <DisputeEntry key={row.id} order={order} row={row} actor={actor} me={me} receipts={receipts} invoices={invoices}
                  open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} onFeedback={setFeedback} />
              ))}
            </ul>
          ) : <p className="text-sm text-ink-2">No issues have been raised against this order.</p>}
        </div>
      )}
    </Card>
  );
}

function describe(receipts: ReceiptRecord[], invoices: InvoiceRecord[]) {
  return (id: string, prefix: string) => {
    const receipt = receipts.find((row) => row.id === id);
    if (receipt) return `${prefix} ${receipt.body.reference}`;
    const invoice = invoices.find((row) => row.id === id);
    if (invoice) return `Invoice ${invoice.body.number} v${invoice.version}`;
    return `${prefix} ${shortId(id)}`;
  };
}

function status(row: DiscrepancyRow) {
  if (row.resolved) return { tone: 'success' as const, label: 'Resolved' };
  if (row.pending_resolution) return { tone: 'warning' as const, label: 'Awaiting decision' };
  if (row.responded) return { tone: 'warning' as const, label: 'Awaiting resolution' };
  return { tone: 'neutral' as const, label: 'Awaiting response' };
}

function DisputeEntry({ order, row, actor, me, receipts, invoices, open, onToggle, onFeedback }: {
  order: OrderDetail; row: DiscrepancyRow; actor?: OrderActor; me?: Me; receipts: ReceiptRecord[]; invoices: InvoiceRecord[];
  open: boolean; onToggle: () => void; onFeedback: (text: string) => void;
}) {
  const badge = status(row);
  const detail = useQuery({
    queryKey: ['discrepancy', order.id, row.id],
    queryFn: () => getDiscrepancy(order.id, row.id),
    enabled: open,
    staleTime: 0
  });
  const label = describe(receipts, invoices);
  const mine = actor?.org.id === row.last_org;
  const issueEvidence = row.body.evidence ?? [];
  const proposalEvent = [...(detail.data?.timeline ?? [])].reverse().find((event) => event.operation === 'resolve_propose');
  const proposalOrg = proposalEvent?.org_id;
  const canRespond = Boolean(actor?.active && !row.resolved && !row.responded && !mine);
  const canPropose = Boolean(actor?.active && !row.resolved && row.responded && !row.pending_resolution);
  // The server requires the deciding organisation and wallet to differ from the proposal's, not the last responder.
  const canDecide = Boolean(actor?.active && !row.resolved && row.pending_resolution && proposalOrg && proposalOrg !== actor.org.id);
  const waitingMine = row.pending_resolution ? proposalOrg === actor?.org.id : mine;

  return (
    <li className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium wrap-anywhere text-ink">{row.body.summary}</p>
          <p className="mt-1 text-xs wrap-anywhere text-ink-2">
            {issueTypeLabels[row.body.type] ?? row.body.type} · {affectedLabel(row.body, label)}
            {row.reconciliation_id ? ' · from an invoice check' : ''}
          </p>
        </div>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" aria-expanded={open} onClick={onToggle}>{open ? 'Hide issue' : 'View issue'}</Button>
      </div>
      {open ? detail.isPending ? <p role="status" className="text-sm text-ink-2">Loading issue…</p> : detail.isError ? (
        <ErrorPanel error={detail.error} onRetry={() => void detail.refetch()} />
      ) : (
        <div className="flex flex-col gap-4 rounded-md border border-line bg-canvas p-4">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-2">
            <div><dt>Opened by</dt><dd className="text-ink">{row.opened_by === actor?.org.id ? 'Your organisation' : 'The other party'}</dd></div>
            {row.body.issueKeys?.length ? <div><dt>Linked check items</dt><dd className="tabular text-ink">{row.body.issueKeys.length}</dd></div> : null}
          </dl>
          {(row.body.evidence ?? []).length ? <div className="flex flex-wrap gap-2">
            {issueEvidence.map((file, index) => <EvidenceDownload key={file.documentId} id={file.documentId} label={`Download issue evidence${index ? ` ${index + 1}` : ''}`} />)}
          </div> : null}
          {detail.data.timeline.length ? (
            <ol className="divide-y divide-line border-t border-line">
              {detail.data.timeline.map((event, index) => (
                <li key={`${event.operation}-${event.tx_hash ?? index}`} className="flex min-w-0 flex-col gap-2 py-3 text-[13px] first:pt-3 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-ink">{operationLabels[event.operation] ?? event.operation}</p>
                    <p className="text-xs text-ink-2">
                      {event.org_id === actor?.org.id ? 'Your organisation' : 'The other party'}
                      {event.tx_hash ? ` · ${shortId(event.tx_hash)}` : ''}
                    </p>
                  </div>
                  {event.body?.summary ? <p className="wrap-anywhere whitespace-pre-line text-ink-2">{event.body.summary}</p> : null}
                  {event.body?.outcome ? <p className="wrap-anywhere text-ink-2">
                    {outcomeLabels[event.body.outcome] ?? event.body.outcome}
                    {event.body.extent ? ` · ${event.body.extent === 'final' ? 'final' : 'partial'} resolution` : ''}
                  </p> : null}
                  {(event.body?.evidence ?? []).length ? <div className="flex flex-wrap gap-2">
                    {(event.body?.evidence ?? []).map((file, fileIndex) => <EvidenceDownload key={file.documentId} id={file.documentId} label={`Download response evidence${fileIndex ? ` ${fileIndex + 1}` : ''}`} />)}
                  </div> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {canRespond && actor && me ? <RespondForm order={order} actor={actor} me={me} caseId={row.id} onFeedback={onFeedback} /> : null}
          {canPropose && actor && me ? <ResolutionForm order={order} actor={actor} me={me} caseId={row.id} onFeedback={onFeedback} /> : null}
          {canDecide && actor && me ? <Decision order={order} actor={actor} me={me} caseId={row.id} onFeedback={onFeedback} /> : null}
          {!row.resolved && !canRespond && !canPropose && !canDecide ? (
            <p className="text-[13px] text-ink-2">{waitingMine ? 'Waiting for the other party to act on this issue.' : 'View only: your role cannot act on this issue.'}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function WalletNotice() {
  return <Notice tone="neutral" title="Set up your signing wallet first"><Link to="/app/settings" className={settingsClass}>Open Settings</Link></Notice>;
}

function RaiseForm({ order, actor, me, terms, receipts, invoices, checks, onCancel }: {
  order: OrderDetail; actor: OrderActor; me: Me; terms: Terms;
  receipts: ReceiptRecord[]; invoices: InvoiceRecord[]; checks: ReconciliationRecord[]; onCancel: () => void;
}) {
  const wallet = useOrganisationSigningWallet(me.wallets, actor.org);
  const request = usePrepareSigning();
  const evidence = useEvidenceDraft(order.id, actor.org.id);
  const usable = checks.filter((row) => row.result.issues.length);
  const [type, setType] = useState<RaiseDetails['type']>('quantity');
  const [affected, setAffected] = useState('');
  const [checkId, setCheckId] = useState('');
  const [issueKeys, setIssueKeys] = useState<string[]>([]);
  const [summary, setSummary] = useState('');
  const [invalid, setInvalid] = useState('');
  const busy = request.busy;

  const invoiceOption = (invoice: InvoiceRecord) => ({ value: `invoice:${invoice.id}`, label: `Invoice ${invoice.body.number} v${invoice.version}` });
  const optionGroups = [
    { label: 'Order lines', options: terms.lines.map((line) => ({ value: `order:${line.sku}`, label: `Order line ${line.sku}` })) },
    { label: 'Receiving reports', options: receipts.map((receipt) => ({ value: `receipt:${receipt.id}`, label: `Receiving report ${receipt.body.reference}` })) },
    { label: 'Current invoices', options: invoices.filter((invoice) => invoice.current).map(invoiceOption) },
    { label: 'Previous invoice versions', options: invoices.filter((invoice) => !invoice.current).map(invoiceOption) }
  ].filter(({ options }) => options.length);
  const selected = affected || optionGroups[0]?.options[0]?.value || '';
  const check = usable.find((row) => row.id === checkId);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!summary.trim()) { setInvalid('Describe the issue and what should change.'); return; }
    if (!selected) { setInvalid('Choose the record this issue is about.'); return; }
    if (!wallet.address) { setInvalid('Choose the wallet that will sign this issue.'); return; }
    setInvalid('');
    const [kind, ...rest] = selected.split(':');
    const id = rest.join(':');
    const record: AffectedRecord = kind === 'order' ? { type: 'order', sku: id }
      : kind === 'receipt' ? { type: 'receipt', id }
        : { type: 'invoice', id };
    try {
      const document = await evidence.save();
      await request.prepare({ scope: 'order', orderId: order.id, input: {
        kind: 'raise', orgId: actor.org.id, revision: order.revision, wallet: wallet.address,
        details: {
          type, summary: summary.trim(), documents: document ? [document] : [], affected: record,
          ...(check ? { reconciliationId: check.id, issueKeys } : {})
        }
      } });
    } catch (failure) { setInvalid(errorMessage(failure)); }
  };

  if (!wallet.address || !chainRegistered(actor.org)) return <WalletNotice />;

  return (
    <form onSubmit={submit} className="min-w-0 rounded-md border border-line bg-canvas p-4">
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Raise an issue</legend>
        <FormError>{invalid || request.error}</FormError>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Issue type">
            <Select name="type" value={type} onChange={(event) => setType(event.target.value as RaiseDetails['type'])}>
              {Object.entries(issueTypeLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </Select>
          </Field>
          <Field label="About">
            <Select name="affected" value={selected} onChange={(event) => setAffected(event.target.value)}>
              {optionGroups.map(({ label, options }) => (
                <optgroup key={label} label={label}>
                  {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
        </div>
        {usable.length ? <Field label="Related invoice check" optional hint="Links the issue to a recorded comparison.">
          <Select name="check" value={checkId} onChange={(event) => {
            const next = event.target.value;
            setCheckId(next);
            const row = usable.find((entry) => entry.id === next);
            setIssueKeys(row ? row.result.issues.map((issue) => issue.key) : []);
            if (row && !affected) setAffected(`invoice:${row.invoice_id}`);
          }}>
            <option value="">No check</option>
            {usable.map((row) => <option key={row.id} value={row.id}>
              {`Check of ${row.invoice_id.slice(0, 8)} · ${row.result.issues.length} ${row.result.issues.length === 1 ? 'difference' : 'differences'}`}
            </option>)}
          </Select>
        </Field> : null}
        {check ? <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="text-[13px] font-medium text-ink">Check items to cite</legend>
          {check.result.issues.map((issue) => (
            <label key={issue.key} className="flex min-h-11 items-center gap-2 text-[13px] text-ink sm:min-h-9">
              <input type="checkbox" className="size-4 accent-primary" checked={issueKeys.includes(issue.key)}
                onChange={(event) => setIssueKeys((all) => event.target.checked ? [...all, issue.key] : all.filter((key) => key !== issue.key))} />
              <span className="wrap-anywhere">{issue.type} · {issue.key.slice(issue.type.length + 1)}</span>
            </label>
          ))}
        </fieldset> : null}
        <Field label="What is wrong" hint="State the facts the other party needs to answer.">
          <Textarea name="summary" value={summary} rows={3} maxLength={4000} onChange={(event) => setSummary(event.target.value)} />
        </Field>
        <EvidenceField label="Issue evidence" evidence={evidence} disabled={busy} />
        <div className="max-w-sm"><SigningWalletField {...wallet} disabled={busy} /></div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" loading={busy}>Review issue for signing</Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}

function RespondForm({ order, actor, me, caseId, onFeedback }: {
  order: OrderDetail; actor: OrderActor; me: Me; caseId: string; onFeedback: (text: string) => void;
}) {
  const wallet = useOrganisationSigningWallet(me.wallets, actor.org);
  const request = usePrepareSigning();
  const evidence = useEvidenceDraft(order.id, actor.org.id);
  const [summary, setSummary] = useState('');
  const [invalid, setInvalid] = useState('');
  const busy = request.busy;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!summary.trim()) { setInvalid('Write your response before continuing.'); return; }
    setInvalid('');
    const details: Narrative = { summary: summary.trim() };
    try {
      const document = await evidence.save();
      await request.prepare({ scope: 'order', orderId: order.id, input: {
        kind: 'respond', orgId: actor.org.id, revision: order.revision, wallet: wallet.address, caseId,
        details: { ...details, documents: document ? [document] : [] }
      } });
      onFeedback('');
    } catch (failure) { setInvalid(errorMessage(failure)); }
  };

  if (!wallet.address || !chainRegistered(actor.org)) return <WalletNotice />;

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-3 border-t border-line pt-3">
      <FormError>{invalid || request.error}</FormError>
      <Field label="Your response">
        <Textarea name="summary" value={summary} rows={3} maxLength={4000} onChange={(event) => setSummary(event.target.value)} />
      </Field>
      <EvidenceField label="Response evidence" evidence={evidence} disabled={busy} />
      <div className="max-w-sm"><SigningWalletField {...wallet} disabled={busy} /></div>
      <Button type="submit" variant="primary" loading={busy} className="self-start">Review response for signing</Button>
    </form>
  );
}

function ResolutionForm({ order, actor, me, caseId, onFeedback }: {
  order: OrderDetail; actor: OrderActor; me: Me; caseId: string; onFeedback: (text: string) => void;
}) {
  const wallet = useOrganisationSigningWallet(me.wallets, actor.org);
  const request = usePrepareSigning();
  const evidence = useEvidenceDraft(order.id, actor.org.id);
  const [outcome, setOutcome] = useState<ResolutionDetails['outcome']>('replace');
  const [extent, setExtent] = useState<ResolutionDetails['extent']>('final');
  const [reference, setReference] = useState('');
  const [summary, setSummary] = useState('');
  const [invalid, setInvalid] = useState('');
  const busy = request.busy;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!summary.trim()) { setInvalid('Describe the proposed outcome.'); return; }
    setInvalid('');
    try {
      const document = await evidence.save();
      await request.prepare({ scope: 'order', orderId: order.id, input: {
        kind: 'resolve_propose', orgId: actor.org.id, revision: order.revision, wallet: wallet.address, caseId,
        details: {
          summary: summary.trim(), documents: document ? [document] : [], outcome, extent,
          ...(reference.trim() ? { reference: reference.trim() } : {})
        }
      } });
      onFeedback('');
    } catch (failure) { setInvalid(errorMessage(failure)); }
  };

  if (!wallet.address || !chainRegistered(actor.org)) return <WalletNotice />;

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-3 border-t border-line pt-3">
      <FormError>{invalid || request.error}</FormError>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Outcome">
          <Select name="outcome" value={outcome} onChange={(event) => setOutcome(event.target.value as ResolutionDetails['outcome'])}>
            {Object.entries(outcomeLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </Select>
        </Field>
        <Field label="Scope" hint="A partial resolution keeps the issue open for a later step.">
          <Select name="extent" value={extent} onChange={(event) => setExtent(event.target.value as ResolutionDetails['extent'])}>
            <option value="final">Final resolution</option>
            <option value="partial">Partial step</option>
          </Select>
        </Field>
      </div>
      <Field label="Reference" optional hint="For example a credit note or replacement delivery number.">
        <Input name="reference" value={reference} maxLength={100} onChange={(event) => setReference(event.target.value)} />
      </Field>
      <Field label="Proposed resolution">
        <Textarea name="summary" value={summary} rows={3} maxLength={4000} onChange={(event) => setSummary(event.target.value)} />
      </Field>
      <EvidenceField label="Resolution evidence" evidence={evidence} disabled={busy} />
      <div className="max-w-sm"><SigningWalletField {...wallet} disabled={busy} /></div>
      <Button type="submit" variant="primary" loading={busy} className="self-start">Review resolution for signing</Button>
    </form>
  );
}

function Decision({ order, actor, me, caseId, onFeedback }: {
  order: OrderDetail; actor: OrderActor; me: Me; caseId: string; onFeedback: (text: string) => void;
}) {
  const wallet = useOrganisationSigningWallet(me.wallets, actor.org);
  const request = usePrepareSigning();
  const [invalid, setInvalid] = useState('');
  if (!wallet.address || !chainRegistered(actor.org)) return <WalletNotice />;
  const decide = (kind: 'resolve_accept' | 'resolve_reject') => {
    setInvalid('');
    request.prepare({ scope: 'order', orderId: order.id, input: {
      kind, orgId: actor.org.id, revision: order.revision, wallet: wallet.address, caseId
    } }).then(() => onFeedback('')).catch((failure: unknown) => setInvalid(errorMessage(failure)));
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <FormError>{invalid || request.error}</FormError>
      <div className="max-w-sm"><SigningWalletField {...wallet} disabled={request.busy} /></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={request.busy} onClick={() => void decide('resolve_accept')}>Review accepting resolution</Button>
        <Button variant="danger" disabled={request.busy} onClick={() => void decide('resolve_reject')}>Review rejecting resolution</Button>
      </div>
    </div>
  );
}
