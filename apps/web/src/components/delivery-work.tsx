import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { formatDate, formatQuantity } from '@/lib/format';
import { listShipments, quantityInput, recordShipment } from '@/lib/order-operations';
import type { OrderActor } from '@/lib/order-operations';
import { chainRegistered } from '@/lib/signing';
import type { Me, OrderDetail, Organization, ReceiptLine, ReceiptRecord, Terms } from '@/lib/types';
import { EvidenceDownload, EvidenceField, useEvidenceDraft } from './evidence';
import { SigningWalletField, useOrganisationSigningWallet, usePrepareSigning } from './prepare-signing';
import { ErrorPanel, FormError, Notice } from './states';
import { Badge, Button, Card, CardHeader, Field, Input, Textarea } from './ui';

const quantities = ['delivered', 'accepted', 'damaged', 'rejected'] as const;
const quantityLabels = { delivered: 'Delivered', accepted: 'Accepted', damaged: 'Damaged', rejected: 'Rejected' };
const settingsClass = 'inline-flex min-h-11 items-center rounded-md text-sm font-medium text-primary hover:text-primary-strong';

export function DeliveryWork({ order, actor, me, receipts, loading, error, onRetry }: {
  order: OrderDetail; actor?: OrderActor; me?: Me; receipts: ReceiptRecord[]; loading: boolean; error: unknown; onRetry: () => void;
}) {
  const terms = order.terms?.body;
  const shown = Boolean(terms) && !['DRAFT', 'PENDING_SUPPLIER', 'DECLINED'].includes(order.agreement);
  const shipments = useQuery({ queryKey: ['shipments', order.id], queryFn: () => listShipments(order.id), enabled: shown });
  const [entry, setEntry] = useState<'receipt' | 'shipment' | null>(null);
  const [feedback, setFeedback] = useState('');
  const role = actor?.org.role;
  const manager = role === 'owner' || role === 'admin';
  const receiving = Boolean(actor?.active && actor.buying && (manager || role === 'receiver') && me);
  const supplier = Boolean(actor?.active && !actor.buying && (manager || role === 'supplier_admin' || role === 'supplier_operator'));

  return (
    <Card>
      <CardHeader title="Deliveries" description="Track expected shipments and confirmed receiving reports. Shipment notices do not count as received goods." />
      {!shown || !terms ? <p className="p-5 text-sm text-ink-2">Delivery records appear after the terms are accepted.</p> : (
        <div className="flex flex-col gap-5 p-5">
          {feedback ? <Notice tone="success" live>{feedback}</Notice> : null}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Shipment notices</h3>
              {supplier ? <Button onClick={() => setEntry(entry === 'shipment' ? null : 'shipment')} aria-expanded={entry === 'shipment'}>{entry === 'shipment' ? 'Close shipment form' : 'Add shipment notice'}</Button> : null}
            </div>
            {entry === 'shipment' && supplier && actor ? <ShipmentForm orderId={order.id} orgId={actor.org.id} onSaved={() => { setEntry(null); setFeedback('Shipment notice saved. Receiving quantities are unchanged.'); }} /> : null}
            {shipments.isPending ? <p role="status" className="text-sm text-ink-2">Loading shipments…</p> : shipments.isError ? (
              <ErrorPanel error={shipments.error} onRetry={() => void shipments.refetch()} />
            ) : shipments.data.length ? <ul className="divide-y divide-line">{shipments.data.map((shipment) => (
              <li key={shipment.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                <p className="min-w-0 text-[13px] font-medium wrap-anywhere text-ink">{shipment.reference}</p>
                <p className="text-xs text-ink-2">Expected {formatDate(shipment.expectedOn)}</p>
                {shipment.notes ? <p className="w-full text-[13px] wrap-anywhere whitespace-pre-line text-ink-2">{shipment.notes}</p> : null}
              </li>
            ))}</ul> : <p className="text-sm text-ink-2">No shipment notices yet.</p>}
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Receiving reports</h3>
              {receiving ? <Button variant="primary" aria-expanded={entry === 'receipt'} onClick={() => setEntry(entry === 'receipt' ? null : 'receipt')}>{entry === 'receipt' ? 'Close receiving form' : 'Record delivery'}</Button> : null}
            </div>
            {entry === 'receipt' && receiving && actor && me ? <ReceiptForm order={order} org={actor.org} me={me} terms={terms} receipts={receipts} /> : null}
            {loading ? <p role="status" className="text-sm text-ink-2">Loading receiving reports…</p> : error ? (
              <ErrorPanel error={error} onRetry={onRetry} />
            ) : receipts.length ? (
              <ul className="divide-y divide-line">
                {receipts.map((receipt) => (
                  <li key={receipt.id} className="flex min-w-0 flex-col gap-3 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium wrap-anywhere text-ink">{receipt.body.reference}</p>
                        <p className="text-xs text-ink-2">{formatDate(receipt.body.date)}</p>
                      </div>
                      {receipt.contest_id ? <Badge tone="danger">Contested</Badge> : receipt.acknowledged_by ? <Badge tone="success">Acknowledged</Badge> : <Badge tone="warning">Awaiting acknowledgement</Badge>}
                    </div>
                    <dl className="divide-y divide-line rounded-md border border-line bg-canvas px-3">
                      {receipt.body.lines.map((line) => (
                        <div key={line.sku} className="grid gap-1 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_2fr]">
                          <dt className="min-w-0 font-mono text-xs break-all text-ink-2" translate="no">{line.sku}</dt>
                          <dd className="flex flex-wrap gap-x-3 gap-y-1 tabular text-ink-2">
                            <span>{formatQuantity(line.delivered)} {line.unit} delivered</span>
                            <span className="font-medium text-ink">{formatQuantity(line.accepted)} accepted</span>
                            {line.damaged !== '0' ? <span>{formatQuantity(line.damaged)} damaged</span> : null}
                            {line.rejected !== '0' ? <span>{formatQuantity(line.rejected)} rejected</span> : null}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {receipt.body.notes ? <p className="text-[13px] wrap-anywhere whitespace-pre-line text-ink-2">{receipt.body.notes}</p> : null}
                    {(receipt.body.documents ?? []).map((id, index) => <EvidenceDownload key={id} id={id} label={`Download delivery evidence${index ? ` ${index + 1}` : ''}`} />)}
                    {supplier && actor && me && !receipt.acknowledged_by && !receipt.contest_id ? <ReceiptDecision order={order} receipt={receipt} actor={actor} me={me} /> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-2">No receiving reports have been confirmed.</p>}
          </div>
        </div>
      )}
    </Card>
  );
}

function ShipmentForm({ orderId, orgId, onSaved }: { orderId: string; orgId: string; onSaved: () => void }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const reference = String(form.get('reference')).trim();
    if (!reference) { setError('Enter a shipment reference.'); return; }
    setBusy(true); setError('');
    try {
      await recordShipment(orderId, orgId, { reference, expectedOn: String(form.get('expectedOn')), notes: String(form.get('notes')).trim() || undefined });
      for (const key of ['shipments', 'activity']) void client.invalidateQueries({ queryKey: [key, orderId] });
      onSaved();
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="rounded-md border border-line bg-canvas p-4">
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">New shipment notice</legend>
        <FormError>{error}</FormError>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Shipment reference"><Input name="reference" required maxLength={120} /></Field>
          <Field label="Expected arrival"><Input type="date" name="expectedOn" required /></Field>
        </div>
        <Field label="Shipment notes" optional><Textarea name="notes" maxLength={2000} rows={2} /></Field>
        <Button type="submit" variant="primary" loading={busy} className="sm:self-start">Save shipment notice</Button>
      </fieldset>
    </form>
  );
}

function ReceiptForm({ order, org, me, terms, receipts }: { order: OrderDetail; org: Organization; me: Me; terms: Terms; receipts: ReceiptRecord[] }) {
  const orgId = org.id;
  const wallet = useOrganisationSigningWallet(me.wallets, org);
  const request = usePrepareSigning();
  const evidence = useEvidenceDraft(order.id, orgId);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  const busy = building || request.busy;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const reference = String(form.get('reference')).trim();
    const lines: ReceiptLine[] = [];
    const errors: Record<string, string> = Object.create(null);
    for (const [index, term] of terms.lines.entries()) {
      const raw = quantities.map((field) => String(form.get(`${index}-${field}`)).trim());
      if (raw.every((value) => !value)) continue;
      const [delivered, accepted, damaged, rejected] = raw.map((value) => quantityInput(value || '0'));
      if (!delivered || !accepted || !damaged || !rejected || delivered === '0') {
        errors[term.sku] = 'Enter a positive delivered quantity and valid amounts with up to 3 decimal places.';
      } else if (BigInt(delivered) !== BigInt(accepted) + BigInt(damaged) + BigInt(rejected)) {
        errors[term.sku] = 'Accepted, damaged and rejected quantities must add up to delivered.';
      } else lines.push({ sku: term.sku, unit: term.unit, delivered, accepted, damaged, rejected });
    }
    setInvalid(errors);
    if (!reference || Object.keys(errors).length || !lines.length) {
      setError(!reference ? 'Enter a delivery reference.' : Object.keys(errors).length ? 'Correct the quantity breakdown below.' : 'Enter quantities for at least one line.');
      return;
    }
    setBuilding(true); setError('');
    try {
      const document = await evidence.save();
      await request.prepare({ scope: 'order', orderId: order.id, input: {
        kind: 'receive', orgId, revision: order.revision, wallet: wallet.address,
        report: { reference, date: String(form.get('date')), notes: String(form.get('notes')).trim() || undefined, lines, documents: document ? [document] : [] }
      } });
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBuilding(false); }
  };

  if (!wallet.address || !chainRegistered(org)) return <Notice tone="neutral" title="Set up your signing wallet first"><Link to="/app/settings" className={settingsClass}>Open Settings</Link></Notice>;

  return (
    <form onSubmit={submit} className="min-w-0 rounded-md border border-line bg-canvas p-4">
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Record a receiving report</legend>
        <FormError>{error || request.error}</FormError>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Delivery reference"><Input name="reference" required maxLength={120} /></Field>
          <Field label="Delivery date"><Input type="date" name="date" required /></Field>
        </div>
        <p className="text-[13px] leading-5 text-ink-2">Enter only the lines delivered this time. Leave other lines blank. Only accepted quantities count towards fulfilment.</p>
        {terms.lines.map((term, index) => {
          const already = receipts.reduce((sum, receipt) => sum + BigInt(receipt.body.lines.find((line) => line.sku === term.sku)?.accepted ?? '0'), 0n);
          return (
            <fieldset key={term.sku} className="min-w-0 border-t border-line pt-3">
              <legend className="max-w-full pr-2 text-[13px] font-medium wrap-anywhere text-ink">{term.sku} — {term.description}</legend>
              <p className="mb-3 text-xs text-ink-2">Ordered {formatQuantity(term.quantity)} {term.unit}. Previously accepted {formatQuantity(String(already))}.</p>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {quantities.map((field) => <Field key={field} label={quantityLabels[field]}>
                  <Input name={`${index}-${field}`} inputMode="decimal" spellCheck={false} autoComplete="off" maxLength={19} className="tabular" />
                </Field>)}
              </div>
              <FormError className="mt-3">{Object.hasOwn(invalid, term.sku) ? invalid[term.sku] : ''}</FormError>
            </fieldset>
          );
        })}
        <Field label="Receiving notes" optional><Textarea name="notes" maxLength={2000} rows={2} /></Field>
        <EvidenceField label="Delivery evidence" evidence={evidence} disabled={busy} />
        <div className="max-w-sm"><SigningWalletField {...wallet} disabled={busy} /></div>
        <Button type="submit" variant="primary" loading={busy} className="sm:self-start">Review receipt for signing</Button>
      </fieldset>
    </form>
  );
}

function ReceiptDecision({ order, receipt, actor, me }: { order: OrderDetail; receipt: ReceiptRecord; actor: OrderActor; me: Me }) {
  const wallet = useOrganisationSigningWallet(me.wallets, actor.org);
  const request = usePrepareSigning();
  const [contest, setContest] = useState(false);
  const [summary, setSummary] = useState('');
  if (!wallet.address || !chainRegistered(actor.org)) return <Link to="/app/settings" className={settingsClass}>Set up signing to respond</Link>;
  const respond = (kind: 'ack_receipt' | 'contest_receipt') => request.prepare({ scope: 'order', orderId: order.id, input: {
    orgId: actor.org.id, revision: order.revision, wallet: wallet.address, receiptId: receipt.id,
    ...(kind === 'contest_receipt' ? { kind, details: { summary: summary.trim() } } : { kind })
  } });
  return (
    <div className="flex flex-col gap-3">
      <FormError>{request.error}</FormError>
      <div className="max-w-sm"><SigningWalletField {...wallet} disabled={request.busy} /></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={request.busy} onClick={() => void respond('ack_receipt')}>Review acknowledgement</Button>
        <Button variant="secondary" disabled={request.busy} onClick={() => setContest(!contest)} aria-expanded={contest}>{contest ? 'Close contest form' : 'Contest receipt'}</Button>
      </div>
      {contest ? <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-4">
        <Field label="Reason for contesting" hint="If confirmed, this opens a discrepancy and the receipt can no longer be acknowledged.">
          <Textarea name="contest-reason" value={summary} rows={2} maxLength={4000} disabled={request.busy} onChange={(event) => setSummary(event.target.value)} />
        </Field>
        <Button variant="danger" disabled={!summary.trim()} loading={request.busy} className="sm:self-start" onClick={() => void respond('contest_receipt')}>Review contest for signing</Button>
      </div> : null}
    </div>
  );
}
