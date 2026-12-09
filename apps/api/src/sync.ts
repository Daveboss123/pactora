import { setTimeout as delay } from 'node:timers/promises';
import type { Block, Chain, Observation } from './chain.js';
import type { Config } from './config.js';
import { all, one, sql } from './db.js';
import type { Db, Tx } from './db.js';
import { commit,id } from './commitment.js';
import { activity } from './workspace.js';
import type { Order } from './workspace.js';
import type { Intent } from './intents.js';
import { advanceExpirations } from './intent-state.js';

export const organizationOperations = ['register','set_wallet','promote_supplier','propose_owner','cancel_owner','accept_owner','set_recovery','recover_owner'];

async function complete(tx: Tx, row: Intent, event: Observation) {
  await tx.execute(sql`update chain_intents set state='CONFIRMED',tx_hash=${event.hash},block_height=${event.height},failure=null,updated_at=now() where id=${row.id}`);
  await tx.execute(sql`update chain_attempts set outcome='EXPECTED',block_height=${event.height} where intent_id=${row.id} and tx_hash=${event.hash}`);
}

async function applyOrganization(tx: Tx, row: Intent, event: Observation): Promise<boolean> {
  const org = await one<{id: string; chain_key: string; chain_revision: number; sync_conflict: boolean; owner_binding_id:string|null; next_owner_binding_id:string|null; recovery_binding_id:string|null}>(tx,sql`select * from organizations where id=${row.org_id} for update`);
  if (!org || org.sync_conflict || org.chain_key !== row.args[2] || org.chain_revision !== row.revision) return false;
  // Do not project a stale grant over a removed/changed local member. It is
  // audited as divergence instead, and the operator cannot forge a new grant.
  const binding=row.metadata.bindingId && await one<{id:string;user_id:string;address:string;role:string}>(tx,sql`select w.id,w.user_id,w.address,m.role
    from wallet_bindings w join memberships m on m.org_id=${org.id} and m.user_id=w.user_id and m.active
    where w.id=${row.metadata.bindingId} and w.active for share of m,w`);
  const grant=async (bindingId:string,role:string)=>tx.execute(sql`insert into signatories(org_id,binding_id,role,tx_hash) values(${org.id},${bindingId},${role},${event.hash})
    on conflict(org_id,binding_id) do update set role=excluded.role,active=true,tx_hash=excluded.tx_hash`);
  switch (row.operation) {
    case 'register':
      if (!binding || binding.address!==event.actor || binding.role!=='owner') return false;
      await grant(binding.id,'owner');
      await tx.execute(sql`update organizations set owner_binding_id=${binding.id} where id=${org.id}`);
      break;
    case 'set_wallet': {
      const role = row.args[7];
      if (!binding || binding.address!==row.args[3] || role!=='none' && binding.role!==role) return false;
      if (role === 'none') await tx.execute(sql`update signatories set active=false,tx_hash=${event.hash} where org_id=${org.id} and binding_id=${row.metadata.bindingId}`);
      else await grant(binding.id,role);
      break;
    }
    case 'promote_supplier':
      await tx.execute(sql`update organizations set scoped_order_id=null where id=${org.id}`);
      break;
    case 'propose_owner':
      if (!binding || binding.address!==row.args[3]) return false;
      await tx.execute(sql`update organizations set next_owner_binding_id=${binding.id} where id=${org.id}`);
      break;
    case 'cancel_owner':
      await tx.execute(sql`update organizations set next_owner_binding_id=null where id=${org.id}`);
      break;
    case 'set_recovery':
      if (row.args[3] && (!binding || binding.role!=='owner' || binding.address!==row.args[3])) return false;
      await tx.execute(sql`update organizations set recovery_binding_id=${binding ? binding.id : null} where id=${org.id}`);
      break;
    case 'accept_owner': case 'recover_owner': {
      const expected=row.operation==='accept_owner'?org.next_owner_binding_id:org.recovery_binding_id;
      if (!binding || binding.id!==expected || binding.address!==event.actor || !org.owner_binding_id) return false;
      await tx.execute(sql`update memberships set role='admin' where org_id=${org.id} and role='owner' and user_id<>${binding.user_id}`);
      await tx.execute(sql`update memberships set role='owner' where org_id=${org.id} and user_id=${binding.user_id}`);
      await tx.execute(sql`update signatories set active=false,tx_hash=${event.hash} where org_id=${org.id} and binding_id=${org.owner_binding_id}`);
      // Authority comes from the nominated wallet; other wallets of the same
      // account are not implicitly elevated.
      await grant(binding.id,'owner');
      await tx.execute(sql`update organizations set owner_binding_id=${binding.id},next_owner_binding_id=null,recovery_binding_id=null where id=${org.id}`);
      break;
    }
    default: return false;
  }
  await tx.execute(sql`update organizations set chain_revision=chain_revision+1 where id=${org.id}`);
  await activity(tx,`gno.${row.operation}`,org.id,row.actor_user_id,null,row.id,{hash:event.hash,height:event.height,op:row.id});
  return true;
}

export async function applyPurchase(tx: Tx, row: Intent, event: Observation, repair=false): Promise<boolean> {
  const o = await one<Order>(tx,sql`select * from orders where id=${row.order_id} for update`);
  if (!o || o.sync_conflict || o.chain_key !== row.args[3] || o.revision !== row.revision) return false;
  let version = o.version, termsId = o.terms_id, amendment = o.pending_amendment, terminal = o.terminal_intent;
  const ref = row.args[4], a = row.metadata.artifactId;
  if (a) {
    const stored=await one<{kind:string;version:number;body:unknown;salt:string;canonical:string;commitment:string}>(tx,sql`select * from artifacts where id=${a} and order_id=${o.id}`);
    if (!stored || stored.commitment!==row.args[6]) return false;
    const proof=commit(stored.kind,a,stored.version,stored.body,stored.salt);
    if (proof.commitment!==stored.commitment || proof.serialized!==stored.canonical) return false;
  } else if (['create','amend','accept_amendment','reject_amendment','receive','raise','contest_receipt','respond','resolve_propose','resolve_accept','resolve_reject','close_propose','cancel_propose'].includes(row.operation)) return false;
  switch (row.operation) {
    case 'create': termsId = a!; version = 1; break;
    case 'amend': amendment = row.id; break;
    case 'accept_amendment': termsId = a!; version++; amendment = null; break;
    case 'reject_amendment': amendment = null; break;
    case 'receive':
      await tx.execute(sql`insert into receipts(id,order_id) values(${ref},${o.id})`);
      break;
    case 'ack_receipt':
      await tx.execute(sql`update receipts set acknowledged_by=${row.id} where id=${ref} and order_id=${o.id}`);
      break;
    case 'raise': case 'contest_receipt':
      await tx.execute(sql`insert into discrepancies(id,order_id,opened_by,last_org,reconciliation_id)
        values(${ref},${o.id},${row.org_id},${row.org_id},${row.metadata.reconciliationId ?? null})`);
      if (row.operation==='contest_receipt') await tx.execute(sql`update receipts set contest_id=${ref} where id=${row.args[7]} and order_id=${o.id}`);
      break;
    case 'respond':
      await tx.execute(sql`update discrepancies set responded=true,last_org=${row.org_id} where id=${ref} and order_id=${o.id}`);
      break;
    case 'resolve_propose':
      await tx.execute(sql`update discrepancies set pending_resolution=${row.id} where id=${ref} and order_id=${o.id}`);
      break;
    case 'resolve_accept': case 'resolve_reject': {
      const proposal = await one<{option: string}>(tx,sql`select c.args->>7 as option from discrepancies d join chain_intents c on c.id=d.pending_resolution where d.id=${ref} and d.order_id=${o.id}`);
      if (!proposal) return false;
      await tx.execute(sql`update discrepancies set pending_resolution=null,resolved=${row.operation==='resolve_accept' && proposal.option==='final'} where id=${ref} and order_id=${o.id}`);
      if (row.operation==='resolve_accept' && proposal.option==='final') await tx.execute(sql`update receipts set decided_by=${row.id} where order_id=${o.id} and contest_id=${ref}`);
      break;
    }
    case 'close_propose': case 'cancel_propose': terminal = row.id; break;
    case 'close_accept': case 'close_reject': case 'cancel_accept': case 'cancel_reject': terminal = null; break;
    case 'accept': case 'decline': case 'cancel_offer': break;
    default: return false;
  }
  if (a) await tx.execute(sql`update artifacts set confirmed_by=${row.id} where id=${a} and order_id=${o.id} and confirmed_by is null`);
  await tx.execute(sql`update orders set agreement=${event.state},revision=revision+1,version=${version},terms_id=${termsId},pending_amendment=${amendment},terminal_intent=${terminal},updated_at=now() where id=${o.id}`);
  if (repair && await one(tx,sql`select 1 from activity where order_id=${o.id} and chain_op_id=${row.id} and tx_hash=${event.hash} and action=${`gno.${row.operation}`}`)) return true;
  const logId = await activity(tx,`gno.${row.operation}`,row.org_id,row.actor_user_id,o.id,a ?? row.id,{hash:event.hash,height:event.height,op:row.id});
  if (repair) return true; // Repair must not resend business notifications.
  await tx.execute(sql`insert into notifications(user_id,activity_id,kind,order_id)
    select distinct m.user_id,${logId}::bigint,${row.operation},${o.id} from memberships m join organizations org on org.id=m.org_id
    where m.active and m.user_id<>${row.actor_user_id} and m.org_id in (${o.buyer_id},${o.supplier_id})
      and (org.scoped_order_id is null or org.scoped_order_id=${o.id}) on conflict do nothing`);
  return true;
}

async function flagDirectAction(tx: Tx, e: Observation) {
  const [op,kind,org,target] = e.args;
  if (kind === 'link') return;
  if (organizationOperations.includes(kind)) {
    const affected = await one<{id: string}>(tx,sql`update organizations set sync_conflict=true where chain_key=${org} returning id`);
    if (affected) await activity(tx,'gno.unmatched',affected.id,null,null,op,{hash:e.hash,height:e.height,op});
  } else {
    const affected = await one<{id: string}>(tx,sql`update orders set sync_conflict=true where chain_key=${target} returning id`);
    if (affected) await activity(tx,'gno.unmatched',null,null,affected.id,op,{hash:e.hash,height:e.height,op});
  }
}

async function project(tx: Tx, c: Config, e: Observation) {
  const seen = await one(tx,sql`select 1 from chain_operations where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}
    and actor_address=${e.actor} and op_id=${e.args[0]}`);
  if (seen) return;
  let disposition = 'UNMATCHED';
  const entry = await one<Intent>(tx,sql`select * from chain_intents where id=${e.args[0]} and actor_address=${e.actor}
    and chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
  if (entry && JSON.stringify(entry.args) === JSON.stringify(e.args)) {
    let updated: boolean;
    if (entry.operation === 'link') {
      const timely = Boolean(entry.sign_until && Math.floor(new Date(e.time).getTime()/1000) < Math.floor(new Date(entry.sign_until).getTime()/1000));
      const existing = timely ? await one<{user_id: string}>(tx,sql`insert into wallet_bindings(id,user_id,chain_id,address)
        values(${id()},${entry.actor_user_id},${entry.chain_id},${e.actor}) on conflict(chain_id,address) do update set active=true,linked_at=now()
        where wallet_bindings.user_id=excluded.user_id and not wallet_bindings.active returning user_id`) : undefined;
      updated = timely && Boolean(existing || await one(tx,sql`select 1 from wallet_bindings where chain_id=${entry.chain_id} and address=${e.actor} and user_id=${entry.actor_user_id} and active`));
      if (!updated) {
        disposition = timely ? 'BINDING_CONFLICT' : 'LATE_WALLET_PROOF';
        await tx.execute(sql`update chain_intents set state='FAILED',failure=${disposition},updated_at=now() where id=${entry.id}`);
      }
    } else updated = entry.order_id ? await applyPurchase(tx,entry,e) : await applyOrganization(tx,entry,e);
    if (updated) { await complete(tx,entry,e); disposition = 'PROJECTED'; }
  }
  if (disposition === 'UNMATCHED') await flagDirectAction(tx,e);
  await tx.execute(sql`insert into chain_operations(chain_id,realm_path,tx_hash,event_index,block_height,tx_index,block_time,op_id,actor_address,receipt,disposition)
    values(${c.GNO_CHAIN_ID},${c.GNO_REALM_PATH},${e.hash},${e.eventIndex},${e.height},${e.txIndex},${e.time},${e.args[0]},${e.actor},${e.wire},${disposition})`);
}

export async function prepareCursor(db: Db, c: Config) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(782090422)`);
    const existing = await one<{chain_id: string; realm_path: string}>(tx,sql`select chain_id,realm_path from chain_cursors limit 1`);
    if (existing && (existing.chain_id !== c.GNO_CHAIN_ID || existing.realm_path !== c.GNO_REALM_PATH)) throw new Error('This database belongs to a different Pactora chain/realm');
    await tx.execute(sql`insert into chain_cursors(chain_id,realm_path,next_height) values(${c.GNO_CHAIN_ID},${c.GNO_REALM_PATH},${c.GNO_START_HEIGHT}) on conflict do nothing`);
  });
}
export async function nextHeight(db: Db, c: Config) {
  const row = await one<{next_height: string}>(db,sql`select next_height from chain_cursors where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
  if (!row) throw new Error('Missing chain cursor; initialise the worker');
  return Number(row.next_height);
}

async function verifiedBlock(chain: Chain, height: number) {
  const block = await chain.block(height);
  for (const e of block.observations) if (await chain.proof(e.actor,e.args[0]) !== e.wire) throw new Error('Committed event not corroborated by immutable realm proof');
  return block;
}

async function ingest(tx: Tx, c: Config, block: Block) {
  for (const event of block.observations) await project(tx,c,event);
  if (!block.transactions.length) return;
  await tx.execute(sql`insert into chain_tx_observations(chain_id,realm_path,tx_hash,block_height,failed)
    select ${c.GNO_CHAIN_ID},${c.GNO_REALM_PATH},t.hash,${block.height},t.failed
    from jsonb_to_recordset(${JSON.stringify(block.transactions)}::jsonb) as t(hash text,failed boolean) on conflict do nothing`);
  const hashes = block.transactions.map(t=>sql`${t.hash}`);
  const pending = await all<{id: string; submitted_hash: string}>(tx,sql`select id,submitted_hash from chain_intents where chain_id=${c.GNO_CHAIN_ID}
    and realm_path=${c.GNO_REALM_PATH} and state in ('SUBMITTED','UNKNOWN') and submitted_hash in (${sql.join(hashes,sql`,`)}) for update`);
  for (const p of pending) {
    const observed = block.transactions.find(t=>t.hash===p.submitted_hash)!;
    const failure = observed.failed ? 'REPORTED_TX_FAILED' : 'EXPECTED_OPERATION_NOT_OBSERVED';
    // The failure is about a reported hash, not proof that its sender signed our intent.
    // A matching successful operation found later still confirms independently.
    await tx.execute(sql`update chain_intents set state='FAILED',failure=${failure},updated_at=now() where id=${p.id}`);
    await tx.execute(sql`update chain_attempts set outcome=${observed.failed?'CHAIN_REJECTED':'OTHER_TRANSACTION'},block_height=${block.height} where intent_id=${p.id} and tx_hash=${p.submitted_hash} and outcome is null`);
  }
}

export async function syncOnce(db: Db, c: Config, chain: Chain, limit = 20, readMode: 'serial' | 'catch-up' = 'serial') {
  const tip = await chain.tip();
  let current = await nextHeight(db,c);
  if (tip<current-1) throw new Error('The RPC has fallen behind the persisted cursor');
  const width = readMode === 'catch-up' ? 4 : 1;
  for (let n=0; current<=tip && n<limit;) {
    const start = current;
    const count = Math.min(width, limit-n, tip-start+1);
    const reads = await Promise.allSettled(Array.from({length:count}, (_,offset) => verifiedBlock(chain,start+offset)));
    for (const [offset, read] of reads.entries()) {
      const height = start+offset;
      // RPC reads can finish out of order. Projection and expiry must follow the durable cursor.
      if (height !== current) break;
      if (read.status === 'rejected') throw read.reason;
      const verified = read.value;
      current = await db.transaction(async tx => {
        const state = (await one<{next_height: string}>(tx,sql`select next_height from chain_cursors where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH} for update`))!;
        if (Number(state.next_height) !== height) return Number(state.next_height);
        await ingest(tx,c,verified);
        await tx.execute(sql`update chain_cursors set next_height=${height+1},last_block_at=greatest(last_block_at,${verified.time}::timestamptz),updated_at=now()
          where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
        await advanceExpirations(tx,c.GNO_CHAIN_ID,c.GNO_REALM_PATH);
        return height+1;
      });
      n++;
    }
  }
  await db.execute(sql`update chain_intents set state='UNKNOWN',failure='AWAITING_CHAIN_EVIDENCE',updated_at=now() where state='SUBMITTED'
    and chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH} and updated_at<now()-interval '2 minutes'`);
  await db.execute(sql`update chain_cursors set observed_tip=greatest(observed_tip,${tip}),last_poll_at=now()
    where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
  return {nextHeight:current,tip,lag:Math.max(0,tip-current+1)};
}

export async function recheckHeight(db: Db,c: Config,chain: Chain,height: number) {
  if (height < c.GNO_START_HEIGHT || height >= await nextHeight(db,c)) throw new Error('Select a height already scanned by the cursor');
  if (await chain.tip() < height) throw new Error('RPC is behind requested height');
  const verified = await verifiedBlock(chain,height);
  await db.transaction(async tx => {
    await tx.execute(sql`select 1 from chain_cursors where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH} for update`);
    await ingest(tx,c,verified);
  });
}

export async function runWorker(db: Db,c: Config,chain: Chain,signal: AbortSignal,log: (event: string, details?: unknown)=>void,
  deliver?: ()=>Promise<void>) {
  let backoff = c.POLL_INTERVAL_MS;
  while (!signal.aborted) {
    try {
      const status = await syncOnce(db,c,chain,20,c.GNO_CHAIN_ID === 'onyx-1' ? 'catch-up' : 'serial');
      if (status.lag > 50) log('chain_index_lag',status);
      backoff = status.lag ? Math.min(750,c.POLL_INTERVAL_MS) : c.POLL_INTERVAL_MS;
    } catch {
      log('chain_poll_failed');
      await db.execute(sql`update chain_cursors set last_poll_error_at=now() where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`).catch(()=>{});
      backoff = Math.min(60000,backoff*2);
    }
    if (deliver) await deliver().catch(()=>log('notification_delivery_failed'));
    await delay(backoff + Math.floor(Math.random()*250), undefined, {signal}).catch(() => {});
  }
}
