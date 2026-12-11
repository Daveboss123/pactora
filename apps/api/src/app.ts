import Fastify, { LogController } from 'fastify';
import type { FastifyError, FastifyRequest, FastifyReply, HTTPMethods } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import type { Pool } from 'pg';
import type { Config } from './config.js';
import { authRoutes, identityProvider, mailer, memberIdentity } from './auth.js';
import type { Identity, Mail } from './auth.js';
import { all, json, one, sql } from './db.js';
import type { Db } from './db.js';
import { Problem, check, conflict, missing, read } from './errors.js';
import { address, actionSchema, currency,currencyMetadata,digest, invoice, memberRole, mode, opaque, orgAction, profile, terms, text } from './domain.js';
import { activity, authorized, changeMembership, chooseSupplier, claimInvitation, createInvitation, full, getOrder,
  listInvitations,newOrder, newOrganization, organization,reissueInvitation,revokeInvitation,revokeOrderAuditor } from './workspace.js';
import { artifact, approveComparison, caseFor, compareInvoice,comparisonCsv,confirmedReceipts,exportComparison,invoiceFor, orderView, recordInvoice, recordShipment } from './orders.js';
import { actorWallets, existingDraftCommitment, intentStatus,listIntents,observeHash,prepareOrganization,preparePurchase,retireIntent,unlinkWallet,walletChallenge } from './intents.js';
import { blobStore, documentInput, download,listDocuments,maxFile,renewUpload,requestDownload, requestUpload, storeUpload } from './documents.js';
import type { BlobStore } from './documents.js';
import { sha256 } from './commitment.js';
import { chainDiagnostics,ordersFor,relationshipsFor,workQueue } from './views.js';

const base = '/api/v1';
const after = z.string().regex(/^[1-9][0-9]{0,17}$/);
const page = z.strictObject({after: after.optional(), limit: z.coerce.number().int().min(1).max(100).default(30)});
const idPage = z.strictObject({after: opaque.optional(),limit: z.coerce.number().int().min(1).max(100).default(30)});
const email = z.email().max(254).transform(x=>x.toLowerCase());
const secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const userId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const signerSubmission = z.strictObject({hash:z.string().min(42).max(64)});
const signedLink = z.strictObject({expires:z.string().regex(/^\d{10,12}$/),signature:digest});
const orgBody = z.strictObject({orgId:opaque});
const keys = z.string().regex(/^[A-Za-z0-9_-]{16,80}$/);
const params = (r: FastifyRequest) => r.params as Record<string,string>;
const pk = (r: FastifyRequest,key='id') => read(opaque,params(r)[key]);
const payload = <T>(r: FastifyRequest,schema:z.ZodType<T>) => read(schema,r.body);
const idem = (r: FastifyRequest) => read(keys,r.headers['idempotency-key']);

export async function buildApp(deps: {config: Config; db: Db; pool: Pool; mail?: Mail; blobs?: BlobStore; logging?: boolean;
  refresh?: ()=>Promise<void>; catchUp?: ()=>Promise<unknown>}) {
  const {config:c,db,pool} = deps;
  const mail = deps.mail ?? mailer(c), blobs = deps.blobs ?? blobStore(c);
  const auth = identityProvider(pool,c,mail);
  const app = Fastify({logger:deps.logging ?? false, logController:new LogController({disableRequestLogging:true}), bodyLimit:256*1024,
    requestTimeout:15000, trustProxy:true});
  app.addHook('onRequest', (r, reply, done) => {
    reply.headers({'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
      'content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
    if (c.APP_ORIGIN.startsWith('https:')) reply.header('strict-transport-security','max-age=31536000');
    const origin = r.headers.origin;
    const mutating = !['GET','HEAD','OPTIONS'].includes(r.method);
    if (mutating && (origin && origin!==c.APP_ORIGIN || r.headers.cookie && origin!==c.APP_ORIGIN || r.headers['sec-fetch-site']==='cross-site')) {
      done(new Problem(403,'BAD_ORIGIN','A trusted origin is required'));
      return;
    }
    done();
  });
  app.setErrorHandler<FastifyError>((err,req,reply)=> {
    if (err instanceof Problem) return reply.code(err.status).send({error:{code:err.code,message:err.message,issues:err.issues,requestId:req.id}});
    if (err.statusCode && err.statusCode>=400 && err.statusCode<500) {
      // Library errors (for example malformed bodies or auth failures) carry a
      // type and code but no safe message; record only those identifiers.
      req.log.warn({requestId:req.id,errorType:err.name,errorCode:err.code ?? null,errorBodyCode:(err as {body?:{code?:string}}).body?.code ?? null,status:err.statusCode},'request rejected');
      return reply.code(err.statusCode).send({error:{code:`HTTP_${err.statusCode}`,message:'Request could not be accepted',requestId:req.id}});
    }
    req.log.error({requestId:req.id,errorType:err.name},'request failed');
    return reply.code(500).send({error:{code:'INTERNAL_ERROR',message:'Request processing failed',requestId:req.id}});
  });
  app.setNotFoundHandler((r,reply)=>reply.code(404).send({error:{code:'NOT_FOUND',message:'Route not found',requestId:r.id}}));
  app.addContentTypeParser(['application/pdf','image/png','image/jpeg'],{parseAs:'buffer',bodyLimit:maxFile},(_r,body,done)=>done(null,body));
  await app.register(rateLimit,{global:true,max:180,timeWindow:60_000});
  authRoutes(app,auth,c);

  type Context = {r:FastifyRequest; user:Identity; reply:FastifyReply};
  function route(method: HTTPMethods,path:string,handler:(c:Context)=>Promise<unknown>|unknown, limits?:{max:number; body?:number}) {
    app.route({method,url:`${base}${path}`,
      ...(limits ? {config:{rateLimit:{max:limits.max,timeWindow:60_000}},bodyLimit:limits.body} : {}),
      async handler(r,reply) { const user = await memberIdentity(auth,r); const output = await handler({r,user,reply}); return reply.sent ? reply : {data:output}; }
    });
  }

  app.get('/healthz',async (_r, reply)=>{
    try { await db.execute(sql`select 1 from pactora_migrations limit 1`); return {status:'ok'}; }
    catch {return reply.code(503).send({status:'database_unavailable'});}
  });
  app.route({method:['GET','POST'],url:'/internal/sync',handler:async (r,reply)=>{
    const secret=c.CRON_SECRET;
    if (!secret || r.headers.authorization !== `Bearer ${secret}`) return reply.code(404).send({error:{code:'NOT_FOUND',message:'Route not found',requestId:r.id}});
    try {
      const status=await deps.catchUp?.();
      return {status:'ok',sync:status ?? null};
    } catch (error) {
      // A chain or database blip is reported as an explicit failure instead of an
      // opaque 500 so the scheduled caller can log what happened. URLs are redacted
      // because messages can carry the RPC endpoint; no credential is ever included.
      const cause=error as Error;
      const type=cause.name || 'Error';
      const detail=String(cause.message ?? '').replace(/https?:\/\/\S+/g,'[rpc]').replace(/\s+/g,' ').slice(0,180);
      r.log.error({event:'catch_up_failed',type,detail});
      return reply.code(503).send({status:'sync_failed',error:{code:'SYNC_UNAVAILABLE',type,detail},sync:null});
    }
  }});
  const refresh = async () => { if (deps.refresh) await deps.refresh(); };
  route('GET','/me',async ({user})=>({...user,wallets:await actorWallets(db,c,user)}));
  route('GET','/currencies/:code',({r})=>currencyMetadata(read(currency,params(r).code)));
  route('GET','/operator/chain',({user})=>{
    check(c.SUPPORT_EMAILS.includes(user.email),403,'FORBIDDEN','Operator access required');
    return chainDiagnostics(db,c);
  });
  route('GET','/organizations',({user})=>all(db,sql`select o.id,o.profile,o.mode,o.scoped_order_id,o.chain_key,o.chain_revision,o.sync_conflict,m.role
    from organizations o join memberships m on m.org_id=o.id where m.user_id=${user.id} and m.active order by o.id`));
  route('POST','/organizations',({r,user,reply})=>{
    const v=payload(r,z.strictObject({mode,profile})); reply.code(201); return db.transaction(tx=>newOrganization(tx,user,v.profile,v.mode));
  });
  route('GET','/organizations/:org',({r,user})=>organization(db,user,pk(r,'org')));
  route('PATCH','/organizations/:org',({r,user})=>db.transaction(async tx=>{
    const orgId=pk(r,'org'), details=payload(r,profile); const org=await organization(tx,user,orgId,true);
    authorized(org,['owner','admin','supplier_admin']);
    await tx.execute(sql`update organizations set profile=${json(details)} where id=${orgId}`);
    await activity(tx,'organization.updated',orgId,user.id,null);
    return {id:orgId,profile:details};
  }));
  route('GET','/organizations/:org/members',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); authorized(org,['owner','admin','supplier_admin']); full(org);
    return all(db,sql`select m.user_id,u.name,m.role,m.active from memberships m join "user" u on u.id=m.user_id where m.org_id=${org.id} order by u.name`);
  });
  route('PATCH','/organizations/:org/members/:member',({r,user})=>{
    const v=payload(r,z.strictObject({role:memberRole,active:z.boolean()}));
    return db.transaction(tx=>changeMembership(tx,user,pk(r,'org'),read(userId,params(r).member),v.role,v.active));
  });
  route('GET','/organizations/:org/signatories',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); authorized(org,['owner','admin','supplier_admin']);
    return all(db,sql`select w.id,w.address,w.user_id,m.role,s.role as signer_role,s.active,s.tx_hash from wallet_bindings w
      join memberships m on m.user_id=w.user_id and m.org_id=${org.id} and m.active
      left join signatories s on s.org_id=m.org_id and s.binding_id=w.id where w.chain_id=${c.GNO_CHAIN_ID} and w.active order by w.id`);
  });
  route('GET','/organizations/:org/chain-diagnostics',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); authorized(org,['owner','admin','supplier_admin']);
    return chainDiagnostics(db,c,org);
  });
  route('GET','/organizations/:org/work-queue',async ({r,user})=>workQueue(db,await organization(db,user,pk(r,'org')),user.id,read(idPage,r.query)));
  route('POST','/organizations/:org/signing-intents',({r,user})=>db.transaction(tx=>prepareOrganization(tx,c,user,idem(r),pk(r,'org'),payload(r,orgAction))),{max:30});
  route('POST','/wallets/challenges',({r,user})=>db.transaction(tx=>walletChallenge(tx,c,user,idem(r),payload(r,z.strictObject({address})).address)),{max:12});
  route('DELETE','/wallets/:id',({r,user})=>db.transaction(tx=>unlinkWallet(tx,c,user,pk(r))));
  route('GET','/signing-intents',async ({r,user})=>{await refresh();const p=read(idPage,r.query);return listIntents(db,c,user,p.after,p.limit);});
  route('GET','/signing-intents/:id',async ({r,user})=>{await refresh();return intentStatus(db,c,user,pk(r));});
  route('POST','/signing-intents/:id/retire',({r,user})=>db.transaction(tx=>retireIntent(tx,c,user,pk(r))),{max:25});
  route('POST','/signing-intents/:id/reported-transaction',async ({r,user,reply})=>{
    reply.code(202); const result=await db.transaction(tx=>observeHash(tx,c,user,pk(r),payload(r,signerSubmission).hash));
    await refresh(); return result;
  },{max:35});

  async function invitationDelivery(invite:{id:string;token:string},recipient:string,send:boolean) {
    if (!send) return 'NOT_REQUESTED';
    try {
      await mail({to:recipient,subject:'Pactora invitation',text:`Sign in with this email. Use this invitation link: ${c.APP_ORIGIN}/invitations/accept#token=${invite.token}\nIf the client is not yet available, submit the token through the invitation claim API.`});
      await db.execute(sql`update invitations set last_sent_at=now() where id=${invite.id} and token_hash=${sha256(invite.token)}`);
      return 'SENT';
    } catch { return 'UNAVAILABLE'; }
  }
  route('GET','/organizations/:org/invitations',({r,user})=>listInvitations(db,user,pk(r,'org'),
    read(idPage.extend({status:z.enum(['PENDING','CLAIMED','EXPIRED','REVOKED']).optional()}),r.query)));
  route('POST','/organizations/:org/invitations',async ({r,user,reply})=>{
    const options={email,hours:z.number().int().min(1).max(168).default(72),sendEmail:z.boolean().default(false)};
    const v=payload(r,z.discriminatedUnion('kind',[
      z.strictObject({kind:z.literal('supplier'),orderId:opaque.optional(),...options}),
      z.strictObject({kind:z.literal('member'),role:memberRole,...options}),
      z.strictObject({kind:z.literal('auditor'),orderId:opaque,...options})]));
    const created=await db.transaction(tx=>createInvitation(tx,user,pk(r,'org'),v));
    reply.code(201); return {...created,delivery:await invitationDelivery(created,v.email,v.sendEmail)};
  },{max:15});
  route('POST','/organizations/:org/invitations/:invite/reissue',async ({r,user})=>{
    const v=payload(r,z.strictObject({hours:z.number().int().min(1).max(168).default(72),sendEmail:z.boolean().default(false)}));
    const {email,...created}=await db.transaction(tx=>reissueInvitation(tx,user,pk(r,'org'),pk(r,'invite'),v.hours));
    return {...created,delivery:await invitationDelivery(created,email,v.sendEmail)};
  },{max:15});
  route('POST','/invitations/claim',({r,user})=>{
    const v=payload(r,z.strictObject({token:secret,existingOrgId:opaque.optional(),profile:profile.optional(),lightweight:z.boolean().optional()}));
    return db.transaction(tx=>claimInvitation(tx,user,v.token,v));
  },{max:20});
  route('POST','/organizations/:org/invitations/:invite/revoke',({r,user})=>db.transaction(tx=>revokeInvitation(tx,user,pk(r,'org'),pk(r,'invite'))),{max:30});
  route('GET','/organizations/:org/suppliers',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); full(org); const paging=read(idPage,r.query);
    return all(db,sql`select r.id,r.supplier_id,s.profile,s.scoped_order_id from relationships r join organizations s on s.id=r.supplier_id
      where r.buyer_id=${org.id} ${paging.after ? sql`and r.id>${paging.after}`:sql``} order by r.id limit ${paging.limit}`);
  });
  route('GET','/organizations/:org/relationships',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); full(org); return relationshipsFor(db,org,read(idPage,r.query));
  });
  route('GET','/organizations/:org/relationships/:relationship',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); full(org); return relationshipsFor(db,org,{limit:1},pk(r,'relationship'));
  });

  route('GET','/audit-orders',({r,user})=>{const p=read(idPage,r.query);return all(db,sql`select distinct o.id,o.public_reference,o.agreement from order_auditors a join orders o on o.id=a.order_id
    where a.active and a.user_id=${user.id} and o.agreement<>'DRAFT' ${p.after?sql`and o.id>${p.after}`:sql``} order by o.id limit ${p.limit}`);});
  route('GET','/purchase-orders/:id/auditors',async ({r,user})=>{
    const {org,guest,order}=await getOrder(db,user.id,pk(r),read(opaque,(r.query as {orgId?:string}).orgId));
    check(!guest,403,'FORBIDDEN','Guest access cannot manage other auditors'); authorized(org,['owner','admin','supplier_admin']);
    return all(db,sql`select user_id,active from order_auditors where order_id=${order.id} and granting_org=${org.id} order by user_id`);
  });
  route('DELETE','/purchase-orders/:id/auditors/:member',({r,user})=>db.transaction(tx=>
    revokeOrderAuditor(tx,user,pk(r),payload(r,orgBody).orgId,read(userId,params(r).member))));

  route('POST','/purchase-orders',({r,user,reply})=>{
    const v=payload(r,z.strictObject({orgId:opaque,supplierId:opaque.nullable().optional(),terms})); reply.code(201);
    return db.transaction(tx=>newOrder(tx,user,v.orgId,v.supplierId ?? null,v.terms));
  });
  route('GET','/purchase-orders',async ({r,user})=>{
    const v=read(idPage.extend({orgId:opaque,agreement:z.enum(['DRAFT','PENDING_SUPPLIER','AMENDMENT_PENDING','ACCEPTED','CANCELLED','DECLINED','COMPLETED']).optional(),
      q:text(100).optional(),sort:z.enum(['id','newest','oldest']).optional(),side:z.enum(['buyer','supplier']).optional()}),r.query);
    const org=await organization(db,user,v.orgId);
    return ordersFor(db,org,v);
  });
  route('GET','/purchase-orders/:id',async ({r,user})=>{
    const v=read(z.strictObject({orgId:opaque.optional()}),r.query);
    return db.transaction(async tx=>orderView(tx,await getOrder(tx,user.id,pk(r),v.orgId)),{isolationLevel:'repeatable read',accessMode:'read only'});
  });
  route('PATCH','/purchase-orders/:id/draft',({r,user})=>db.transaction(async tx=>{
    const v=payload(r,z.strictObject({orgId:opaque,draftRevision:z.number().int().positive(),terms,supplierId:opaque.nullable().optional()}));
    const {order,org,buying}=await getOrder(tx,user.id,pk(r),v.orgId,true);
    authorized(org,['owner','admin','purchasing']); check(buying,403,'FORBIDDEN','Only the buyer can edit a draft');
    if (order.agreement!=='DRAFT'||order.draft_revision!==v.draftRevision||await existingDraftCommitment(tx,order.id)) throw conflict('Draft revision changed or the terms are already prepared for signature');
    const supplier=v.supplierId===undefined?order.supplier_id:await chooseSupplier(tx,org.id,v.supplierId,order.id);
    await tx.execute(sql`update orders set draft=${json(v.terms)},supplier_id=${supplier},draft_revision=draft_revision+1,updated_at=now() where id=${order.id}`);
    await activity(tx,'order.edited',org.id,user.id,order.id);
    return {id:order.id,draftRevision:order.draft_revision+1};
  }));
  route('POST','/purchase-orders/:id/signing-intents',({r,user})=>db.transaction(tx=>preparePurchase(tx,c,user,idem(r),pk(r),payload(r,actionSchema))),{max:40});
  route('POST','/purchase-orders/:id/shipments',({r,user,reply})=>{
    const {orgId,...details}=payload(r,z.strictObject({orgId:opaque,reference:text(120),expectedOn:z.iso.date(),notes:text(2000).optional()}));
    reply.code(201); return db.transaction(tx=>recordShipment(tx,user,pk(r),orgId,details));
  });
  route('GET','/purchase-orders/:id/shipments',async ({r,user})=>{
    const order=pk(r), p=read(idPage,r.query); await getOrder(db,user.id,order);
    return all(db,sql`select id,reference,expected_on::text as "expectedOn",notes,created_at,false as "chainAnchored" from shipment_notices
      where order_id=${order} ${p.after?sql`and id>${p.after}`:sql``} order by id limit ${p.limit}`);
  });
  route('GET','/purchase-orders/:id/receipts',async ({r,user})=>{
    await getOrder(db,user.id,pk(r)); return confirmedReceipts(db,pk(r));
  });
  route('POST','/purchase-orders/:id/invoices',({r,user,reply})=>{
    const v=payload(r,z.strictObject({orgId:opaque,invoice})); reply.code(201); return db.transaction(tx=>recordInvoice(tx,user,pk(r),v.orgId,v.invoice));
  });
  route('GET','/purchase-orders/:id/invoices',async ({r,user})=>{
    await getOrder(db,user.id,pk(r)); const p=read(idPage,r.query);
    return all(db,sql`select id,version,body,current,supersedes_id,revision_reason,created_at from invoices where order_id=${pk(r)} ${p.after ? sql`and id>${p.after}`:sql``} order by id limit ${p.limit}`);
  });
  route('GET','/purchase-orders/:id/invoices/:invoice',async ({r,user})=>{
    await getOrder(db,user.id,pk(r)); const inv=await invoiceFor(db,pk(r),pk(r,'invoice')); return {id:inv.id,body:inv.body,version:inv.version,current:inv.current,supersedesId:inv.supersedes_id,revisionReason:inv.revision_reason};
  });
  route('POST','/purchase-orders/:id/invoices/:invoice/replacements',({r,user,reply})=>{
    const v=payload(r,z.strictObject({orgId:opaque,invoice,reason:text(1000)})); reply.code(201);
    return db.transaction(tx=>recordInvoice(tx,user,pk(r),v.orgId,v.invoice,{id:pk(r,'invoice'),reason:v.reason}));
  });
  route('POST','/purchase-orders/:id/invoices/:invoice/reconcile',({r,user})=>db.transaction(tx=>compareInvoice(tx,user,pk(r),payload(r,orgBody).orgId,pk(r,'invoice'))));
  route('POST','/purchase-orders/:id/reconciliations/:comparison/review',({r,user})=>db.transaction(tx=>approveComparison(tx,user,pk(r),payload(r,orgBody).orgId,pk(r,'comparison'))));
  route('GET','/purchase-orders/:id/reconciliations',async ({r,user})=>{
    await getOrder(db,user.id,pk(r)); const p=read(idPage,r.query);
    return all(db,sql`select id,invoice_id,terms_id,receipt_ids,invoice_basis,result,confirmed_by is not null as reviewed,created_at from reconciliations where order_id=${pk(r)}
      ${p.after?sql`and id>${p.after}`:sql``} order by id limit ${p.limit}`);
  });
  route('GET','/purchase-orders/:id/reconciliations/:comparison/export',async ({r,user,reply})=>{
    const order=pk(r); await getOrder(db,user.id,order);
    const q=read(z.strictObject({format:z.enum(['json','csv']).default('json')}),r.query);
    const data=await exportComparison(db,order,pk(r,'comparison'));
    if(q.format==='csv') reply.header('content-disposition',`attachment; filename="comparison-${data.id}.csv"`).type('text/csv; charset=utf-8').send(comparisonCsv(data));
    return data;
  });
  route('GET','/purchase-orders/:id/discrepancies',async ({r,user})=>{
    await getOrder(db,user.id,pk(r)); const p=read(idPage,r.query);
    return all(db,sql`select d.id,d.opened_by,d.last_org,d.reconciliation_id,d.resolved,d.responded,d.pending_resolution,a.body,a.commitment
      from discrepancies d join artifacts a on a.id=d.id where d.order_id=${pk(r)} ${p.after?sql`and d.id>${p.after}`:sql``} order by d.id limit ${p.limit}`);
  });
  route('GET','/purchase-orders/:id/discrepancies/:case',async ({r,user})=>{
    const orderId=pk(r),caseId=pk(r,'case'); await getOrder(db,user.id,orderId);
    const detail=await caseFor(db,orderId,caseId), record=await artifact(db,orderId,caseId);
    const timeline=await all(db,sql`select i.operation,i.org_id,i.tx_hash,i.block_height,a.id as artifact_id,a.body,a.commitment
      from chain_intents i left join artifacts a on a.confirmed_by=i.id where i.order_id=${orderId} and i.state='CONFIRMED' and i.args->>4=${caseId}
      order by i.block_height,i.created_at`);
    return {detail,record,timeline};
  });
  route('GET','/purchase-orders/:id/commitments/:artifact',async ({r,user})=>{
    const orderId=pk(r); await getOrder(db,user.id,orderId);
    const row=await one(db,sql`select id,kind,version,commitment,salt,canonical from artifacts where order_id=${orderId} and id=${pk(r,'artifact')} and confirmed_by is not null`);
    if (!row) throw missing(); return row;
  });
  route('GET','/purchase-orders/:id/activity',async ({r,user})=>{
    const orderId=pk(r); await getOrder(db,user.id,orderId); const p=read(page.extend({action:z.string().regex(/^[a-z_.]{1,60}$/).optional()}),r.query);
    return all(db,sql`select a.id,a.order_id,a.org_id,a.action,a.subject,a.tx_hash,a.block_height,a.created_at,g.receipt,g.tx_index,g.event_index
      from activity a left join chain_operations g on g.tx_hash=a.tx_hash and g.op_id=a.chain_op_id and g.chain_id=${c.GNO_CHAIN_ID} and g.realm_path=${c.GNO_REALM_PATH}
      where a.order_id=${orderId} ${p.action?sql`and a.action=${p.action}`:sql``} ${p.after?sql`and a.id>${p.after}::bigint`:sql``} order by a.id limit ${p.limit}`);
  });
  route('GET','/organizations/:org/activity',async ({r,user})=>{
    const org=await organization(db,user,pk(r,'org')); const p=read(page.extend({action:z.string().regex(/^[a-z_.]{1,60}$/).optional()}),r.query);
    return all(db,sql`select id,order_id,action,subject,tx_hash,block_height,created_at from activity where org_id=${org.id}
      ${org.scoped_order_id?sql`and (order_id is null or order_id=${org.scoped_order_id})`:sql``} ${p.action?sql`and action=${p.action}`:sql``} ${p.after?sql`and id>${p.after}::bigint`:sql``} order by id limit ${p.limit}`);
  });

  route('GET','/purchase-orders/:id/documents',({r,user})=>listDocuments(db,user,pk(r),read(idPage,r.query)));
  route('POST','/purchase-orders/:id/documents/upload-intents',({r,user,reply})=>{
    reply.code(201); return db.transaction(tx=>requestUpload(tx,c,user,pk(r),payload(r,documentInput)));
  },{max:20});
  route('PUT','/documents/:id/upload',({r,user})=>db.transaction(tx=>storeUpload(tx,c,blobs,user,pk(r),read(signedLink,r.query),r.headers['content-type'],r.body)),{max:20,body:maxFile});
  route('POST','/documents/:id/renew-upload',({r,user})=>db.transaction(tx=>renewUpload(tx,c,user,pk(r))),{max:20});
  route('GET','/documents/:id/download-url',({r,user})=>requestDownload(db,c,user,pk(r)),{max:40});
  route('GET','/documents/:id/download',async ({r,user,reply})=>{
    const file=await download(db,c,blobs,user,pk(r),read(signedLink,r.query));
    reply.header('content-disposition',file.disposition).type('application/octet-stream').send(file.bytes);
  },{max:40});
  route('GET','/notifications',({r,user})=>{
    const p=read(page,r.query);
    return all(db,sql`select n.id,n.kind,n.order_id,n.read_at,n.created_at from notifications n join orders p on p.id=n.order_id where n.user_id=${user.id}
      and exists(select 1 from memberships m join organizations o on o.id=m.org_id where m.user_id=n.user_id and m.active
        and m.org_id in (p.buyer_id,p.supplier_id) and (o.scoped_order_id is null or o.scoped_order_id=p.id))
      ${p.after?sql`and n.id>${p.after}::bigint`:sql``} order by n.id limit ${p.limit}`);
  });
  route('PATCH','/notifications/:notice/read',async ({r,user})=>{
    const notice=read(after,params(r).notice);
    const row=await one(db,sql`update notifications n set read_at=coalesce(n.read_at,now()) where id=${notice}::bigint and user_id=${user.id}
      and exists(select 1 from orders p join memberships m on m.org_id in (p.buyer_id,p.supplier_id) and m.user_id=n.user_id and m.active
        join organizations o on o.id=m.org_id where p.id=n.order_id and (o.scoped_order_id is null or o.scoped_order_id=p.id)) returning id,read_at`);
    if (!row) throw missing(); return row;
  });
  return app;
}
