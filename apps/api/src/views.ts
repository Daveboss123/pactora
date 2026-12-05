import type { Config } from './config.js';
import { all,one,sql } from './db.js';
import type { Queryable } from './db.js';
import type { Organization } from './workspace.js';
import { liveIntent } from './intent-state.js';
import { missing } from './errors.js';

export type OrderFilters = {after?:string;limit:number;agreement?:string;q?:string;sort?:'id'|'newest'|'oldest';side?:'buyer'|'supplier'};
export async function ordersFor(db:Queryable,org:Organization,f:OrderFilters) {
  const sort=f.sort??'id';
  return all(db,sql`with visible as (
    select p.id,p.buyer_id,p.supplier_id,p.public_reference,p.agreement,p.revision,p.version,p.created_at,p.updated_at,p.sync_conflict
    from orders p join organizations b on b.id=p.buyer_id left join organizations s on s.id=p.supplier_id
    where (p.buyer_id=${org.id} or p.supplier_id=${org.id} and p.agreement<>'DRAFT')
      ${org.scoped_order_id?sql`and p.id=${org.scoped_order_id}`:sql``}
      ${f.side==='buyer'?sql`and p.buyer_id=${org.id}`:f.side==='supplier'?sql`and p.supplier_id=${org.id}`:sql``}
      ${f.agreement?sql`and p.agreement=${f.agreement}`:sql``}
      ${f.q?sql`and (position(lower(${f.q}) in lower(p.public_reference))>0 or position(lower(${f.q}) in lower(case when p.buyer_id=${org.id} then s.profile->>'name' else b.profile->>'name' end))>0)`:sql``}
    ) select * from visible v where true ${!f.after?sql``:sort==='id'?sql`and id>${f.after}`:
    sort==='newest'?sql`and (v.created_at,v.id)<(select created_at,id from visible where id=${f.after})`:
      sql`and (v.created_at,v.id)>(select created_at,id from visible where id=${f.after})`}
    order by ${sort==='id'?sql`id`:sort==='newest'?sql`created_at desc,id desc`:sql`created_at,id`} limit ${f.limit}`);
}

export async function relationshipsFor(db:Queryable,org:Organization,page:{after?:string;limit:number},id?:string) {
  const rows=await all(db,sql`select r.id,r.buyer_id,r.supplier_id,r.created_at,
    case when r.buyer_id=${org.id} then s.profile else b.profile end as counterparty,
    case when r.buyer_id=${org.id} then 'buyer' else 'supplier' end as side,s.scoped_order_id
    from relationships r join organizations b on b.id=r.buyer_id join organizations s on s.id=r.supplier_id
    where ${org.id} in (r.buyer_id,r.supplier_id) ${id?sql`and r.id=${id}`:sql``}
    ${page.after?sql`and r.id>${page.after}`:sql``} order by r.id limit ${page.limit}`);
  if (id && !rows.length) throw missing();
  return id?rows[0]:rows;
}

export async function workQueue(db:Queryable,org:Organization,uid:string,page:{after?:string;limit:number}) {
  if (org.role==='auditor') return [];
  return all(db,sql`select p.id,p.public_reference,p.agreement,p.revision,p.updated_at,p.sync_conflict,
    case when p.buyer_id=${org.id} then 'buyer' else 'supplier' end as side,
    exists(select 1 from chain_intents i where i.order_id=p.id and i.actor_user_id=${uid} and i.org_id=${org.id} and i.revision=p.revision and ${liveIntent}) as own_pending_signature,
    ${org.id}<>p.buyer_id and p.agreement='PENDING_SUPPLIER' as supplier_decision_needed,
    exists(select 1 from chain_intents i where i.id=p.pending_amendment and i.org_id<>${org.id}) as amendment_decision_needed,
    exists(select 1 from chain_intents i where i.id=p.terminal_intent and i.org_id<>${org.id}) as final_decision_needed,
    (select count(*)::int from receipts r where r.order_id=p.id and r.acknowledged_by is null and r.contest_id is null) as unacknowledged_receipts,
    (select count(*)::int from discrepancies d where d.order_id=p.id and not d.resolved) as open_discrepancies,
    (select count(*)::int from notifications n where n.order_id=p.id and n.user_id=${uid} and n.read_at is null) as unread_notifications
    from orders p where (p.buyer_id=${org.id} or p.supplier_id=${org.id} and p.agreement<>'DRAFT')
    and p.agreement not in ('COMPLETED','CANCELLED','DECLINED') ${org.scoped_order_id?sql`and p.id=${org.scoped_order_id}`:sql``}
    ${page.after?sql`and p.id>${page.after}`:sql``} order by p.id limit ${page.limit}`);
}

export async function chainDiagnostics(db:Queryable,c:Config,org?:Organization) {
  const cursor=await one(db,sql`select next_height,observed_tip,last_block_at,last_poll_at,last_poll_error_at,
    greatest(0,observed_tip-next_height+1) as lag_blocks from chain_cursors where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`);
  const intents=await all(db,sql`select state,count(*)::int as count from chain_intents where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}
    ${org?sql`and org_id=${org.id}`:sql``} group by state order by state`);
  const conflicts=org ? await all(db,sql`select id,revision,agreement from orders where sync_conflict and ${org.id} in (buyer_id,supplier_id)
    ${org.scoped_order_id?sql`and id=${org.scoped_order_id}`:sql``} and (buyer_id=${org.id} or agreement<>'DRAFT') order by id limit 50`)
    : await one(db,sql`select (select count(*)::int from orders where sync_conflict) as orders,(select count(*)::int from organizations where sync_conflict) as organizations`);
  return {chainId:c.GNO_CHAIN_ID,realm:c.GNO_REALM_PATH,cursor:cursor??null,intents,conflicts,organizationConflict:org?.sync_conflict??null};
}
