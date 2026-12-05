import type { Identity } from './auth.js';
import { all, json, one, sql } from './db.js';
import type { Queryable, Tx } from './db.js';
import { conflict, check, missing } from './errors.js';
import { id, sha256, token } from './commitment.js';
import type { Mode, Profile, Role, Terms } from './domain.js';
import { liveIntent } from './intent-state.js';

export type Organization = {id: string; profile: Profile; mode: Mode; role: Role; scoped_order_id: string|null; chain_key: string|null; chain_revision: number; sync_conflict: boolean;
  owner_binding_id:string|null;next_owner_binding_id:string|null;recovery_binding_id:string|null};
export type Order = {id: string; buyer_id: string; supplier_id: string|null; chain_key: string|null; public_reference: string;
  agreement: string; revision: number; version: number; draft_revision: number; draft: Terms;
  terms_id: string|null; pending_amendment: string|null; terminal_intent: string|null; sync_conflict: boolean};
export type ScopedOrder = {order: Order; org: Organization; buying: boolean; guest?:boolean};
export const managers: readonly Role[] = ['owner','admin'];

export async function organization(db: Queryable, user: Identity, orgId: string, lock = false) {
  const found = await one<Organization>(db, sql`select o.*, m.role from organizations o join memberships m on m.org_id=o.id
    where o.id=${orgId} and m.user_id=${user.id} and m.active ${lock ? sql`for update of o` : sql``}`);
  if (!found) throw missing();
  return found;
}
export function authorized(org: Organization, roles: readonly Role[]) {
  check(roles.includes(org.role), 403, 'FORBIDDEN', 'This organisation role cannot perform the action');
}
export function full(org: Organization) {
  check(!org.scoped_order_id, 403, 'SCOPED_ORGANIZATION', 'This supplier is limited to the invited order');
}
export function healthy(row: {sync_conflict: boolean}) {
  check(!row.sync_conflict, 409, 'CHAIN_DIVERGENCE', 'A direct chain action requires operator reconciliation');
}
export async function getOrder(db: Queryable, uid: string, orderId: string, as?: string, lock = false): Promise<ScopedOrder> {
  const org = await one<Organization>(db, sql`select o.*,m.role from orders p
    join organizations o on o.id=p.buyer_id or o.id=p.supplier_id
    join memberships m on m.org_id=o.id and m.user_id=${uid} and m.active
    where p.id=${orderId} and (o.scoped_order_id is null or o.scoped_order_id=p.id)
    and (o.id=p.buyer_id or p.agreement <> 'DRAFT') ${as ? sql`and o.id=${as}` : sql``} order by (o.id=p.buyer_id) desc limit 1`);
  if (!org) {
    if (lock) throw missing();
    const guest=await one<{order:Order;org:Organization}>(db,sql`select to_jsonb(p) as "order",to_jsonb(o)||'{"role":"auditor"}'::jsonb as org
      from order_auditors a join orders p on p.id=a.order_id join organizations o on o.id=a.granting_org
      where a.user_id=${uid} and a.active and p.id=${orderId} and p.agreement<>'DRAFT'
      ${as?sql`and o.id=${as}`:sql``} order by a.granting_org limit 1`);
    if (!guest) throw missing();
    return {...guest,buying:false,guest:true};
  }
  // Recheck the tenant decision in the row-locking statement; a reassignment or
  // removed membership between queries must not disclose the private order.
  const order = await one<Order & {_role: Role}>(db, sql`select p.*,m.role as _role from orders p join memberships m on m.org_id=${org.id} and m.user_id=${uid} and m.active
    join organizations o on o.id=m.org_id where p.id=${orderId} and (p.buyer_id=m.org_id or p.supplier_id=m.org_id and p.agreement<>'DRAFT')
    and (o.scoped_order_id is null or o.scoped_order_id=p.id) ${lock ? sql`for update of p for share of m` : sql``}`);
  if (!order) throw missing();
  const {_role,...fields} = order;
  return {order:fields, org:{...org,role:_role}, buying: order.buyer_id === org.id};
}

export async function activity(tx: Queryable, action: string, tenant: string|null, actor: string|null, orderId: string|null, subject: string|null = null,
  reference?: {hash: string; height: number; op: string}) {
  return (await one<{id: string}>(tx, sql`insert into activity(order_id,org_id,user_id,action,subject,tx_hash,block_height,chain_op_id)
    values(${orderId},${tenant},${actor},${action},${subject},${reference?.hash ?? null},${reference?.height ?? null},${reference?.op ?? null}) returning id`))!.id;
}

export async function newOrganization(tx: Tx, who: Identity, profile: Profile, mode: Mode, scope: string|null = null) {
  const org = id();
  await tx.execute(sql`insert into organizations(id,profile,mode,scoped_order_id,created_by) values(${org},${json(profile)},${mode},${scope},${who.id})`);
  await tx.execute(sql`insert into memberships(org_id,user_id,role) values(${org},${who.id},'owner')`);
  await activity(tx, 'organization.created', org, who.id, null);
  return {id: org, profile, mode, scopedOrderId: scope};
}

export async function changeMembership(tx: Tx, who: Identity, orgId: string, userId: string, role: Exclude<Role,'owner'>, active: boolean) {
  const org = await organization(tx, who, orgId, true);
  authorized(org, [...managers,'supplier_admin']); full(org); healthy(org);
  const target = await one<{role: Role}>(tx, sql`select role from memberships where org_id=${orgId} and user_id=${userId} for update`);
  if (!target) throw missing();
  check(target.role !== 'owner' && (org.role === 'owner' || target.role !== 'admin' && role !== 'admin'), 403, 'FORBIDDEN', 'Only owners may manage admin membership');
  if (org.role==='supplier_admin') check(org.mode!=='buyer' && supplierDelegated.has(target.role) && supplierDelegated.has(role),403,'FORBIDDEN','Supplier administrators manage supplier operators and auditors only');
  const protectedWallet = await one(tx, sql`select 1 from wallet_bindings w where w.user_id=${userId} and (
    w.id in (${org.next_owner_binding_id},${org.recovery_binding_id}) or
    exists(select 1 from signatories s where s.binding_id=w.id and s.org_id=${orgId} and s.active and (not ${active} or s.role<>${role})) or
    exists(select 1 from chain_intents i where i.org_id=${orgId} and i.operation in ('set_wallet','propose_owner','set_recovery') and i.metadata->>'bindingId'=w.id
      and ${liveIntent} and i.revision=${org.chain_revision} and (i.args->>7)<>'none')) limit 1`);
  if (protectedWallet) throw conflict('Revoke or finish the wallet authorisation on Gno before changing this membership');
  await tx.execute(sql`update memberships set role=${role},active=${active} where org_id=${orgId} and user_id=${userId}`);
  await activity(tx, 'membership.changed', orgId, who.id, null);
  return {userId, role, active};
}

const supplierDelegated=new Set<Role>(['supplier_operator','auditor']);
type InvitationKind='supplier'|'member'|'auditor';
function manageInvite(org:Organization,kind:InvitationKind,role?:Role|null) {
  if (kind==='supplier') {
    full(org); authorized(org,['owner','admin','purchasing']);
    check(org.mode!=='supplier',403,'FORBIDDEN','Only buying organisations invite suppliers');
  } else if (kind==='auditor') authorized(org,['owner','admin','supplier_admin']);
  else {
    full(org); authorized(org,[...managers,'supplier_admin']);
    if (role==='admin') authorized(org,['owner']);
    if (org.role==='supplier_admin') check(org.mode!=='buyer' && role && supplierDelegated.has(role),403,'FORBIDDEN','Supplier administrators invite supplier operators and auditors only');
  }
}
export async function createInvitation(tx: Tx, who: Identity, orgId: string,
  data: {kind: InvitationKind; email: string; hours: number; orderId?: string; role?: Exclude<Role,'owner'>}) {
  // Order workflows consistently acquire the order lock before the org lock.
  if (data.orderId) {
    const scoped = await getOrder(tx, who.id, data.orderId, orgId, true);
    if (data.kind==='supplier') check(scoped.buying && scoped.order.agreement === 'DRAFT' && !scoped.order.supplier_id, 409, 'INVALID_ORDER', 'Order must be a buyer draft without a supplier');
    else check(scoped.order.agreement!=='DRAFT',409,'INVALID_ORDER','Auditors can be invited only to a shared order');
  }
  const org = await organization(tx, who, orgId, true);
  manageInvite(org,data.kind,data.role);
  const invitation = id(), secret = token();
  const row = (await one<{expires_at: Date}>(tx, sql`insert into invitations(id,org_id,email,kind,order_id,invited_role,token_hash,expires_at,created_by)
    values(${invitation},${orgId},${data.email},${data.kind},${data.orderId ?? null},${data.role ?? null},${sha256(secret)}, now() + ${data.hours} * interval '1 hour',${who.id}) returning expires_at`))!;
  await activity(tx, 'invitation.created', orgId, who.id, data.orderId ?? null, invitation);
  return {id: invitation, token: secret, expiresAt: row.expires_at};
}

export async function revokeInvitation(tx: Tx, who: Identity, orgId: string, inviteId: string) {
  const org = await organization(tx, who, orgId);
  const existing=await one<{kind:InvitationKind;invited_role:Role|null}>(tx,sql`select kind,invited_role from invitations where id=${inviteId} and org_id=${orgId} for update`);
  if (!existing) throw missing();
  manageInvite(org,existing.kind,existing.invited_role);
  const result = await one<{id: string}>(tx, sql`update invitations set revoked_at=now() where id=${inviteId} and org_id=${orgId}
    and used_at is null and revoked_at is null returning id`);
  if (!result) throw missing();
  await activity(tx, 'invitation.revoked', orgId, who.id, null, inviteId);
  return {id: inviteId, revoked: true};
}

export async function listInvitations(db:Queryable,who:Identity,orgId:string,page:{after?:string;limit:number;status?:string}) {
  const org=await organization(db,who,orgId);
  authorized(org,['owner','admin','purchasing','supplier_admin']);
  const status=sql`case when revoked_at is not null then 'REVOKED' when used_at is not null then 'CLAIMED' when expires_at<=now() then 'EXPIRED' else 'PENDING' end`;
  return all(db,sql`select id,email,kind,order_id,invited_role,expires_at,last_sent_at,${status} as status from invitations where org_id=${orgId}
    ${org.role==='purchasing'?sql`and kind='supplier'`:org.role==='supplier_admin'?sql`and (kind='auditor' or kind='member' and invited_role in ('supplier_operator','auditor'))`:
      org.role==='admin'?sql`and invited_role is distinct from 'admin'`:sql``}
    ${org.scoped_order_id?sql`and kind='auditor' and order_id=${org.scoped_order_id}`:sql``}
    ${page.status?sql`and (${status})=${page.status}`:sql``} ${page.after?sql`and id>${page.after}`:sql``} order by id limit ${page.limit}`);
}

export async function reissueInvitation(tx:Tx,who:Identity,orgId:string,inviteId:string,hours:number) {
  const org=await organization(tx,who,orgId);
  const record=await one<{email:string;kind:InvitationKind;invited_role:Role|null}>(tx,sql`select email,kind,invited_role from invitations
    where id=${inviteId} and org_id=${orgId} and used_at is null and revoked_at is null for update`);
  if (!record) throw missing();
  manageInvite(org,record.kind,record.invited_role);
  const secret=token();
  const updated=(await one<{expires_at:Date}>(tx,sql`update invitations set token_hash=${sha256(secret)},last_sent_at=null,expires_at=now()+${hours}*interval '1 hour' where id=${inviteId} returning expires_at`))!;
  await activity(tx,'invitation.reissued',orgId,who.id,null,inviteId);
  return {id:inviteId,token:secret,email:record.email,expiresAt:updated.expires_at};
}

export async function claimInvitation(tx: Tx, who: Identity, secret: string,
  input: {existingOrgId?: string; profile?: Profile; lightweight?: boolean}) {
  const record = await one<{id: string; org_id: string; kind: string; invited_role: Exclude<Role,'owner'>|null; order_id: string|null}>(tx,
    sql`select id,org_id,kind,invited_role,order_id from invitations where token_hash=${sha256(secret)} and email=${who.email}
        and expires_at>now() and used_at is null and revoked_at is null for update`);
  check(record, 404, 'INVALID_INVITATION', 'Invitation is unavailable or not assigned to this verified email');
  check(!(input.existingOrgId && input.profile) && !(input.existingOrgId && input.lightweight), 400, 'INVALID_INVITATION', 'Choose only one supplier setup mode');
  let supplier: string | undefined, relationship: string | undefined;
  if (record.kind === 'member') {
    check(!input.existingOrgId && !input.profile && !input.lightweight, 400, 'INVALID_INVITATION', 'Member invitations do not create another organisation');
    if (!await one(tx, sql`insert into memberships(org_id,user_id,role) values(${record.org_id},${who.id},${record.invited_role}) on conflict do nothing returning org_id`))
      throw conflict('Membership already exists; ask an administrator to change access');
  } else if (record.kind==='auditor') {
    check(!input.existingOrgId && !input.profile && !input.lightweight,400,'INVALID_INVITATION','Auditor access does not create or join an organisation');
    check(record.order_id,409,'INVALID_ORDER','Invitation order is unavailable');
    const order=await one<Order>(tx,sql`select * from orders where id=${record.order_id} and agreement<>'DRAFT'
      and ${record.org_id} in (buyer_id,supplier_id) for update`);
    check(order,409,'INVALID_ORDER','Invitation order is unavailable');
    await tx.execute(sql`insert into order_auditors(order_id,user_id,granting_org) values(${record.order_id},${who.id},${record.org_id})
      on conflict(order_id,user_id,granting_org) do update set active=true`);
  } else {
    if (record.order_id) {
      const order = await one<Order>(tx, sql`select * from orders where id=${record.order_id} and buyer_id=${record.org_id} for update`);
      check(order?.agreement === 'DRAFT' && !order.supplier_id, 409, 'INVALID_ORDER', 'Invitation order is no longer available');
    }
    check(!input.lightweight || record.order_id, 400, 'INVITE_SCOPE_REQUIRED', 'Lightweight participation requires a scoped purchase invitation');
    if (input.existingOrgId) {
      const org = await organization(tx, who, input.existingOrgId, true);
      authorized(org, ['owner','admin','supplier_admin']); full(org);
      check(org.id !== record.org_id && org.mode !== 'buyer', 403, 'FORBIDDEN', 'A separate supplier organisation is required');
      supplier = org.id;
    } else {
      check(input.profile, 400, 'PROFILE_REQUIRED', 'New suppliers must enter their business profile');
      supplier = (await newOrganization(tx, who, input.profile, 'supplier', input.lightweight ? record.order_id : null)).id;
    }
    const link = await one<{id: string}>(tx, sql`insert into relationships(id,buyer_id,supplier_id) values(${id()},${record.org_id},${supplier})
      on conflict(buyer_id,supplier_id) do update set supplier_id=excluded.supplier_id returning id`);
    relationship = link!.id;
    if (record.order_id) await tx.execute(sql`update orders set supplier_id=${supplier},draft_revision=draft_revision+1,updated_at=now() where id=${record.order_id}`);
  }
  await tx.execute(sql`update invitations set used_at=now() where id=${record.id}`);
  await activity(tx, 'invitation.accepted', record.org_id, who.id, record.order_id, record.id);
  return {organizationId: record.kind==='auditor'?null:supplier??record.org_id, orderId: record.order_id, relationshipId: relationship};
}

export async function revokeOrderAuditor(tx:Tx,who:Identity,orderId:string,orgId:string,userId:string) {
  const {org}=await getOrder(tx,who.id,orderId,orgId,true);
  authorized(org,['owner','admin','supplier_admin']);
  if (!await one(tx,sql`update order_auditors set active=false where order_id=${orderId} and user_id=${userId} and granting_org=${orgId} and active returning user_id`)) throw missing();
  await activity(tx,'auditor.revoked',orgId,who.id,orderId);
  return {userId,active:false};
}

export async function chooseSupplier(tx: Queryable, buyer: string, supplier: string|null, orderId: string|null) {
  if (!supplier) return null;
  const link = await one(tx, sql`select s.id from relationships r join organizations s on s.id=r.supplier_id where r.buyer_id=${buyer}
    and s.id=${supplier} and (s.scoped_order_id is null or s.scoped_order_id=${orderId})`);
  check(link, 400, 'INVALID_SUPPLIER', 'Choose a supplier with an authorised relationship for this order');
  return supplier;
}

export async function newOrder(tx: Tx, who: Identity, orgId: string, supplierId: string|null, body: Terms) {
  const org = await organization(tx, who, orgId);
  authorized(org, ['owner','admin','purchasing']); full(org);
  check(org.mode !== 'supplier', 403, 'FORBIDDEN', 'A buyer organisation is required');
  const supplier = await chooseSupplier(tx, orgId, supplierId, null);
  const orderId = id(), reference = `PO-${orderId.toUpperCase()}`;
  const order = await one<Order>(tx, sql`insert into orders(id,buyer_id,supplier_id,public_reference,creator_id,draft)
    values(${orderId},${orgId},${supplier},${reference},${who.id},${json(body)}) returning *`);
  await activity(tx, 'order.drafted', orgId, who.id, orderId);
  return order!;
}
