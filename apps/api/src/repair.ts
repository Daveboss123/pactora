import type { Chain,Observation } from './chain.js';
import type { Config } from './config.js';
import { all,one,sql } from './db.js';
import type { Db,Queryable } from './db.js';
import { applyPurchase,organizationOperations } from './sync.js';
import { activity } from './workspace.js';
import type { Order } from './workspace.js';
import type { Intent } from './intents.js';

type StoredEvent={tx_hash:string;block_height:string;tx_index:number;event_index:number;receipt:string};
async function history(db:Queryable,c:Config,order:Order) {
  return all<StoredEvent>(db,sql`select * from chain_operations where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}
    and split_part(receipt,'|',6)=${order.chain_key}
    and split_part(receipt,'|',4) not in (${sql.join(organizationOperations.map(kind=>sql`${kind}`),sql`,`)})
    order by block_height,tx_index,event_index`);
}

export async function reconcileOrderProjection(db:Db,c:Config,chain:Chain,orderId:string,apply=false) {
  const order=await one<Order>(db,sql`select * from orders where id=${orderId}`);
  if(!order?.chain_key) throw new Error('Order has no registered chain key');
  const entries=await history(db,c,order);
  if(!entries.length) throw new Error('No indexed history; scan chain before repairing');
  await chain.tip(); // Verify the configured network before relying on the snapshot.
  const verified:Observation[]=[];
  let previousHeight=-1;
  let block:Awaited<ReturnType<Chain['block']>>|undefined;
  for (const x of entries) {
    const height=Number(x.block_height);
    if (height!==previousHeight) {block=await chain.block(height); previousHeight=height;}
    const actual=block?.observations.find(v=>v.hash===x.tx_hash && v.wire===x.receipt && v.txIndex===x.tx_index && v.eventIndex===x.event_index);
    if (!actual || await chain.proof(actual.actor,actual.args[0])!==x.receipt) throw new Error('Indexed event is not corroborated by the chain');
    const privateIntent=await one<Intent>(db,sql`select * from chain_intents where id=${actual.args[0]} and order_id=${orderId}
      and actor_address=${actual.actor} and chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
    if (!privateIntent || JSON.stringify(privateIntent.args)!==JSON.stringify(actual.args)) {
      return {orderId,state:'BLOCKED_MISSING_PRIVATE_INTENT',height,hash:actual.hash,operation:actual.args[1]};
    }
    verified.push(actual);
  }
  const snapshot=await chain.snapshot(order.chain_key);
  if (Number(snapshot.split('|')[1])!==verified.length) throw new Error('The indexed history is behind the authoritative realm');

  // Preview runs the same checks as apply, but rolls all writes back.
  const rollback=new Error('preview rollback');
  try {
    await db.transaction(async tx=>{
      await tx.execute(sql`select 1 from chain_cursors where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH} for update`);
      const locked=await one<Order>(tx,sql`select * from orders where id=${orderId} for update`);
      if (!locked || locked.chain_key!==order.chain_key || (await history(tx,c,locked)).length!==verified.length) throw new Error('History changed; retry repair');
      // Only derived projections are rebuilt. Private terms, invoices,
      // source artifacts, chain receipts and append-only activity stay intact.
      await tx.execute(sql`delete from receipts where order_id=${orderId}`);
      await tx.execute(sql`delete from discrepancies where order_id=${orderId}`);
      await tx.execute(sql`update orders set agreement='DRAFT',version=0,revision=0,terms_id=null,pending_amendment=null,terminal_intent=null,sync_conflict=false where id=${orderId}`);
      for (const e of verified) {
        const intent=await one<Intent>(tx,sql`select * from chain_intents where id=${e.args[0]} and order_id=${orderId} and actor_address=${e.actor}`);
        if (!intent || JSON.stringify(intent.args)!==JSON.stringify(e.args) || !await applyPurchase(tx,intent,e,true))
          throw new Error('Private source material failed reconciliation; no repair applied');
        await tx.execute(sql`update chain_intents set state='CONFIRMED',tx_hash=${e.hash},block_height=${e.height},failure=null,updated_at=now() where id=${intent.id}`);
        await tx.execute(sql`update chain_attempts set outcome='EXPECTED',block_height=${e.height} where intent_id=${intent.id} and tx_hash=${e.hash}`);
        await tx.execute(sql`update chain_operations set disposition='PROJECTED' where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH} and tx_hash=${e.hash} and event_index=${e.eventIndex}`);
      }
      const reconciled=await one<{agreement:string;revision:number;version:number;commitment:string;unacknowledged:number;open:number}>(tx,sql`select p.agreement,p.revision,p.version,a.commitment,
        (select count(*)::int from receipts r where r.order_id=p.id and r.acknowledged_by is null and r.decided_by is null) as unacknowledged,
        (select count(*)::int from discrepancies d where d.order_id=p.id and not d.resolved) as open
        from orders p join artifacts a on a.id=p.terms_id where p.id=${orderId}`);
      if (!reconciled || [reconciled.agreement,reconciled.revision,reconciled.version,reconciled.commitment,reconciled.unacknowledged,reconciled.open].join('|')!==snapshot ||
        await chain.snapshot(order.chain_key!)!==snapshot) throw new Error('Rebuilt projection does not match authoritative state; no repair applied');
      if (!apply) throw rollback;
      await activity(tx,'operator.reconciled',null,null,orderId);
    });
  } catch (e) { if (e!==rollback) throw e; }
  return {orderId,state:apply?'REPAIRED':'VERIFIED_PREVIEW',revision:verified.length};
}
