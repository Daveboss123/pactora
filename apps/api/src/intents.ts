import type { Identity } from './auth.js';
import type { Args } from './chain.js';
import { hashInput } from './chain.js';
import type { Config } from './config.js';
import { canonical, id, sha256 } from './commitment.js';
import { all, json, one, sql } from './db.js';
import type { Queryable, Tx } from './db.js';
import type { Action, OrgAction, Role } from './domain.js';
import { canSign, validateReceipt } from './domain.js';
import { check, conflict, missing } from './errors.js';
import { acceptedTerms, activeOrder, assertClosure, assertDiscrepancyInput, caseFor, confirmedReceipts, createArtifact, documentRefs } from './orders.js';
import { authorized, getOrder, healthy, organization } from './workspace.js';
import type { Order } from './workspace.js';
import { liveIntent } from './intent-state.js';

export type Binding = {id: string; user_id: string; address: string};
export type Metadata = {artifactId?: string; bindingId?: string; caseId?: string; previousStatus?: string; version?: number; termsCommitment?: string|null; reconciliationId?: string|null};
export type Intent = {id: string; actor_address: string; actor_user_id: string; args: Args; metadata: Metadata;
  chain_id: string; realm_path: string; order_id: string|null; org_id: string|null; scope: string; operation: string; revision: number;
  state: string; submitted_hash: string|null; tx_hash: string|null; block_height: string|null; failure: string|null;
  sign_until: Date|string|null; retire_requested_at: Date|string|null; fingerprint: string};
type DraftIntent = {args: Args; address: string; orderId?: string; orgId?: string; scope: string; metadata?: Metadata};

function wireArgs(id: string, kind: string, org: string, target: string, reference: string, revision: number, commitment = '', option = ''): Args {
  return [id,kind,org,target,reference,String(revision),commitment,option,'0'];
}

function view(i: Intent, c: Config) {
  const [op, kind, org, target, ref, revision, digest, option, deadline] = i.args;
  const named = new URLSearchParams({func: 'Apply', op, kind, org, target, ref, revision, digest, option, deadline});
  return {id: i.id, status: i.state, reportedHash: i.submitted_hash, txHash: i.tx_hash, blockHeight: i.block_height, reason: i.failure,
    signUntil: i.sign_until, retireRequestedAt:i.retire_requested_at,
    canSign: ['AWAITING_SIGNATURE','FAILED'].includes(i.state) && !i.retire_requested_at && Number(deadline)*1000>Date.now(),
    preview: {action: kind, organizationId: i.org_id, orderId: i.order_id, revision: Number(revision), version: i.metadata.version ?? null, commitment: digest || i.metadata.termsCommitment || null},
    signing: {chainId: i.chain_id, rpc: c.GNO_RPC_URL, signer: i.actor_address, realm: i.realm_path, function: 'Apply', args: i.args,
      gnoConnectPath: `${i.realm_path.slice('gno.land'.length)}$help&${named}`, send: ''}};
}

export async function getIntent(db: Queryable, c: Config, who: Identity, intentId: string) {
  const row = await one<Intent>(db, sql`select * from chain_intents where id=${intentId} and actor_user_id=${who.id}
    and chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
  if (!row) throw missing();
  if (row.order_id) await getOrder(db, who.id, row.order_id, row.org_id ?? undefined);
  else if (row.org_id) await organization(db, who, row.org_id);
  return row;
}
export async function intentStatus(db: Queryable, c: Config, who: Identity, intentId: string) {
  const row=await getIntent(db,c,who,intentId);
  const attempts=await all(db,sql`select tx_hash,reported_at,block_height,outcome from chain_attempts where intent_id=${row.id} order by reported_at,tx_hash`);
  return {...view(row,c),attempts};
}
export async function listIntents(db: Queryable,c: Config,who: Identity,after: string|undefined,limit: number) {
  const rows=await all<Intent>(db,sql`select i.* from chain_intents i where actor_user_id=${who.id} and chain_id=${c.GNO_CHAIN_ID}
    and realm_path=${c.GNO_REALM_PATH} ${after?sql`and i.id>${after}`:sql``}
    and (i.org_id is null or exists(select 1 from memberships m join organizations o on o.id=m.org_id
      where m.org_id=i.org_id and m.user_id=${who.id} and m.active and (i.order_id is null or o.scoped_order_id is null or o.scoped_order_id=i.order_id)))
    order by id limit ${limit}`);
  return rows.map(x=>view(x,c));
}
export async function retireIntent(tx: Tx,c: Config,who: Identity,intentId:string) {
  const intent=await getIntent(tx,c,who,intentId);
  const row=(await one<Intent>(tx,sql`update chain_intents set retire_requested_at=coalesce(retire_requested_at,now()) where id=${intent.id} returning *`))!;
  return view(row,c);
}
export async function observeHash(tx: Tx, c: Config, who: Identity, intentId: string, claimedHash: string) {
  const intent = await getIntent(tx, c, who, intentId);
  const lock = (await one<Intent>(tx, sql`select * from chain_intents where id=${intent.id} for update`))!;
  const hash = hashInput(claimedHash);
  check(hash, 400, 'INVALID_HASH', 'Provide a 32-byte hex or Gno base64 transaction hash');
  if (lock.state === 'CONFIRMED') {
    check(lock.tx_hash === hash, 409, 'HASH_CONFLICT', 'The expected action was confirmed under another hash');
    return view(lock, c);
  }
  if (lock.submitted_hash === hash) return view(lock, c);
  if (lock.state === 'EXPIRED') return view(lock,c);
  if (await one(tx,sql`select 1 from chain_attempts where intent_id=${intent.id} and tx_hash=${hash}`)) return view(lock,c);
  if (lock.submitted_hash && ['SUBMITTED','UNKNOWN'].includes(lock.state)) throw conflict('The original transaction is still unresolved; do not re-submit blindly');
  const found=await one<{block_height:string; failed:boolean}>(tx,sql`select block_height,failed from chain_tx_observations where chain_id=${c.GNO_CHAIN_ID}
    and realm_path=${c.GNO_REALM_PATH} and tx_hash=${hash}`);
  const outcome=found?(found.failed?'CHAIN_REJECTED':'OTHER_TRANSACTION'):null;
  await tx.execute(sql`insert into chain_attempts(intent_id,tx_hash,block_height,outcome) values(${intent.id},${hash},${found?.block_height??null},${outcome})`);
  const result = (await one<Intent>(tx, sql`update chain_intents set state=${found?'FAILED':'SUBMITTED'},submitted_hash=${hash},
    failure=${found?(found.failed?'REPORTED_TX_FAILED':'EXPECTED_OPERATION_NOT_OBSERVED'):null},updated_at=now() where id=${intent.id} returning *`))!;
  return view(result, c);
}

async function prepare(tx: Tx, c: Config, who: Identity, key: string, request: unknown, stage: (op: string) => Promise<DraftIntent>) {
  const fingerprint = sha256(canonical(request));
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`intent:${who.id}:${key}`},0))`);
  const old = await one<Intent>(tx, sql`select * from chain_intents where actor_user_id=${who.id} and idempotency_key=${key}`);
  if (old) {
    check(old.fingerprint === fingerprint && old.chain_id === c.GNO_CHAIN_ID && old.realm_path === c.GNO_REALM_PATH, 409, 'IDEMPOTENCY_CONFLICT', 'This key already identifies a different request');
    return view(await getIntent(tx,c,who,old.id),c);
  }
  const op = id();
  const draft = await stage(op);
  const until=Math.floor(Date.now()/1000)+c.INTENT_TTL_SECONDS;
  draft.args[8]=String(until);
  const row = (await one<Intent>(tx, sql`insert into chain_intents(id,chain_id,realm_path,actor_address,actor_user_id,org_id,order_id,scope,operation,revision,args,metadata,
    fingerprint,idempotency_key,state,sign_until) values(${op},${c.GNO_CHAIN_ID},${c.GNO_REALM_PATH},${draft.address},${who.id},${draft.orgId ?? null},${draft.orderId ?? null},
    ${draft.scope},${draft.args[1]},${Number(draft.args[5])},${json(draft.args)},${json(draft.metadata ?? {})},${fingerprint},${key},'AWAITING_SIGNATURE',to_timestamp(${until})) returning *`))!;
  return view(row, c);
}

export function walletChallenge(tx: Tx, c: Config, who: Identity, key: string, address: string) {
  return prepare(tx,c,who,key,{kind:'link',address}, async op => {
    const old = await one<Binding & {active:boolean}>(tx, sql`select id,user_id,address,active from wallet_bindings where chain_id=${c.GNO_CHAIN_ID} and address=${address}`);
    if (old && (old.active || old.user_id!==who.id)) throw conflict('Wallet is already linked or reserved to its previously verified account');
    return {address, scope: `wallet:${address}`, args: wireArgs(op,'link','','','',0)};
  });
}

export async function bindingFor(db: Queryable, c: Config, who: Identity, address: string) {
  const row = await one<Binding>(db, sql`select id,user_id,address from wallet_bindings where chain_id=${c.GNO_CHAIN_ID} and address=${address} and user_id=${who.id} and active for share`);
  check(row, 403, 'WALLET_NOT_LINKED', 'Prove control of this wallet before preparing a business action');
  return row;
}
async function authority(db: Queryable, c: Config, who: Identity, orgId: string, wallet: string) {
  const binding = await bindingFor(db,c,who,wallet);
  const signer = await one<{role: Role}>(db, sql`select role from signatories where org_id=${orgId} and binding_id=${binding.id} and active`);
  check(signer, 403, 'WALLET_NOT_AUTHORIZED', 'The wallet is not a confirmed signatory of this organisation');
  return {binding, role: signer.role};
}

export function prepareOrganization(tx: Tx, c: Config, who: Identity, key: string, orgId: string, data: OrgAction) {
  return prepare(tx,c,who,key,{orgId,data}, async op => {
    const org = await organization(tx,who,orgId,true);
    healthy(org);
    const binding = await bindingFor(tx,c,who,data.wallet);
    const base = {address: binding.address, orgId, scope: `org:${orgId}`};
    if (data.kind === 'register') {
      authorized(org,['owner']);
      const chainKey = `${binding.address}_${orgId}`;
      const reservation=await one(tx,sql`select 1 from chain_intents i where i.org_id=${orgId} and i.operation='register' and i.actor_address<>${data.wallet} and ${liveIntent}`);
      check(org.chain_revision === 0 && !reservation, 409, 'ALREADY_REGISTERED', 'Registration is confirmed or still reserved for another owner wallet');
      let chainScope = '';
      if (org.scoped_order_id) {
        const row = await one<{chain_key: string|null}>(tx, sql`select b.chain_key from orders p join organizations b on b.id=p.buyer_id
          where p.id=${org.scoped_order_id} and b.chain_revision>0 and not b.sync_conflict`);
        check(row?.chain_key, 409, 'BUYER_WALLET_REQUIRED', 'The buyer must register its authorised wallet first');
        chainScope = `${row.chain_key}_${org.scoped_order_id}`;
      }
      await tx.execute(sql`update organizations set chain_key=${chainKey} where id=${orgId}`);
      return {...base,args: wireArgs(op,data.kind,chainKey,chainScope,'',0,'',org.mode), metadata: {bindingId: binding.id}};
    }
    check(org.chain_key && org.chain_revision > 0 && org.chain_revision === data.revision, 409, 'STALE_REVISION', 'Read the current organisation revision');
    const call=(target='',option='')=>wireArgs(op,data.kind,org.chain_key!,target,'',data.revision,'',option);
    if (data.kind==='accept_owner' || data.kind==='recover_owner') {
      const designated=data.kind==='accept_owner'?org.next_owner_binding_id:org.recovery_binding_id;
      check(binding.id===designated,403,'DESIGNATED_WALLET_REQUIRED','Use the wallet designated by the confirmed owner');
      return {...base,args:call(),metadata:{bindingId:binding.id}};
    }
    const manager=(await authority(tx,c,who,orgId,data.wallet)).role;
    const owner=manager==='owner' && org.role==='owner';
    check(owner || data.kind==='set_wallet' && manager==='supplier_admin' && org.role==='supplier_admin' && org.mode!=='buyer',403,'OWNER_WALLET_REQUIRED','This action requires an authorised organisation wallet');
    if (data.kind === 'promote_supplier') {
      check(org.scoped_order_id, 409, 'INVALID_STATE', 'This supplier is already a full organisation');
      return {...base,args:call()};
    }
    if (data.kind==='cancel_owner') {
      check(org.next_owner_binding_id,409,'INVALID_STATE','No pending owner nomination'); return {...base,args:call()};
    }
    if (data.kind==='set_recovery' && !data.bindingId) return {...base,args:call()};
    const target = await one<{address: string; user_id:string; role: Role; signer_role:Role|null; active_signer: boolean}>(tx, sql`select w.address,w.user_id,m.role,s.role as signer_role,(s.active is true) as active_signer
      from wallet_bindings w join memberships m on m.user_id=w.user_id and m.org_id=${orgId} and m.active
      left join signatories s on s.binding_id=w.id and s.org_id=m.org_id where w.id=${data.bindingId} and w.chain_id=${c.GNO_CHAIN_ID} and w.active for share of m,w`);
    check(target && target.address!==data.wallet,403,'INVALID_SIGNATORY','Choose a different verified member wallet');
    if (data.kind==='set_recovery') {
      check(target.user_id===who.id && !target.active_signer && data.bindingId!==org.next_owner_binding_id,403,'INVALID_RECOVERY','Recovery must use your own inactive signatory wallet');
      return {...base,args:call(target.address),metadata:{bindingId:data.bindingId!}};
    }
    if (data.kind==='propose_owner') {
      check(!org.next_owner_binding_id && data.bindingId!==org.recovery_binding_id,409,'OWNER_NOMINATION_EXISTS','Cancel the earlier nomination or clear the recovery designation first');
      return {...base,args:call(target.address),metadata:{bindingId:data.bindingId}};
    }
    check(data.bindingId!==org.next_owner_binding_id && data.bindingId!==org.recovery_binding_id,409,'WALLET_RESERVED','Wallet is reserved for ownership or recovery');
    if (!owner) check(['supplier_operator','auditor'].includes(target.role) && (!target.active_signer || ['supplier_operator','auditor'].includes(target.signer_role!)) &&
      (data.role==='none' || ['supplier_operator','auditor'].includes(data.role)),403,'FORBIDDEN','Supplier administrators manage supplier operators and auditors only');
    check(target && target.address !== data.wallet && (target.role === data.role || data.role === 'none' && target.active_signer), 403, 'INVALID_SIGNATORY', 'The target must be a verified member wallet for the requested role');
    return {...base,args:call(target.address,data.role), metadata: {bindingId: data.bindingId}};
  });
}

async function confirmedProposal(tx: Queryable, order: Order, ptr: string|null, orgId: string, actor: string, expected: string) {
  check(ptr, 409, 'NO_PROPOSAL', 'There is no matching pending proposal');
  const proposal = await one<Intent>(tx, sql`select * from chain_intents where id=${ptr} and order_id=${order.id} and state='CONFIRMED'`);
  check(proposal && proposal.operation === expected && proposal.org_id !== orgId && proposal.actor_address !== actor, 403, 'COUNTERPARTY_REQUIRED', 'The other party must decide using a different wallet');
  return proposal;
}

export function preparePurchase(tx: Tx, c: Config, who: Identity, key: string, orderId: string, action: Action) {
  return prepare(tx,c,who,key,{orderId,action}, async op => {
    const {order,org,buying} = await getOrder(tx,who.id,orderId,action.orgId,true);
    healthy(order); healthy(org);
    check(org.chain_key && org.chain_revision>0, 409, 'ORGANIZATION_UNREGISTERED', 'Register the organisation on Gno first');
    const signer = await authority(tx,c,who,org.id,action.wallet);
    check(canSign(org.role,buying,action.kind) && canSign(signer.role,buying,action.kind), 403, 'FORBIDDEN', 'Both your member role and signatory role must permit this action');
    check(order.revision === action.revision, 409, 'STALE_REVISION', 'Refresh purchase state before signing');
    const current=order.terms_id ? await acceptedTerms(tx,order) : null;
    const base = {address: action.wallet, orgId: org.id, scope: `order:${order.id}`, orderId,metadata:{version:order.version||1,termsCommitment:current?.commitment??null}};
    const orgKey = org.chain_key;
    if (action.kind === 'create') {
      check(buying && order.agreement === 'DRAFT' && order.supplier_id, 409, 'INVALID_STATE', 'A buyer draft with a supplier is required');
      const supplier = await one<{chain_key: string}>(tx, sql`select chain_key from organizations where id=${order.supplier_id} and chain_revision>0 and not sync_conflict`);
      check(supplier?.chain_key, 409, 'SUPPLIER_WALLET_REQUIRED', 'Supplier must register on Gno');
      const target = `${orgKey}_${order.id}`;
      await tx.execute(sql`update orders set chain_key=${target} where id=${order.id}`);
      const a = await createArtifact(tx,order.id,'terms',1,order.draft);
      return {...base,args: wireArgs(op,'create',orgKey,target,supplier.chain_key,0,a.commitment), metadata: {artifactId:a.id, version:1}};
    }
    check(order.chain_key && ['PENDING_SUPPLIER','AMENDMENT_PENDING','ACCEPTED'].includes(order.agreement), 409, 'INVALID_STATE', 'Purchase is not open');
    if (order.pending_amendment) check(['accept_amendment','reject_amendment'].includes(action.kind), 409, 'AMENDMENT_PENDING', 'Decide the pending amendment first');
    if (order.terminal_intent) check(['close_accept','close_reject','cancel_accept','cancel_reject'].includes(action.kind), 409, 'CLOSURE_PENDING', 'Decide the pending closure or cancellation first');
    const target = order.chain_key;
    const args = (ref = '', digest = '', option = '') => wireArgs(op,action.kind,orgKey,target,ref,action.revision,digest,option);
    const anchored = async (body: unknown, ref = '', option = '', version = order.version) => {
      const a = await createArtifact(tx,order.id,action.kind,version,body);
      return {...base,args: args(ref || (['raise','receive','contest_receipt'].includes(action.kind) ? a.id : ''),a.commitment,option), metadata: {artifactId:a.id,version}};
    };
    switch(action.kind) {
      case 'accept': case 'decline': case 'cancel_offer':
        check(order.agreement === 'PENDING_SUPPLIER',409,'INVALID_STATE','Purchase is not awaiting a supplier decision');
        return {...base,args:args()};
      case 'amend': {
        check(order.agreement !== 'AMENDMENT_PENDING' && !(await confirmedReceipts(tx,order.id)).length &&
          !await one(tx,sql`select 1 from discrepancies where order_id=${order.id} and not resolved limit 1`),409,'INVALID_STATE','Amendments are only possible before receiving or open disputes');
        const a = await createArtifact(tx,order.id,'amendment',order.version+1,action.terms);
        return {...base,args:args('',a.commitment),metadata:{artifactId:a.id,previousStatus:order.agreement,version:order.version+1}};
      }
      case 'accept_amendment': case 'reject_amendment': {
        const proposal = await confirmedProposal(tx,order,order.pending_amendment,org.id,signer.binding.address,'amend');
        return {...base,args:args('',proposal.args[6]),metadata:proposal.metadata};
      }
      case 'receive': {
        activeOrder(order);
        const terms = await acceptedTerms(tx,order);
        validateReceipt(terms.body,action.report);
        return anchored({...action.report,termsId:terms.id,evidence:await documentRefs(tx,order.id,org.id,action.report.documents)});
      }
      case 'ack_receipt': {
        activeOrder(order);
        const receipt = (await confirmedReceipts(tx,order.id)).find(x => x.id===action.receiptId);
        check(receipt && !receipt.acknowledged_by && !receipt.contest_id,409,'INVALID_RECEIPT','Receiving report is unavailable, contested or already acknowledged');
        return {...base,args:args(action.receiptId,receipt.digest)};
      }
      case 'contest_receipt': {
        activeOrder(order);
        const receipt=(await confirmedReceipts(tx,order.id)).find(x=>x.id===action.receiptId);
        check(receipt && !receipt.acknowledged_by && !receipt.contest_id,409,'INVALID_RECEIPT','Receiving report cannot be contested');
        return anchored({...action.details,affected:{type:'receipt',id:receipt.id},type:'condition',issueKeys:[],evidence:await documentRefs(tx,order.id,org.id,action.details.documents)},'',receipt.id);
      }
      case 'raise': {
        activeOrder(order); await assertDiscrepancyInput(tx,order,action.details);
        const staged = await anchored({...action.details,evidence:await documentRefs(tx,order.id,org.id,action.details.documents)});
        return {...staged,metadata:{...staged.metadata,reconciliationId:action.details.reconciliationId ?? null}};
      }
      case 'respond': case 'resolve_propose': {
        activeOrder(order);
        const d = await caseFor(tx,order.id,action.caseId);
        check(!d.resolved && !d.pending_resolution && (action.kind === 'respond' ? d.last_org !== org.id : d.responded),409,'INVALID_DISCREPANCY','Discrepancy is not waiting for this action');
        return anchored({...action.details,evidence:await documentRefs(tx,order.id,org.id,action.details.documents)},action.caseId,
          action.kind === 'resolve_propose' ? action.details.extent : '');
      }
      case 'resolve_accept': case 'resolve_reject': {
        activeOrder(order);
        const d = await caseFor(tx,order.id,action.caseId);
        const p = await confirmedProposal(tx,order,d.pending_resolution,org.id,signer.binding.address,'resolve_propose');
        return {...base,args:args(action.caseId,p.args[6]),metadata:p.metadata};
      }
      case 'close_propose':
        activeOrder(order);
        return anchored({explanation:action.explanation,extent:action.extent,basis:await assertClosure(tx,order,action.extent)},'',action.extent);
      case 'cancel_propose':
        activeOrder(order);
        check(!(await confirmedReceipts(tx,order.id)).length && !await one(tx,sql`select 1 from discrepancies where order_id=${order.id} and not resolved limit 1`) &&
          !await one(tx,sql`select 1 from invoices where order_id=${order.id} limit 1`),409,'INVALID_STATE','Cannot cancel a purchase with receipts, invoices or open discrepancies');
        return anchored({explanation:action.explanation});
      case 'close_accept': case 'close_reject': case 'cancel_accept': case 'cancel_reject': {
        const p = await confirmedProposal(tx,order,order.terminal_intent,org.id,signer.binding.address,action.kind.startsWith('close')?'close_propose':'cancel_propose');
        return {...base,args:args('',p.args[6])};
      }
    }
  });
}

export async function existingDraftCommitment(db: Queryable, orderId: string) {
  return Boolean(await one(db,sql`select 1 from chain_intents i where order_id=${orderId} and operation='create' and ${liveIntent} limit 1`));
}

export async function actorWallets(db: Queryable,c: Config,who: Identity) {
  return all<{id: string; address: string; linked_at: Date; active:boolean}>(db,sql`select id,address,linked_at,active from wallet_bindings where user_id=${who.id} and chain_id=${c.GNO_CHAIN_ID} order by linked_at`);
}

export async function unlinkWallet(tx: Tx,c: Config,who: Identity,bindingId:string) {
  const wallet=await one<Binding>(tx,sql`select id,user_id,address from wallet_bindings where id=${bindingId} and user_id=${who.id} and chain_id=${c.GNO_CHAIN_ID} and active for update`);
  if (!wallet) throw missing();
  const held=await one(tx,sql`select 1 from signatories s where s.binding_id=${bindingId} and s.active
    union all select 1 from organizations o where ${bindingId} in (o.owner_binding_id,o.next_owner_binding_id,o.recovery_binding_id)
    union all select 1 from chain_intents i left join organizations o on o.id=i.org_id where i.chain_id=${c.GNO_CHAIN_ID} and i.realm_path=${c.GNO_REALM_PATH}
      and (i.actor_address=${wallet.address} or i.metadata->>'bindingId'=${bindingId}) and ${liveIntent} and (i.org_id is null or i.order_id is not null or i.revision=o.chain_revision) limit 1`);
  check(!held,409,'WALLET_IN_USE','Revoke or finish the wallet authority and signing requests before unlinking');
  await tx.execute(sql`update wallet_bindings set active=false where id=${bindingId}`);
  return {id:bindingId,active:false};
}
