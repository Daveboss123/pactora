import { all, json, one, sql } from './db.js';
import type { Queryable, Tx } from './db.js';
import type { Identity } from './auth.js';
import { commit, id } from './commitment.js';
import { check, conflict, missing } from './errors.js';
import { fulfillment, reconcile } from './domain.js';
import type { Invoice, Match, Receipt, Terms, Action } from './domain.js';
import { activity, getOrder, authorized, healthy } from './workspace.js';
import type { Order, ScopedOrder } from './workspace.js';
import { closeHold,liveIntent } from './intent-state.js';

type ProofRecord<T = unknown> = {id: string; body: T; commitment: string; version: number; kind: string};
export type Case = {id: string; opened_by: string; last_org: string; responded: boolean; resolved: boolean; pending_resolution: string|null};
type Bill = {id: string; body: Invoice; version: number; order_id: string; buyer_id: string; supplier_id: string; normalized_number: string; current:boolean; supersedes_id:string|null;revision_reason:string|null};
type Reconciliation = {id: string; invoice_id: string; terms_id: string; receipt_ids: string[]; invoice_basis: string[]; duplicate_basis:string[]; result: Match; confirmed_by: string|null};

export async function artifact<T = unknown>(db: Queryable, orderId: string, recordId: string, allowPrivate = false) {
  const row = await one<ProofRecord<T>>(db, sql`select id,body,commitment,version,kind from artifacts
    where id=${recordId} and order_id=${orderId} and (confirmed_by is not null or ${allowPrivate})`);
  if (!row) throw missing();
  return row;
}
export async function createArtifact(tx: Tx, orderId: string, kind: string, version: number, body: unknown) {
  const recordId = id();
  const proof = commit(kind, recordId, version, body);
  await tx.execute(sql`insert into artifacts(id,order_id,kind,version,commitment,salt,canonical,body)
    values(${recordId},${orderId},${kind},${version},${proof.commitment},${proof.salt},${proof.serialized},${json(body)})`);
  return {id: recordId, commitment: proof.commitment};
}
export async function confirmedReceipts(db: Queryable, orderId: string) {
  return all<{id: string; body: Receipt; digest: string; acknowledged_by: string|null; contest_id:string|null;decided_by:string|null}>(db,
    sql`select r.id,a.body,a.commitment as digest,r.acknowledged_by,r.contest_id,r.decided_by from receipts r join artifacts a on a.id=r.id where r.order_id=${orderId} order by r.id`);
}
export async function acceptedTerms(db: Queryable, order: Order) {
  check(order.terms_id, 409, 'INVALID_STATE', 'No chain-confirmed purchase terms');
  return artifact<Terms>(db, order.id, order.terms_id);
}
export async function caseFor(db: Queryable, orderId: string, caseId: string) {
  const row = await one<Case>(db, sql`select * from discrepancies where id=${caseId} and order_id=${orderId}`);
  if (!row) throw missing();
  return row;
}
export async function documentRefs(db: Queryable, orderId: string, orgId: string, ids: string[]) {
  const result: {documentId: string; sha256: string; size: number}[] = [];
  for (const documentId of ids) {
    const doc = await one<{sha256: string; size: number}>(db, sql`select sha256,size from documents where id=${documentId} and ready
      and order_id=${orderId} and owner_org=${orgId}`);
    check(doc, 400, 'INVALID_EVIDENCE', 'Evidence must be ready, attached to this order and owned by the acting organisation');
    result.push({documentId, ...doc});
  }
  return result;
}
export async function orderView(db: Queryable, scope: ScopedOrder) {
  const o = scope.order;
  const receiving = o.terms_id ? await confirmedReceipts(db, o.id) : [];
  const current = o.terms_id ? await acceptedTerms(db, o) : null;
  const versions = await all(db, sql`select id,kind,version,commitment from artifacts where order_id=${o.id} and confirmed_by is not null
    and kind in ('terms','amendment') order by version,created_at`);
  const pendingTerms = o.pending_amendment ? await one(db, sql`select a.id,a.body,a.version,a.commitment, i.org_id from artifacts a
    join chain_intents i on a.confirmed_by=i.id where i.id=${o.pending_amendment}`) : null;
  const terminal = o.terminal_intent ? await one(db, sql`select i.operation,i.org_id,a.body,a.commitment from artifacts a
    join chain_intents i on a.confirmed_by=i.id where i.id=${o.terminal_intent}`) : null;
  const cases = await one<{open: number; pending: number; resolved: number}>(db, sql`select count(*) filter(where not resolved)::int as open,
    count(*) filter(where pending_resolution is not null)::int as pending,count(*) filter(where resolved)::int as resolved from discrepancies where order_id=${o.id}`);
  const report=current ? await currentComparisons(db,o,current,receiving) : null;
  // Completed records show the signed historical assessment, not later invoices
  // from another order that did not exist at closure.
  const reviewStatus=report?.status ?? 'NOT_STARTED';
  return {id: o.id, organizationId: scope.org.id, buyerId: o.buyer_id, supplierId: o.supplier_id, chainKey: o.chain_key,
    reference: o.public_reference, agreement: o.agreement, revision: o.revision, version: o.version, syncConflict: o.sync_conflict,
    ...(scope.buying && o.agreement === 'DRAFT' ? {draft: o.draft, draftRevision: o.draft_revision} : {}),
    terms: current, versions, pendingTerms, terminal,
    fulfillment: current ? fulfillment(current.body, receiving) : 'NOT_STARTED',
    reconciliation: cases?.pending ? 'RESOLUTION_PENDING' : cases?.open ? 'UNDER_REVIEW' : reviewStatus};
}

export function activeOrder(order: Order) {
  healthy(order);
  check(order.agreement === 'ACCEPTED' && !order.terminal_intent, 409, 'INVALID_STATE', 'An active accepted purchase is required');
}

export async function invoiceFor(db: Queryable, orderId: string, invoiceId: string) {
  const row = await one<Bill>(db, sql`select * from invoices where id=${invoiceId} and order_id=${orderId}`);
  if (!row) throw missing();
  return row;
}
const byId = <T extends {id:string}>(items:T[])=>items.map(x=>x.id);
const identical=(a:string[],b:string[])=>JSON.stringify(a)===JSON.stringify(b);
async function lockRelationship(tx: Tx, order: Order) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pactora:invoice:${order.buyer_id}:${order.supplier_id}`},0))`);
}

export async function recordInvoice(tx: Tx, who: Identity, orderId: string, orgId: string, body: Invoice, replacement?:{id:string;reason:string}) {
  const {order, org, buying} = await getOrder(tx, who.id, orderId, orgId, true);
  authorized(org, ['owner','admin','finance','purchasing']); check(buying, 403, 'FORBIDDEN', 'Buyer finance must record the invoice');
  activeOrder(order);
  await lockRelationship(tx,order);
  check(!await closeHold(tx,orderId,order.revision),
    409,'CLOSURE_PREPARED','A closure or cancellation is prepared for signing; no new invoice can be added at this revision');
  if (body.documentId) await documentRefs(tx, orderId, orgId, [body.documentId]);
  const invoiceId = id();
  const normalized = body.number.normalize('NFKC').toUpperCase();
  const previous = replacement ? await invoiceFor(tx,orderId,replacement.id) : null;
  check(!previous || previous.current,409,'INVOICE_SUPERSEDED','This invoice already has a replacement');
  // A prepared/signed closure snapshots duplicate evidence as well as its own
  // invoices. Avoid invalidating that evidence while its transaction can win.
  const inFlight=await one(tx,sql`select 1 from invoices b join orders p on p.id=b.order_id where b.current and b.order_id<>${orderId}
    and b.buyer_id=${order.buyer_id} and b.supplier_id=${order.supplier_id} and b.normalized_number in (${normalized},${previous?.normalized_number??normalized})
    and (p.terminal_intent is not null or exists(select 1 from chain_intents i where i.order_id=p.id and i.revision=p.revision
      and i.operation='close_propose' and ${liveIntent})) limit 1`);
  check(!inFlight,409,'RELATED_CLOSURE_PENDING','An order with the same invoice reference is currently closing; retry after that decision');
  const version=(previous?.version??0)+1;
  if (previous) await tx.execute(sql`update invoices set current=false where id=${previous.id}`);
  await tx.execute(sql`insert into invoices(id,order_id,buyer_id,supplier_id,normalized_number,body,created_by,version,supersedes_id,revision_reason)
    values(${invoiceId},${orderId},${order.buyer_id},${order.supplier_id},${normalized},${json(body)},${who.id},${version},${previous?.id??null},${replacement?.reason??null})`);
  await activity(tx, previous?'invoice.replaced':'invoice.recorded', orgId, who.id, orderId, invoiceId);
  return {id: invoiceId, version,supersedesId:previous?.id??null};
}

async function currentBills(db:Queryable,order:Order) {
  return all<Bill>(db,sql`select * from invoices where order_id=${order.id} and current order by id`);
}
async function duplicateIds(db:Queryable,bill:Bill) {
  return byId(await all<{id:string}>(db,sql`select id from invoices where buyer_id=${bill.buyer_id} and supplier_id=${bill.supplier_id}
    and normalized_number=${bill.normalized_number} and id<>${bill.id} and current order by id`));
}
async function coveredIssues(db:Queryable, orderId:string, rec:Reconciliation) {
  const accepted = await all<{body: {issueKeys: string[]}}>(db, sql`select a.body from discrepancies d join artifacts a on a.id=d.id
    where d.order_id=${orderId} and d.resolved and d.reconciliation_id=${rec.id}`);
  const covered=new Set(accepted.flatMap(x=>x.body.issueKeys));
  return rec.result.issues.every(x=>covered.has(x.key));
}
async function historicalBasis(db:Queryable,order:Order) {
  const row=await one<{body:{basis?:{reconciliations:string[]}}}>(db,sql`select a.body from chain_intents i join artifacts a on a.id=i.metadata->>'artifactId'
    where i.order_id=${order.id} and i.operation='close_propose' and i.state='CONFIRMED' order by i.revision desc limit 1`);
  return row?.body.basis?.reconciliations??[];
}
async function currentComparisons(db:Queryable,order:Order,terms:ProofRecord<Terms>,receipts:Awaited<ReturnType<typeof confirmedReceipts>>) {
  const bills=await currentBills(db,order);
  const candidates=await all<Reconciliation>(db,sql`select * from reconciliations where order_id=${order.id} and terms_id=${terms.id}
    and receipt_ids=${json(byId(receipts))} and invoice_basis=${json(byId(bills))} order by created_at desc,id desc`);
  const historical=order.agreement==='COMPLETED'?await historicalBasis(db,order):null;
  let missing=false, mismatch=false, resolved=false;
  for (const bill of bills) {
    const duplicates=historical ? null : await duplicateIds(db,bill);
    const rec=candidates.find(r=>r.invoice_id===bill.id && (historical?historical.includes(r.id):identical(r.duplicate_basis,duplicates!)));
    if (!rec) { missing=true; continue; }
    if (rec.result.issues.length) {
      if (!await coveredIssues(db,order.id,rec)) mismatch=true;
      else resolved=true;
    }
  }
  return {status:mismatch?'MISMATCH_FOUND':missing||!bills.length?'NOT_STARTED':resolved?'RESOLVED':'MATCHED'};
}
export async function compareInvoice(tx: Tx, who: Identity, orderId: string, orgId: string, invoiceId: string) {
  const {order, org, buying} = await getOrder(tx, who.id, orderId, orgId, true);
  authorized(org, ['owner','admin','finance','purchasing']); check(buying, 403, 'FORBIDDEN', 'Buyer finance must reconcile the invoice');
  activeOrder(order);
  await lockRelationship(tx,order);
  const bill = await invoiceFor(tx, orderId, invoiceId);
  const current = await acceptedTerms(tx, order);
  const sources = await confirmedReceipts(tx, orderId);
  check(bill.current,409,'INVOICE_SUPERSEDED','Use the current invoice version');
  const duplicates = await duplicateIds(tx,bill);
  const currentInvoices=await currentBills(tx,order);
  const sameOrder = currentInvoices.filter(x=>x.id!==invoiceId);
  const value = reconcile(current.body, current.id, sources, bill.body, invoiceId, duplicates.length ? ['supplier-scope'] : [], sameOrder);
  const snap = sources.map(r => r.id);
  const invoiceBasis = byId(currentInvoices);
  const old = await one<{id: string}>(tx, sql`select id from reconciliations where invoice_id=${invoiceId} and terms_id=${current.id}
    and receipt_ids=${json(snap)} and invoice_basis=${json(invoiceBasis)} and duplicate_basis=${json(duplicates)} and result=${json(value)}`);
  if (old) return {id: old.id, ...value};
  const rec = id();
  await tx.execute(sql`insert into reconciliations(id,order_id,invoice_id,terms_id,receipt_ids,invoice_basis,duplicate_basis,result,created_by)
    values(${rec},${orderId},${invoiceId},${current.id},${json(snap)},${json(invoiceBasis)},${json(duplicates)},${json(value)},${who.id})`);
  await activity(tx, 'invoice.reconciled', orgId, who.id, orderId, rec);
  return {id: rec, ...value};
}
export async function approveComparison(tx: Tx, who: Identity, orderId: string, orgId: string, recId: string) {
  const {order, org, buying} = await getOrder(tx, who.id, orderId, orgId, true);
  authorized(org, ['owner','admin','finance','purchasing']); check(buying, 403, 'FORBIDDEN', 'Buyer finance must confirm the comparison');
  activeOrder(order);
  await lockRelationship(tx,order);
  const rec = await one<Reconciliation>(tx, sql`select * from reconciliations where id=${recId} and order_id=${orderId}`);
  if (!rec) throw missing();
  const scopes = byId(await confirmedReceipts(tx, orderId)), bills=await currentBills(tx,order), bill=bills.find(b=>b.id===rec.invoice_id);
  if (!bill || rec.terms_id !== order.terms_id || !identical(rec.receipt_ids,scopes) || !identical(rec.invoice_basis,byId(bills)) ||
    !identical(rec.duplicate_basis,await duplicateIds(tx,bill))) throw conflict('Reconcile again with the current terms, receipts and invoices');
  if (!rec.confirmed_by) {
    await tx.execute(sql`update reconciliations set confirmed_by=${who.id} where id=${recId}`);
    await activity(tx, 'reconciliation.reviewed', orgId, who.id, orderId, recId);
  }
  return {id: recId, reviewed: true};
}

export async function assertDiscrepancyInput(db: Tx, order: Order, details: Extract<Action, {kind: 'raise'}>['details']) {
  const {affected, reconciliationId, issueKeys} = details;
  if (affected.type === 'order' && affected.sku) {
    const t = await acceptedTerms(db, order);
    check(t.body.lines.some(l => l.sku === affected.sku), 400, 'INVALID_REFERENCE', 'SKU not present in accepted terms');
  } else if (affected.type === 'receipt') {
    const report = (await confirmedReceipts(db, order.id)).find(r => r.id === affected.id);
    check(report && (!affected.sku || report.body.lines.some(l => l.sku === affected.sku)), 400, 'INVALID_REFERENCE', 'Receiving record or SKU is not in this order');
  } else if (affected.type === 'invoice') {
    const invoice = await invoiceFor(db, order.id, affected.id);
    check(!affected.sku || invoice.body.lines.some(l => l.sku === affected.sku), 400, 'INVALID_REFERENCE', 'SKU is not in this invoice');
  }
  if (reconciliationId) {
    const rec = await one<Reconciliation>(db, sql`select * from reconciliations where id=${reconciliationId} and order_id=${order.id}`);
    check(rec && rec.confirmed_by && (affected.type !== 'invoice' || rec.invoice_id === affected.id) && issueKeys.length &&
      issueKeys.every(key => rec.result.issues.some(i => i.key === key)), 400, 'INVALID_REFERENCE', 'Select valid issues from a reviewed comparison on this order');
  } else check(issueKeys.length === 0, 400, 'INVALID_REFERENCE', 'Issue keys require a reconciliation record');
}

export async function assertClosure(db: Tx, order: Order, extent: string) {
  await lockRelationship(db,order);
  const sources = await confirmedReceipts(db, order.id);
  const current = await acceptedTerms(db, order);
  check(sources.every(r => r.acknowledged_by || r.decided_by), 409, 'RECEIPTS_PENDING', 'All recorded receipts need supplier acknowledgement or a final shared decision');
  check(extent === 'waive' || fulfillment(current.body, sources) === 'RECEIVED', 409, 'INCOMPLETE_RECEIPT', 'Close the remaining quantities explicitly or finish receiving');
  const bills = await currentBills(db,order);
  check(bills.length, 409, 'INVOICE_REQUIRED', 'Record and reconcile an invoice before closing');
  const recs: string[] = [];
  for (const bill of bills) {
    const rec = await one<Reconciliation>(db, sql`select * from reconciliations where order_id=${order.id} and invoice_id=${bill.id}
      and terms_id=${current.id} and receipt_ids=${json(byId(sources))} and invoice_basis=${json(byId(bills))}
      and duplicate_basis=${json(await duplicateIds(db,bill))} order by created_at desc,id desc limit 1`);
    check(rec?.confirmed_by, 409, 'REVIEW_REQUIRED', 'Each invoice needs a reviewed comparison with the current records');
    check(await coveredIssues(db,order.id,rec), 409, 'UNRESOLVED_MISMATCH', 'Resolve all flagged issues before closing');
    recs.push(rec.id);
  }
  check(!await one(db, sql`select 1 from discrepancies where order_id=${order.id} and not resolved limit 1`), 409, 'DISCREPANCIES_PENDING', 'Resolve open discrepancies first');
  return {termsId: current.id, receipts: sources.map(r => r.id), reconciliations: recs};
}

export async function exportComparison(db:Queryable,orderId:string,comparisonId:string) {
  const r=await one<Reconciliation>(db,sql`select * from reconciliations where id=${comparisonId} and order_id=${orderId}`);
  if (!r) throw missing();
  return {id:r.id,invoiceId:r.invoice_id,termsId:r.terms_id,receiptIds:r.receipt_ids,invoiceIds:r.invoice_basis,
    reviewed:r.confirmed_by!==null,status:r.result.status,issues:r.result.issues};
}

export function comparisonCsv(value:Awaited<ReturnType<typeof exportComparison>>) {
  const cell=(value:string)=>`"${(/^[\t\r\n\s]*[=+\-@]/u.test(value) ? "'"+value : value).replaceAll('"','""')}"`;
  return [['comparison','invoice','terms','reviewed','status','issue','type','expected','observed','sources'],
    ...(value.issues.length?value.issues:[{key:'',type:'',expected:'',observed:'',sources:[]}]).map(i=>[
      value.id,value.invoiceId,value.termsId,String(value.reviewed),value.status,i.key,i.type,i.expected,i.observed,i.sources.join(';')])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}

export async function recordShipment(tx: Tx, who: Identity, orderId: string, orgId: string, notice: {reference: string; expectedOn: string; notes?: string}) {
  const {order,org,buying} = await getOrder(tx,who.id,orderId,orgId,true);
  authorized(org,['owner','admin','supplier_admin','supplier_operator']);
  check(!buying,403,'FORBIDDEN','Only the supplier can record a shipment notice');
  activeOrder(order);
  const noticeId = id();
  await tx.execute(sql`insert into shipment_notices(id,order_id,org_id,created_by,reference,expected_on,notes)
    values(${noticeId},${orderId},${orgId},${who.id},${notice.reference},${notice.expectedOn},${notice.notes ?? null})`);
  await activity(tx,'shipment.noted',orgId,who.id,orderId,noticeId);
  return {id:noticeId,...notice,chainAnchored:false};
}
