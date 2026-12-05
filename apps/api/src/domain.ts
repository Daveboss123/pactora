import { z } from 'zod';
import { check } from './errors.js';

export const opaque = z.string().regex(/^[a-f0-9]{32}$/);
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const addressPattern = /^g1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}$/;
// Verify a standard Gno bech32 checksum as well as shape before preparing calls.
const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
export const address = z.string().regex(addressPattern).refine(s => {
  let check = 1;
  const gens = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  for (const value of [3, 0, 7, ...Array.from(s.slice(2), c => alphabet.indexOf(c))]) {
    const high = check >>> 25;
    check = ((check & 0x1ffffff) << 5) ^ value;
    gens.forEach((gen, i) => { if ((high >>> i) & 1) check ^= gen; });
  }
  return check === 1;
});
export const chainKeyPattern = /^g1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}_[a-f0-9]{32}$/;
export const orderKeyPattern = /^g1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}_[a-f0-9]{32}_[a-f0-9]{32}$/;
export const text = (n: number) => z.string().trim().min(1).max(n).refine(v => v.isWellFormed() && !v.includes('\0')).transform(v => v.normalize('NFC'));
export const roles = ['owner','admin','purchasing','receiver','finance','supplier_admin','supplier_operator','auditor'] as const;
export const memberRole = z.enum(roles.slice(1) as ['admin','purchasing','receiver','finance','supplier_admin','supplier_operator','auditor']);
export type Role = typeof roles[number];
export const mode = z.enum(['buyer','supplier','both']);
export type Mode = z.infer<typeof mode>;
const currencies = new Set(Intl.supportedValuesOf('currency'));
export const currency = z.string().regex(/^[A-Z]{3}$/).refine(code => currencies.has(code));
export const profile = z.strictObject({name: text(160), country: z.string().regex(/^[A-Z]{2}$/), businessType: text(80), currency,
  timezone: z.string().min(1).max(64).refine(v => {try { new Intl.DateTimeFormat('en', {timeZone: v}); return true; } catch { return false; }})});
export type Profile = z.infer<typeof profile>;
const amount = z.string().regex(/^(0|[1-9][0-9]{0,14})$/);
const positive = amount.refine(x => x !== '0');
const sku = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/);
const unit = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/);
const distinct = <T>(rows: T[], key: (v: T) => string) => new Set(rows.map(key)).size === rows.length;
export const terms = z.strictObject({ currency, dueDate: z.iso.date(), notes: text(2000).optional(),
  lines: z.array(z.strictObject({sku, description: text(240), unit, quantity: positive, unitPriceMinor: amount})).min(1).max(100)
    .refine(lines => distinct(lines, line => line.sku)) });
export type Terms = z.infer<typeof terms>;
const evidence = z.array(opaque).max(10).refine(ids => distinct(ids, x => x)).default([]);
export const receipt = z.strictObject({reference: text(120), date: z.iso.date(), notes: text(2000).optional(), documents: evidence,
  lines: z.array(z.strictObject({sku, unit, delivered: positive, accepted: amount, damaged: amount, rejected: amount})).min(1).max(100)
    .refine(lines => distinct(lines, l => l.sku) && lines.every(l => BigInt(l.delivered) === BigInt(l.accepted) + BigInt(l.damaged) + BigInt(l.rejected))) });
export type Receipt = z.infer<typeof receipt>;
export const invoice = z.strictObject({number: text(100), date: z.iso.date(), currency, subtotalMinor: amount, taxMinor: amount,
  feeMinor: amount, totalMinor: amount, documentId: opaque.optional(),
  lines: z.array(z.strictObject({sku, orderSku:sku.optional(), unit, quantity: positive, unitPriceMinor: amount, taxMinor: amount, lineTotalMinor: amount})).min(1).max(100) });
export type Invoice = z.infer<typeof invoice>;

const narrative = z.strictObject({summary: text(4000), documents: evidence});
const raiseDetails = narrative.extend({type: z.enum(['quantity','condition','pricing','invoice','other']),
  affected: z.discriminatedUnion('type', [z.strictObject({type: z.literal('order'), sku: sku.optional()}),
    z.strictObject({type: z.literal('receipt'), id: opaque, sku: sku.optional()}), z.strictObject({type: z.literal('invoice'), id: opaque, sku: sku.optional()})]),
  reconciliationId: opaque.optional(), issueKeys: z.array(z.string().max(100)).max(500).refine(x => distinct(x, k => k)).default([])});
const resolutionDetails = narrative.extend({outcome: z.enum(['replace','invoice_correction','accept_partial','adjustment','no_discrepancy']),
  extent: z.enum(['partial','final']), reference: text(100).optional()});
const base = {wallet: address, revision: z.number().int().min(0).max(999999), orgId: opaque};
function action<const K extends string, T extends z.ZodRawShape>(kind: K, extra: T) {
  return z.strictObject({ kind: z.literal(kind), ...base, ...extra });
}
export const actionSchema = z.discriminatedUnion('kind', [
  action('create', {}), action('accept', {}), action('decline', {}), action('cancel_offer', {}),
  action('amend', {terms}), action('accept_amendment', {}), action('reject_amendment', {}),
  action('receive', {report: receipt}), action('ack_receipt', {receiptId: opaque}),
  action('contest_receipt', {receiptId: opaque, details: narrative}),
  action('raise', {details: raiseDetails}), action('respond', {caseId: opaque, details: narrative}),
  action('resolve_propose', {caseId: opaque, details: resolutionDetails}), action('resolve_accept', {caseId: opaque}), action('resolve_reject', {caseId: opaque}),
  action('close_propose', {extent: z.enum(['complete','waive']), explanation: text(1200)}), action('close_accept', {}), action('close_reject', {}),
  action('cancel_propose', {explanation: text(1200)}), action('cancel_accept', {}), action('cancel_reject', {})
]);
export type Action = z.infer<typeof actionSchema>;
export type Kind = Action['kind'];
export const orgAction = z.discriminatedUnion('kind', [z.strictObject({kind: z.literal('register'), wallet: address}),
  z.strictObject({kind: z.literal('promote_supplier'), wallet: address, revision: base.revision}),
  z.strictObject({kind:z.literal('propose_owner'),wallet:address,revision:base.revision,bindingId:opaque}),
  z.strictObject({kind:z.literal('cancel_owner'),wallet:address,revision:base.revision}),
  z.strictObject({kind:z.literal('accept_owner'),wallet:address,revision:base.revision}),
  z.strictObject({kind:z.literal('set_recovery'),wallet:address,revision:base.revision,bindingId:opaque.nullable()}),
  z.strictObject({kind:z.literal('recover_owner'),wallet:address,revision:base.revision}),
  z.strictObject({kind: z.literal('set_wallet'), wallet: address, revision: base.revision, bindingId: opaque, role: z.union([memberRole,z.literal('none')])})]);
export type OrgAction = z.infer<typeof orgAction>;

export function canSign(role: Role, buyer: boolean, kind: Kind): boolean {
  const manager = role === 'owner' || role === 'admin';
  const sup = !buyer && (manager || role === 'supplier_admin' || role === 'supplier_operator');
  const purchaser = buyer && (manager || role === 'purchasing');
  switch (kind) {
    case 'create': case 'cancel_offer': return purchaser;
    case 'accept': case 'decline': case 'ack_receipt': case 'contest_receipt': return sup;
    case 'receive': return buyer && (manager || role === 'receiver');
    case 'raise': case 'respond': case 'resolve_propose': case 'resolve_accept': case 'resolve_reject': return sup || purchaser || (buyer && role === 'finance');
    default: return purchaser || sup;
  }
}

export type ReceiptSource = {id: string; body: Receipt};
export function received(terms: Terms, sources: ReceiptSource[]) {
  const quantities = new Map(terms.lines.map(l => [l.sku, 0n]));
  for (const {body} of sources) for (const line of body.lines) {
    if (quantities.has(line.sku)) quantities.set(line.sku, quantities.get(line.sku)! + BigInt(line.accepted));
  }
  return quantities;
}
export function fulfillment(terms: Terms, sources: ReceiptSource[]) {
  const counts = received(terms, sources);
  if (!sources.length) return 'NOT_STARTED';
  return terms.lines.every(l => counts.get(l.sku)! >= BigInt(l.quantity)) ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
}
export function validateReceipt(terms: Terms, report: Receipt) {
  const lines = new Map(terms.lines.map(line => [line.sku, line]));
  check(report.lines.every(line => lines.get(line.sku)?.unit === line.unit), 400, 'INVALID_RECEIPT', 'Each receipt line must match the accepted SKU and unit');
}

export type Issue = {key: string; type: string; expected: string; observed: string; sources: string[]};
export type Match = {status: 'MATCHED'|'MISMATCH_FOUND'; issues: Issue[]};
// Amounts are always stored as whole minor units. This endpoint metadata is
// for input/display conversion; it never changes the already recorded units.
export function currencyMetadata(code:string) {
  return {code, minorUnits: new Intl.NumberFormat('en',{style:'currency',currency:code}).resolvedOptions().maximumFractionDigits,
    quantityDecimals:3, rounding:'PER_LINE_HALF_UP'};
}
// Inputs use 0.001 of the stated unit. Round each line half up to a minor unit.
export function reconcile(terms: Terms, termsId: string, sources: ReceiptSource[], inv: Invoice, invoiceId: string,
  duplicateIds: string[], relatedInvoices: {id: string; body: Invoice}[] = []): Match {
  const order = new Map(terms.lines.map(l => [l.sku, l]));
  const quantities = received(terms, sources);
  const issues: Issue[] = [];
  const add = (type: string, expected: string, observed: string, keys: string[], suffix = '') => {
    issues.push({type, key: suffix ? `${type}:${suffix}` : type, expected, observed, sources: keys});
  };
  if (terms.currency !== inv.currency) add('CURRENCY', terms.currency, inv.currency, [termsId, invoiceId]);
  if (duplicateIds.length) add('DUPLICATE_INVOICE', 'unique', inv.number, [invoiceId, ...duplicateIds]);
  let subtotal = 0n, tax = 0n;
  const billed = new Map<string, bigint>();
  inv.lines.forEach((line, i) => {
    const agreed = order.get(line.orderSku ?? line.sku);
    const quantity = BigInt(line.quantity), unitPrice = BigInt(line.unitPriceMinor), lineTax = BigInt(line.taxMinor);
    const lineNet = (quantity * unitPrice + 500n) / 1000n;
    subtotal += lineNet; tax += lineTax;
    if (!agreed) add('UNKNOWN_SKU', 'order SKU', line.orderSku ?? line.sku, [termsId, invoiceId], String(i));
    else {
      if (agreed.unit !== line.unit) add('UNIT', agreed.unit, line.unit, [termsId, invoiceId], String(i));
      else billed.set(agreed.sku, (billed.get(agreed.sku) ?? 0n) + quantity);
      if (agreed.unitPriceMinor !== line.unitPriceMinor && inv.currency === terms.currency) add('PRICE', agreed.unitPriceMinor, line.unitPriceMinor, [termsId, invoiceId], String(i));
    }
    if (String(lineNet + lineTax) !== line.lineTotalMinor) add('LINE_TOTAL', String(lineNet + lineTax), line.lineTotalMinor, [invoiceId], String(i));
  });
  for (const [sku, current] of billed) {
    const unit = order.get(sku)!.unit;
    let total = current;
    const otherIds = [];
    for (const other of relatedInvoices) {
      const contribution = other.body.lines.filter(x => (x.orderSku ?? x.sku) === sku && x.unit === unit).reduce((sum, x) => sum + BigInt(x.quantity), 0n);
      if (contribution) { total += contribution; otherIds.push(other.id); }
    }
    const accepted = quantities.get(sku)!;
    const ordered = order.get(sku)!.quantity;
    if (total > accepted) add('OVER_RECEIVED', String(accepted), String(total), [...sources.map(source => source.id), invoiceId, ...otherIds], sku);
    if (total > BigInt(ordered)) add('OVER_ORDERED', ordered, String(total), [termsId, invoiceId, ...otherIds], sku);
  }
  if (String(subtotal) !== inv.subtotalMinor) add('SUBTOTAL', String(subtotal), inv.subtotalMinor, [invoiceId]);
  if (String(tax) !== inv.taxMinor) add('TAX_SUM', String(tax), inv.taxMinor, [invoiceId]);
  const total = subtotal + tax + BigInt(inv.feeMinor);
  if (String(total) !== inv.totalMinor) add('TOTAL', String(total), inv.totalMinor, [invoiceId]);
  return {status: issues.length ? 'MISMATCH_FOUND' : 'MATCHED', issues};
}
