import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { currencies, currencyDigits, formatDate, formatDateTime, formatMoney, formatQuantity } from '@/lib/format';
import { decimalValue, invoiceCheckCsv, moneyInput, moneyValue, quantityInput, reviewInvoiceCheck, runInvoiceCheck, saveInvoice } from '@/lib/order-operations';
import type { OrderActor } from '@/lib/order-operations';
import type { ComparisonIssue, InvoiceBody, InvoiceLine, InvoiceRecord, OrderDetail, ReceiptRecord, ReconciliationRecord, Terms } from '@/lib/types';
import { EvidenceDownload, EvidenceField, useEvidenceDraft } from './evidence';
import { ErrorPanel, FormError, Notice } from './states';
import { ReconciliationBadge } from './status';
import { Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from './ui';

type Resource<T> = { rows: T[]; loading: boolean; error: unknown; retry: () => void };
type InvoiceEdit = 'new' | InvoiceRecord;

export function InvoiceWork({ order, actor, receipts, invoices, checks }: {
  order: OrderDetail; actor?: OrderActor; receipts: ReceiptRecord[]; invoices: Resource<InvoiceRecord>; checks: Resource<ReconciliationRecord>;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<InvoiceEdit | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const terms = order.terms?.body;
  const shown = Boolean(terms) && !['DRAFT', 'PENDING_SUPPLIER', 'DECLINED'].includes(order.agreement);
  const canWrite = actor?.buying && actor.active && ['owner', 'admin', 'finance', 'purchasing'].includes(actor.org.role);

  const refresh = () => {
    for (const key of ['invoices', 'reconciliations', 'activity']) void client.invalidateQueries({ queryKey: [key, order.id] });
    if (actor) void client.invalidateQueries({ queryKey: ['order', actor.org.id, order.id] });
  };

  const check = async (id: string, action: 'run' | 'review') => {
    if (!actor || busy) return;
    setBusy(id); setError(''); setFeedback('');
    try {
      if (action === 'run') {
        const result = await runInvoiceCheck(order.id, actor.org.id, id);
        setExpanded(result.id);
        setFeedback('Invoice check saved. Review the result below.');
      } else {
        await reviewInvoiceCheck(order.id, actor.org.id, id);
        setFeedback('Check marked reviewed. This does not approve the invoice for payment.');
      }
      refresh();
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(null); }
  };

  const sourceName = (id: string) => {
    const receipt = receipts.find((row) => row.id === id);
    const invoice = invoices.rows.find((row) => row.id === id);
    const version = order.versions.find((row) => row.id === id)?.version ?? (id === order.terms?.id ? order.terms.version : undefined);
    if (receipt) return `Receipt ${receipt.body.reference}`;
    if (invoice) return `Invoice ${invoice.body.number} v${invoice.version}`;
    if (version !== undefined) return `Order terms v${version}`;
    if (id === 'supplier-scope') return 'Same supplier and invoice reference on another order';
    return `Record ${id}`;
  };

  return (
    <>
      <Card>
        <CardHeader title="Invoices" description="Record the supplier’s invoice as written. Corrections create a new version and preserve the original." />
        {!shown || !terms ? <p className="p-5 text-sm text-ink-2">Invoices can be recorded after the terms are accepted.</p> : (
          <div className="flex flex-col gap-4 p-5">
            {canWrite && !editing ? <Button variant="primary" className="self-start" onClick={() => { setEditing('new'); setFeedback(''); }}>Record invoice</Button> : null}
            {editing && canWrite && actor ? (
              <InvoiceForm key={editing === 'new' ? 'new' : editing.id} orderId={order.id} orgId={actor.org.id} terms={terms} existing={editing === 'new' ? undefined : editing}
                onCancel={() => setEditing(null)} onSaved={(version) => { setEditing(null); setFeedback(`Invoice version ${version} saved.`); refresh(); }} />
            ) : null}
            {invoices.loading ? <p role="status" className="text-sm text-ink-2">Loading invoices…</p> : invoices.error ? (
              <ErrorPanel error={invoices.error} onRetry={invoices.retry} />
            ) : invoices.rows.length ? <ul className="divide-y divide-line">{invoices.rows.map((invoice) => (
              <li key={invoice.id} className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium wrap-anywhere text-ink">{invoice.body.number} <span className="text-xs text-ink-2">v{invoice.version}</span></p>
                    <p className="mt-1 text-xs text-ink-2">{formatDate(invoice.body.date)} · {invoice.body.currency}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium tabular text-ink">{formatMoney(invoice.body.totalMinor, invoice.body.currency)}</span>
                    <Badge tone={invoice.current ? 'neutral' : 'warning'}>{invoice.current ? 'Current' : 'Superseded'}</Badge>
                  </div>
                </div>
                {invoice.revision_reason ? <p className="text-xs wrap-anywhere text-ink-2">Correction: {invoice.revision_reason}</p> : null}
                <details className="rounded-md border border-line bg-canvas px-3">
                  <summary className="min-h-11 cursor-pointer py-3 text-[13px] font-medium text-ink">Invoice lines and totals</summary>
                  <ul className="divide-y divide-line border-t border-line">
                    {invoice.body.lines.map((line, index) => <li key={index} className="flex flex-wrap justify-between gap-2 py-2 text-[13px]">
                      <span className="min-w-0 wrap-anywhere text-ink-2"><strong className="font-medium text-ink">{line.sku}</strong>{line.orderSku ? ` → ${line.orderSku}` : ''} · {formatQuantity(line.quantity)} {line.unit} × {formatMoney(line.unitPriceMinor, invoice.body.currency)}</span>
                      <span className="tabular text-ink">{formatMoney(line.lineTotalMinor, invoice.body.currency)}</span>
                    </li>)}
                  </ul>
                  <dl className="flex flex-wrap gap-3 border-t border-line py-3 text-xs text-ink-2">
                    <div><dt>Subtotal</dt><dd className="tabular text-ink">{formatMoney(invoice.body.subtotalMinor, invoice.body.currency)}</dd></div>
                    <div><dt>Tax</dt><dd className="tabular text-ink">{formatMoney(invoice.body.taxMinor, invoice.body.currency)}</dd></div>
                    <div><dt>Fees</dt><dd className="tabular text-ink">{formatMoney(invoice.body.feeMinor, invoice.body.currency)}</dd></div>
                  </dl>
                </details>
                <div className="flex flex-wrap items-start gap-2">
                  {invoice.body.documentId ? <EvidenceDownload id={invoice.body.documentId} label="Download invoice document" /> : null}
                  {canWrite && invoice.current && !editing ? <>
                    <Button variant="secondary" disabled={Boolean(busy)} onClick={() => { setEditing(invoice); setFeedback(''); }}>Record correction</Button>
                    <Button variant="primary" loading={busy === invoice.id} disabled={Boolean(busy)} onClick={() => void check(invoice.id, 'run')}>Run invoice check</Button>
                  </> : null}
                </div>
              </li>
            ))}</ul> : <p className="text-sm text-ink-2">No invoice has been recorded.</p>}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Invoice checks" description="Compare the invoice against the accepted terms and confirmed receiving reports. Review records the comparison, not a payment approval." />
        <div className="flex flex-col gap-4 p-5">
          <FormError>{error}</FormError>
          {feedback ? <Notice tone="success" live>{feedback}</Notice> : null}
          {!shown ? <p className="text-sm text-ink-2">Checks are available for an accepted purchase order.</p> : checks.loading ? (
            <p role="status" className="text-sm text-ink-2">Loading invoice checks…</p>
          ) : checks.error ? <ErrorPanel error={checks.error} onRetry={checks.retry} /> : !checks.rows.length ? (
            <p className="text-sm text-ink-2">No checks yet. Run a check from a current invoice above.</p>
          ) : (
            <ul className="divide-y divide-line">{[...checks.rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).map((row) => {
              const invoice = invoices.rows.find((entry) => entry.id === row.invoice_id);
              const currency = invoice?.body.currency;
              const oldBasis = Boolean(invoice && !invoice.current) || row.terms_id !== order.terms?.id || row.receipt_ids.length !== receipts.length;
              const showDetails = expanded === row.id;
              return (
                <li key={row.id} className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium wrap-anywhere text-ink">{sourceName(row.invoice_id)}</p>
                      <p className="text-xs text-ink-2">{formatDateTime(row.created_at)} · {row.receipt_ids.length} receiving {row.receipt_ids.length === 1 ? 'report' : 'reports'}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ReconciliationBadge value={row.result.status} />
                      <Badge tone={row.reviewed ? 'success' : 'neutral'}>{row.reviewed ? 'Reviewed' : 'Not reviewed'}</Badge>
                      {oldBasis ? <Badge tone="warning">Earlier records</Badge> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" aria-expanded={showDetails} onClick={() => setExpanded(showDetails ? null : row.id)}>{showDetails ? 'Hide comparison' : `View comparison (${row.result.issues.length})`}</Button>
                    {canWrite && !row.reviewed && !oldBasis && showDetails ? <Button variant="primary" loading={busy === row.id} disabled={Boolean(busy)} onClick={() => void check(row.id, 'review')}>Mark reviewed</Button> : null}
                    {row.reviewed ? <a href={invoiceCheckCsv(order.id, row.id)} className="inline-flex min-h-11 items-center rounded-md px-2 text-[13px] font-medium text-primary hover:text-primary-strong sm:min-h-9">Download CSV</a> : null}
                  </div>
                  {showDetails ? <div className="rounded-md border border-line bg-canvas p-4">
                    <p className="text-xs wrap-anywhere text-ink-2">Compared {sourceName(row.terms_id)} with {sourceName(row.invoice_id)}.</p>
                    {row.result.issues.length ? <ul className="mt-3 divide-y divide-line">{row.result.issues.map((issue) => (
                      <li className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0" key={issue.key}>
                        <p className="text-[13px] font-medium wrap-anywhere text-ink">{issueName(issue)}</p>
                        <dl className="grid grid-cols-2 gap-3 text-[13px]">
                          <div className="min-w-0"><dt className="text-xs text-ink-2">Expected</dt><dd className="tabular wrap-anywhere text-ink">{issueValue(issue.type, issue.expected, currency)}</dd></div>
                          <div className="min-w-0"><dt className="text-xs text-ink-2">Recorded</dt><dd className="tabular wrap-anywhere text-ink">{issueValue(issue.type, issue.observed, currency)}</dd></div>
                        </dl>
                        <p className="text-xs wrap-anywhere text-ink-2">Sources: {issue.sources.map(sourceName).join('; ') || '—'}</p>
                      </li>
                    ))}</ul> : <p className="mt-3 text-sm text-ink">No differences in this comparison.</p>}
                  </div> : null}
                </li>
              );
            })}</ul>
          )}
        </div>
      </Card>
    </>
  );
}

const issueLabels: Record<string, string> = {
  CURRENCY: 'Currency differs', DUPLICATE_INVOICE: 'Repeated invoice reference', UNKNOWN_SKU: 'Unrecognised SKU', UNIT: 'Unit differs',
  PRICE: 'Unit price differs', LINE_TOTAL: 'Line total differs', OVER_RECEIVED: 'Billed above accepted quantity', OVER_ORDERED: 'Billed above ordered quantity',
  SUBTOTAL: 'Subtotal differs', TAX_SUM: 'Tax total differs', TOTAL: 'Invoice total differs'
};

function issueName(issue: ComparisonIssue) {
  const suffix = issue.key.slice(issue.type.length + 1);
  const lineSuffix = ['UNKNOWN_SKU', 'UNIT', 'PRICE', 'LINE_TOTAL'].includes(issue.type) && /^\d+$/.test(suffix) ? `line ${Number(suffix) + 1}` : suffix;
  return `${issueLabels[issue.type] ?? issue.type}${lineSuffix ? ` · ${lineSuffix}` : ''}`;
}

function issueValue(type: string, value: string, currency?: string) {
  if (type === 'OVER_RECEIVED' || type === 'OVER_ORDERED') return formatQuantity(value);
  if (['PRICE', 'LINE_TOTAL', 'SUBTOTAL', 'TAX_SUM', 'TOTAL'].includes(type)) return currency ? formatMoney(value, currency) : `${value} minor units`;
  return value;
}

function InvoiceForm({ orderId, orgId, terms, existing, onCancel, onSaved }: {
  orderId: string; orgId: string; terms: Terms; existing?: InvoiceRecord; onCancel: () => void; onSaved: (version: number) => void;
}) {
  const original = existing?.body;
  const [currency, setCurrency] = useState(original?.currency ?? terms.currency);
  const options = useMemo(() => currencies(), []);
  const [rows, setRows] = useState<{ id: string; line?: InvoiceLine }[]>(() => (original?.lines ?? [undefined]).map((line) => ({ id: crypto.randomUUID(), line })));
  const [invalid, setInvalid] = useState('');
  const [busy, setBusy] = useState(false);
  const evidence = useEvidenceDraft(orderId, orgId);
  const digits = currencyDigits(currency);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setInvalid('');
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    const number = value('number');
    const subtotalMinor = moneyInput(value('subtotal'), currency);
    const taxMinor = moneyInput(value('tax'), currency);
    const feeMinor = moneyInput(value('fees'), currency);
    const totalMinor = moneyInput(value('total'), currency);
    if (!number || !subtotalMinor || !taxMinor || !feeMinor || !totalMinor || (existing && !value('reason'))) {
      setInvalid(`Enter the invoice reference and its stated totals. Use non-negative amounts with up to ${digits} decimal places.`);
      return;
    }
    const lines: InvoiceLine[] = [];
    for (const [index, row] of rows.entries()) {
      const sku = value(`${row.id}-sku`);
      const orderSku = value(`${row.id}-orderSku`);
      const unit = value(`${row.id}-unit`);
      const quantity = quantityInput(value(`${row.id}-qty`));
      const unitPriceMinor = moneyInput(value(`${row.id}-price`), currency);
      const taxMinor = moneyInput(value(`${row.id}-tax`), currency);
      const lineTotalMinor = moneyInput(value(`${row.id}-total`), currency);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(sku) || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/.test(unit) ||
          !quantity || quantity === '0' || !unitPriceMinor || !taxMinor || !lineTotalMinor) {
        setInvalid(`Check line ${index + 1}: use a valid SKU and unit, a positive quantity with up to 3 decimals and amounts valid for ${currency}.`);
        return;
      }
      lines.push({ sku, unit, orderSku: orderSku || undefined, quantity, unitPriceMinor, taxMinor, lineTotalMinor });
    }
    setBusy(true);
    try {
      const documentId = await evidence.save() ?? original?.documentId;
      const invoice: InvoiceBody = { number, date: value('date'), currency, subtotalMinor, taxMinor, feeMinor, totalMinor, lines, documentId };
      const saved = await saveInvoice(orderId, orgId, invoice, existing ? { id: existing.id, reason: value('reason') } : undefined);
      onSaved(saved.version);
    } catch (failure) { setInvalid(errorMessage(failure)); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="min-w-0 rounded-md border border-line bg-canvas p-4">
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">{existing ? 'Record an invoice correction' : 'Record a supplier invoice'}</legend>
        <FormError>{invalid}</FormError>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Invoice reference"><Input name="number" maxLength={100} required defaultValue={original?.number} /></Field>
          <Field label="Invoice date"><Input name="date" type="date" required defaultValue={original?.date} /></Field>
          <Field label="Invoice currency"><Select name="currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{options.map((code) => <option key={code} value={code}>{code}</option>)}</Select></Field>
        </div>
        <p className="text-[13px] leading-5 text-ink-2">Enter the amounts on the invoice, even if they don’t add up. The check will show any differences.</p>
        {rows.map(({ id, line }, index) => (
          <fieldset key={id} className="min-w-0 border-t border-line pt-3">
            <legend className="pr-2 text-[13px] font-semibold text-ink">Invoice line {index + 1}</legend>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Invoice SKU"><Input name={`${id}-sku`} defaultValue={line?.sku} maxLength={48} spellCheck={false} required /></Field>
              <Field label="Order SKU" optional>
                <Select name={`${id}-orderSku`} defaultValue={line?.orderSku ?? ''}>
                  <option value="">Use invoice SKU</option>
                  {line?.orderSku && !terms.lines.some((l) => l.sku === line.orderSku) ? <option value={line.orderSku}>{line.orderSku} (not in current terms)</option> : null}
                  {terms.lines.map((l) => <option key={l.sku} value={l.sku}>{l.sku} · {l.description}</option>)}
                </Select>
              </Field>
              <Field label="Unit"><Input name={`${id}-unit`} defaultValue={line?.unit} maxLength={20} required /></Field>
              <Field label="Billed quantity"><Input name={`${id}-qty`} inputMode="decimal" maxLength={19} required defaultValue={line ? decimalValue(line.quantity, 3) : undefined} /></Field>
              <Field label="Unit price"><Input name={`${id}-price`} inputMode="decimal" maxLength={19} required defaultValue={line ? moneyValue(line.unitPriceMinor, original!.currency) : undefined} /></Field>
              <Field label="Line tax"><Input name={`${id}-tax`} inputMode="decimal" maxLength={19} required defaultValue={line ? moneyValue(line.taxMinor, original!.currency) : '0'} /></Field>
              <Field label="Stated line total" hint="Including line tax"><Input name={`${id}-total`} inputMode="decimal" maxLength={19} required defaultValue={line ? moneyValue(line.lineTotalMinor, original!.currency) : undefined} /></Field>
            </div>
            {rows.length > 1 ? <Button variant="ghost" className="mt-2" onClick={() => setRows((all) => all.filter((row) => row.id !== id))}>Remove line {index + 1}</Button> : null}
          </fieldset>
        ))}
        {rows.length < 100 ? <Button className="self-start" onClick={() => setRows((all) => [...all, { id: crypto.randomUUID() }])}>Add invoice line</Button> : null}
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 lg:grid-cols-4">
          <Field label="Stated subtotal"><Input name="subtotal" inputMode="decimal" maxLength={19} required defaultValue={original ? moneyValue(original.subtotalMinor, original.currency) : undefined} /></Field>
          <Field label="Stated tax"><Input name="tax" inputMode="decimal" maxLength={19} defaultValue={original ? moneyValue(original.taxMinor, original.currency) : '0'} required /></Field>
          <Field label="Fees"><Input name="fees" inputMode="decimal" maxLength={19} defaultValue={original ? moneyValue(original.feeMinor, original.currency) : '0'} required /></Field>
          <Field label="Stated total"><Input name="total" inputMode="decimal" maxLength={19} required defaultValue={original ? moneyValue(original.totalMinor, original.currency) : undefined} /></Field>
        </div>
        {existing ? <Field label="Correction reason"><Textarea name="reason" required rows={2} maxLength={1000} /></Field> : null}
        {original?.documentId ? <p className="text-xs text-ink-2">Leave the attachment blank to keep the original document.</p> : null}
        <EvidenceField label="Invoice document" evidence={evidence} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" loading={busy}>{existing ? 'Save correction' : 'Save invoice'}</Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
