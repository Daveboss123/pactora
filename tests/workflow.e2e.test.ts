import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile,spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import type { HTTPMethods } from 'fastify';
import { buildApp } from '../apps/api/src/app.js';
import { config } from '../apps/api/src/config.js';
import { hashInput,RpcChain } from '../apps/api/src/chain.js';
import type { Args, Chain } from '../apps/api/src/chain.js';
import { migrate, store, one, sql } from '../apps/api/src/db.js';
import { commit,id,sha256 } from '../apps/api/src/commitment.js';
import { deliverNotifications } from '../apps/api/src/notifications.js';
import { nextHeight,prepareCursor,recheckHeight,syncOnce } from '../apps/api/src/sync.js';
import { reconcileOrderProjection } from '../apps/api/src/repair.js';
import { blobStore,cleanupUploads } from '../apps/api/src/documents.js';

const execute = promisify(execFile);
const testDb = process.env.PACTORA_TEST_DATABASE_URL;
const file = resolve('scripts/test-chain.sh').replace(/\\/g,'/').replace(/^([A-Za-z]):/,(m,d:string)=>`/mnt/${d.toLowerCase()}`);
const command = process.platform==='win32' ? 'wsl.exe' : 'bash';
const prefix = process.platform==='win32' ? ['-d',process.env.PACTORA_WSL_DISTRO ?? 'Ubuntu-24.04','--','bash',file] : [file];
const port = process.env.PACTORA_TEST_GNO_PORT ?? '36659';
const origin = 'http://127.0.0.1:3000';
const api = '/api/v1';
const password = 'app-test-only-password_12345';
type User = {id: string; email: string; cookie: string};
type Intent = {id: string; status: string; reason?:string; txHash: string; blockHeight: string; signing:{signer:string;args:Args}};
type Role = 'buyer'|'supplier'|'receiver';

test('PostgreSQL + real local Gno: two businesses sign, reconcile, resolve and reconstruct a purchase',
  {skip: testDb ? false : 'Set PACTORA_TEST_DATABASE_URL to a disposable PostgreSQL database to run signed-chain acceptance',timeout:240_000},async t=>{
    const root = process.platform==='win32' && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA,'Temp','opencode') : tmpdir();
    const scratch = await fs.mkdtemp(join(root,'pactora-e2e-'));
    const poolAdmin = store(testDb!).pool;
    t.after(()=>poolAdmin.end());
    const schema = `it_${id()}`;
    await poolAdmin.query(`CREATE SCHEMA ${schema}`);
    const scoped = new URL(testDb!);
    scoped.searchParams.set('options',`-c search_path=${schema}`);
    const c = config({NODE_ENV:'test',APP_ORIGIN:origin, DATABASE_URL:scoped.href, AUTH_SECRET:`test only ${id()}`,
      DOCUMENT_SECRET:`test only ${id()}`, LOCAL_DOCUMENT_DIR:scratch,GNO_CHAIN_ID:'dev',GNO_REALM_PATH:'gno.land/r/dev/pactora',
      GNO_START_HEIGHT:'1',GNO_RPC_URL:`http://127.0.0.1:${port}`});
    const {db,pool} = store(c.DATABASE_URL);
    t.after(()=>pool.end());
    await migrate(pool); await migrate(pool);
    await prepareCursor(db,c);
    const messages: {to:string; subject:string; text:string}[] = [];
    const appDeps={config:c,db,pool,mail:async (m: typeof messages[number])=>{messages.push(m);}};
    let app = await buildApp(appDeps);
    t.after(()=>app.close());

    // The guarded catch-up endpoint fails closed and reports a chain or database
    // blip explicitly, so the scheduled caller logs a reason instead of a bare 500.
    const syncSecret='test-cron-secret';
    const syncConfig={...c,CRON_SECRET:syncSecret};
    const syncBroken=await buildApp({...appDeps,config:syncConfig,catchUp:async ()=>{ throw new TypeError('rpc unavailable'); }});
    t.after(()=>syncBroken.close());
    assert.equal((await syncBroken.inject({method:'GET',url:'/internal/sync'})).statusCode,404,'no secret is a not-found');
    const syncFailed=await syncBroken.inject({method:'GET',url:'/internal/sync',headers:{authorization:`Bearer ${syncSecret}`}});
    assert.equal(syncFailed.statusCode,503);
    assert.deepEqual(syncFailed.json(),{status:'sync_failed',error:{code:'SYNC_UNAVAILABLE',type:'TypeError',detail:'rpc unavailable'},sync:null});
    const syncHealthy=await buildApp({...appDeps,config:syncConfig,catchUp:async ()=>({lag:12})});
    t.after(()=>syncHealthy.close());
    const syncOk=await syncHealthy.inject({method:'GET',url:'/internal/sync',headers:{authorization:`Bearer ${syncSecret}`}});
    assert.equal(syncOk.statusCode,200);
    assert.deepEqual(syncOk.json(),{status:'ok',sync:{lag:12}});

    const rpc = new RpcChain(c);
    const args = (a:string[])=>[...prefix,...a];
    const {stdout}=await execute(command,args(['init']),{timeout:30_000});
    const home=stdout.trim().split(/\r?\n/)[0];
    assert.ok(home.includes('/tests/gnokey.'),'ephemeral Gno key directory');
    const wallets = {} as Record<Role,string>;
    for(const role of ['buyer','supplier','receiver'] as const) {
      const line=stdout.split(/\r?\n/).find(l=>l.includes(`. ${role} (`));
      const address=line?.match(/addr:\s*(g1[a-z0-9]{38})/)?.[1];
      assert.ok(address,`locally generated address for ${role}`); wallets[role]=address;
    }
    assert.equal(new Set(Object.values(wallets)).size,3);
    const node=spawn(command,args(['serve',home,port]),{stdio:['ignore','pipe','pipe']});
    let output='';
    for (const stream of [node.stdout,node.stderr]) stream?.on('data',val=>{ output=(output+String(val)).slice(-18000); });
    t.after(async ()=>{await execute(command,args(['stop',home,port]),{timeout:8000}).catch(()=>{}); node.kill();});
    const latest = async () => {try{return await rpc.tip();} catch{return null;}};
    for(let n=0;n<60 && await latest()===null && node.exitCode===null;n++) await delay(280);
    assert.notEqual(await latest(),null,`local gnodev did not become ready: ${output.slice(-1500)}`);

    async function call<T=any>(method:HTTPMethods,path:string,user?:User,payload?:unknown,want=200,extra:Record<string,string>={}) {
      const actorIp=user ? `192.0.2.${user.email.startsWith('buyer')?10:user.email.startsWith('supplier')?20:user.email.startsWith('receiver')?30:40}` : '192.0.2.50';
      const r=await app.inject({method,url:path,remoteAddress:actorIp,headers:{origin,...(user?{cookie:user.cookie}:{}),...extra},...(payload!==undefined?{payload:payload as object}:{})});
      assert.equal(r.statusCode,want,`${method} ${path.split('?')[0]} expected ${want}; got ${r.statusCode} ${r.statusCode>=400?r.body:''}`);
      return {body:(r.headers['content-type']?.includes('json')?r.json():r.rawPayload) as T,headers:r.headers};
    }
    const get=async <T=any>(path:string,user:User,want=200)=>(await call<{data:T}>('GET',`${api}${path}`,user,undefined,want)).body.data;
    const post=async <T=any>(path:string,user:User,data:unknown,want=200,h:Record<string,string>={})=>(await call<{data:T}>('POST',`${api}${path}`,user,data,want,h)).body.data;
    async function account(role:string):Promise<User> {
      const email=`${role}@pactora.test`;
      await call('POST',`${api}/auth/sign-up/email`,undefined,{name:role,email,password});
      await call('POST',`${api}/auth/sign-in/email`,undefined,{email,password},403);
      const verification=messages.find(m=>m.to===email && m.subject.startsWith('Verify'));
      assert.ok(verification);
      const url=new URL(verification.text.slice(verification.text.indexOf('http')));
      const verified=await app.inject({method:'GET',url:`${url.pathname}${url.search}`});
      assert.ok([200,302].includes(verified.statusCode),'email was verified by Better Auth');
      return login(email);
    }
    async function login(email:string,pw=password):Promise<User> {
      const logged=await call<{user:{id:string}}>('POST',`${api}/auth/sign-in/email`,undefined,{email,password:pw});
      assert.equal(Object.hasOwn(logged.body,'token'),false,'The login response does not expose the raw session token');
      const cookies=[logged.headers['set-cookie'] ?? []].flat();
      assert.ok(cookies.length);
      assert.ok(cookies.some(cookie=>/HttpOnly/i.test(cookie)));
      return {id:logged.body.user.id,email,cookie:cookies.map(c=>c.split(';')[0]).join('; ')};
    }
    const buyer=await account('buyer'),supplier=await account('supplier'),receiver=await account('receiver'),outsider=await account('outsider');
    await call('POST',`${api}/auth/request-password-reset`,undefined,{email:outsider.email,redirectTo:'/reset-test'});
    const recovery=messages.find(m=>m.to===outsider.email&&m.subject.startsWith('Reset'));
    assert.ok(recovery);
    const recoveryUrl=new URL(recovery.text.slice(recovery.text.indexOf('http')));
    const cb=await app.inject({method:'GET',url:`${recoveryUrl.pathname}${recoveryUrl.search}`});
    assert.equal(cb.statusCode,302);
    const redirected=new URL(cb.headers.location!);
    assert.equal(redirected.origin,origin);
    const recoveryToken=redirected.searchParams.get('token');
    assert.ok(recoveryToken);
    const freshPassword='new-app-test-only-password-078';
    await call('POST',`${api}/auth/reset-password`,undefined,{token:recoveryToken,newPassword:freshPassword});
    await get('/me',outsider,401);
    outsider.cookie=(await login(outsider.email,freshPassword)).cookie;
    const untrusted=await app.inject({method:'POST',url:`${api}/organizations`,headers:{cookie:buyer.cookie,origin:'https://untrusted.invalid'},payload:{}});
    assert.equal(untrusted.statusCode,403);
    await call('GET',`${api}/me`,undefined,undefined,401);
    const info={name:'Isolated test business',country:'NG',businessType:'Wholesale',currency:'NGN',timezone:'Africa/Lagos'};
    const purchaser=await post('/organizations',buyer,{profile:info,mode:'buyer'},201);
    await get(`/organizations/${purchaser.id}`,outsider,404);
    const prepare=async (p:string,u:User,input:unknown,key=id())=>post<Intent>(p,u,input,200,{'idempotency-key':key});
    async function sign(a:Args,alias:Role,wantsFailure=false):Promise<string> {
      const height=(await rpc.tip())+1;
      const encoded=Buffer.from(JSON.stringify(a)).toString('base64url');
      try {
        const r=await execute(command,args(['sign',home,port,alias,encoded]),{timeout:30_000});
        assert.equal(wantsFailure,false,'A transaction expected to fail succeeded');
        const hash=hashInput(r.stdout.match(/TX HASH:\s*([A-Za-z0-9+/=]+)/)?.[1] ?? '');
        assert.ok(hash,'gnokey returned a transaction hash'); return hash;
      } catch(e) {
        if (!wantsFailure) throw e;
        const stdout=(e as {stdout?:string}).stdout ?? '';
        const actualHeight=Number(stdout.match(/HEIGHT:\s*(\d+)/)?.[1]);
        const candidate=hashInput(stdout.match(/TX HASH:\s*([A-Za-z0-9+/=]+)/)?.[1] ?? '');
        if (actualHeight>=height && candidate) {
          const actual=(await rpc.block(actualHeight)).transactions.find(tx=>tx.hash===candidate && tx.failed);
          if (actual) return actual.hash;
        }
        throw new Error('Rejected transaction was not found in the local block results',{cause:e});
      }
    }
    const report=(u:User,i:Intent,hash:string)=>post<Intent>(`/signing-intents/${i.id}/reported-transaction`,u,{hash},202);
    async function drive(u:User,current:Intent,alias:Role,reportHash=true) {
      assert.equal(current.status,'AWAITING_SIGNATURE');
      assert.equal(current.signing.signer,wallets[alias]);
      const hash=await sign(current.signing.args,alias);
      if (reportHash) {
        assert.equal((await report(u,current,hash)).status,'SUBMITTED');
        if (current.signing.args[1]==='register') assert.equal((await report(u,current,hash)).status,'SUBMITTED');
      }
      await syncOnce(db,c,rpc,20,'catch-up');
      const verified=await get<Intent>(`/signing-intents/${current.id}`,u);
      assert.equal(verified.status,'CONFIRMED',`Expected verified ${current.signing.args[1]} (reason: ${verified.reason ?? 'none'})`);
      assert.equal(verified.txHash,hash);
      assert.ok(Number(verified.blockHeight)>0);
      return verified;
    }
    const link = (u:User,alias:Role) => prepare('/wallets/challenges',u,{address:wallets[alias]}).then(i=>drive(u,i,alias,false));
    const orgAction = (u:User,orgId:string,data:unknown) => prepare(`/organizations/${orgId}/signing-intents`,u,data);
    await link(buyer,'buyer');
    await drive(buyer,await orgAction(buyer,purchaser.id,{kind:'register',wallet:wallets.buyer}),'buyer');

    const original={currency:'NGN',dueDate:'2026-12-30',notes:'Private sample agreement',lines:[
      {sku:'A',description:'Cartons',unit:'case',quantity:'10000',unitPriceMinor:'2000'},
      {sku:'B',description:'Boxes',unit:'box',quantity:'3000',unitPriceMinor:'700'}]};
    const purchase=await post('/purchase-orders',buyer,{orgId:purchaser.id,terms:original},201);
    const po=`/purchase-orders/${purchase.id}`;
    const invitePath=`/organizations/${purchaser.id}/invitations`;
    const revoked=await post(invitePath,buyer,{kind:'supplier',email:supplier.email,orderId:purchase.id},201);
    await post(`${invitePath}/${revoked.id}/revoke`,buyer,{});
    await post('/invitations/claim',supplier,{token:revoked.token,profile:info,lightweight:true},404);
    const expired=await post(invitePath,buyer,{kind:'supplier',email:supplier.email,orderId:purchase.id},201);
    await db.execute(sql`update invitations set expires_at=now()-interval '1 second' where id=${expired.id}`);
    await post('/invitations/claim',supplier,{token:expired.token,profile:info,lightweight:true},404);
    const invite=await post(invitePath,buyer,{kind:'supplier',email:supplier.email,orderId:purchase.id},201);
    await post('/invitations/claim',outsider,{token:invite.token,profile:info,lightweight:true},404);
    const counterparty=await post('/invitations/claim',supplier,{token:invite.token,profile:{...info,name:'Isolated supplier'},lightweight:true});
    const supplierId=counterparty.organizationId;
    await post('/invitations/claim',supplier,{token:invite.token,profile:info,lightweight:true},404);
    await get(po,supplier,404);
    await link(supplier,'supplier');
    await drive(supplier,await orgAction(supplier,supplierId,{kind:'register',wallet:wallets.supplier}),'supplier');
    const staff=await post(invitePath,buyer,{kind:'member',email:receiver.email,role:'receiver'},201);
    await post('/invitations/claim',receiver,{token:staff.token});
    await link(receiver,'receiver');
    const binding=(await get('/me',receiver)).wallets[0].id;
    await drive(buyer,await orgAction(buyer,purchaser.id,{kind:'set_wallet',wallet:wallets.buyer,bindingId:binding,role:'receiver',revision:1}),'buyer');

    const stage=(u:User,alias:Role,kind:string,revision:number,extra:Record<string,unknown>={},key=id())=>prepare(`${po}/signing-intents`,u,
      {kind,revision,orgId:alias==='supplier'?supplierId:purchaser.id,wallet:wallets[alias],...extra},key);
    const step=(u:User,alias:Role,kind:string,revision:number,extra:Record<string,unknown>={})=>stage(u,alias,kind,revision,extra).then(i=>drive(u,i,alias));
    c.INTENT_TTL_SECONDS=6;
    const abandoned=await stage(buyer,'buyer','create',0);
    c.INTENT_TTL_SECONDS=600;
    const pending=await post(`/signing-intents/${abandoned.id}/retire`,buyer,{});
    assert.equal(pending.canSign,false);
    assert.ok((await get('/signing-intents',buyer) as Intent[]).some(i=>i.id===abandoned.id));
    const oldDraft=(await get(po,buyer)).draftRevision;
    await call('PATCH',`${api}${po}/draft`,buyer,{orgId:purchaser.id,draftRevision:oldDraft,terms:original},409);
    for (let attempt=0;attempt<15;attempt++) {
      await syncOnce(db,c,rpc);
      if ((await get<Intent>(`/signing-intents/${abandoned.id}`,buyer)).status==='EXPIRED') break;
      await delay(650);
    }
    assert.equal((await get<Intent>(`/signing-intents/${abandoned.id}`,buyer)).status,'EXPIRED');
    await call('PATCH',`${api}${po}/draft`,buyer,{orgId:purchaser.id,draftRevision:oldDraft,terms:original});
    await sign(abandoned.signing.args,'buyer',true);
    await syncOnce(db,c,rpc);
    const key=id();
    const [first,same]=await Promise.all([stage(buyer,'buyer','create',0,{},key),stage(buyer,'buyer','create',0,{},key)]);
    assert.equal(first.id,same.id,'concurrent identical requests create one intent');
    assert.equal((await get(po,buyer)).agreement,'DRAFT');
    await drive(buyer,first,'buyer',false);
    const duplicateSign=await sign(first.signing.args,'buyer',true);
    assert.notEqual(duplicateSign,(await get<Intent>(`/signing-intents/${first.id}`,buyer)).txHash);
    await syncOnce(db,c,rpc);
    assert.equal((await get(po,supplier)).agreement,'PENDING_SUPPLIER');
    await get(po,outsider,404);
    const auditor=await post(invitePath,buyer,{kind:'auditor',email:outsider.email,orderId:purchase.id,sendEmail:true},201);
    assert.equal(auditor.delivery,'SENT');
    const reissued=await post(`${invitePath}/${auditor.id}/reissue`,buyer,{});
    await post('/invitations/claim',outsider,{token:auditor.token},404);
    assert.equal((await get(`${invitePath}?status=PENDING`,buyer))[0].id,auditor.id);
    await post('/invitations/claim',outsider,{token:reissued.token});
    assert.equal((await get('/audit-orders',outsider))[0].id,purchase.id);
    await get(po,outsider);
    await post(`${po}/signing-intents`,outsider,{kind:'accept',orgId:supplierId,wallet:wallets.supplier,revision:1},404,{'idempotency-key':id()});
    await call('DELETE',`${api}${po}/auditors/${outsider.id}`,buyer,{orgId:purchaser.id});
    await get(po,outsider,404);
    assert.ok((await get(`/organizations/${supplierId}/work-queue`,supplier)).some((x:{id:string;supplier_decision_needed:boolean})=>x.id===purchase.id && x.supplier_decision_needed));
    await post(`${po}/signing-intents`,buyer,{kind:'accept',orgId:purchaser.id,wallet:wallets.buyer,revision:1},403,{'idempotency-key':id()});
    await step(supplier,'supplier','accept',1);
    const update={...original,lines:original.lines.map(l=>l.sku==='B'?{...l,unitPriceMinor:'750'}:l)};
    await step(buyer,'buyer','amend',2,{terms:update});
    assert.equal((await get(po,supplier)).pendingTerms.body.lines[1].unitPriceMinor,'750');
    await post(`${po}/signing-intents`,supplier,{kind:'accept_amendment',orgId:supplierId,wallet:wallets.supplier,revision:2},409,{'idempotency-key':id()});
    await step(supplier,'supplier','accept_amendment',3);
    assert.equal((await get(po,buyer)).version,2);
    const shipment=await post(`${po}/shipments`,supplier,{orgId:supplierId,reference:'Expected shipment reference',expectedOn:'2026-12-20'},201);
    assert.equal(shipment.chainAnchored,false);
    assert.equal((await get(`${po}/shipments`,buyer))[0].reference,shipment.reference);
    await get(`${po}/shipments`,outsider,404);

    const bytes=Buffer.from('%PDF-1.4\nLocal synthetic fixture\n%%EOF\n');
    const doc=await post(`${po}/documents/upload-intents`,receiver,{orgId:purchaser.id,filename:'note.pdf',mime:'application/pdf',size:bytes.length,sha256:sha256(bytes)},201);
    const orphan=await post(`${po}/documents/upload-intents`,receiver,{orgId:purchaser.id,filename:'abandoned.pdf',mime:'application/pdf',size:bytes.length,sha256:sha256(bytes)},201);
    await db.execute(sql`update documents set updated_at=now()-interval '25 hours' where id=${orphan.id}`);
    const resumed=await post(`/documents/${doc.id}/renew-upload`,receiver,{});
    assert.equal(resumed.id,doc.id);
    assert.equal(await cleanupUploads(db,blobStore(c)),1);
    assert.equal((await get(`${po}/documents`,receiver))[0].id,doc.id);
    const u=new URL(resumed.url), upload=`${u.pathname}${u.search}`;
    await call('PUT',upload,receiver,Buffer.from('x'.repeat(bytes.length)),400,{'content-type':'application/pdf'});
    await call('PUT',upload,receiver,bytes,200,{'content-type':'application/pdf'});
    await get(`/documents/${doc.id}/download-url`,supplier,404);
    const delivery={reference:'Delivery 01',date:'2026-12-20',documents:[doc.id],lines:[{sku:'A',unit:'case',delivered:'5000',accepted:'4000',damaged:'1000',rejected:'0'}]};
    const r=await step(receiver,'receiver','receive',4,{report:delivery});
    const receiptId=r.signing.args[4];
    assert.equal((await get(po,buyer)).fulfillment,'PARTIALLY_RECEIVED');
    const linkToDoc=await get(`/documents/${doc.id}/download-url`,supplier);
    const dl=new URL(linkToDoc.url);
    assert.deepEqual((await call<Buffer>('GET',`${dl.pathname}${dl.search}`,supplier)).body,bytes);
    await get(`/documents/${doc.id}/download-url`,outsider,404);
    assert.equal((await get(`${po}/documents`,supplier))[0].id,doc.id);
    await step(supplier,'supplier','ack_receipt',5,{receiptId});

    const change=`/organizations/${purchaser.id}/members/${receiver.id}`;
    await call('PATCH',`${api}${change}`,buyer,{role:'receiver',active:false},409);
    await drive(buyer,await orgAction(buyer,purchaser.id,{kind:'set_wallet',wallet:wallets.buyer,bindingId:binding,role:'none',revision:2}),'buyer');
    await call('PATCH',`${api}${change}`,buyer,{role:'receiver',active:false});
    await get(po,receiver,404);
    const failed=await stage(buyer,'buyer','receive',6,{report:{...delivery,documents:[]}});
    const rejected=await sign(failed.signing.args,'receiver',true);
    await report(buyer,failed,rejected);
    const beforeOutage=await nextHeight(db,c);
    const unavailable: Chain={tip:()=>rpc.tip(),block:async()=>{throw new Error('isolated simulated RPC outage');},proof:(...a)=>rpc.proof(...a),snapshot:(a)=>rpc.snapshot(a)};
    await assert.rejects(syncOnce(db,c,unavailable),/simulated RPC outage/);
    assert.equal(await nextHeight(db,c),beforeOutage);
    assert.equal((await get<Intent>(`/signing-intents/${failed.id}`,buyer)).status,'SUBMITTED');
    await db.execute(sql`update chain_intents set updated_at=now()-interval '3 minutes' where id=${failed.id}`);
    await syncOnce(db,c,rpc,0);
    assert.equal((await report(buyer,failed,rejected)).status,'UNKNOWN');
    await syncOnce(db,c,rpc);
    assert.equal((await get<Intent>(`/signing-intents/${failed.id}`,buyer)).reason,'REPORTED_TX_FAILED');
    const late=await stage(buyer,'buyer','receive',6,{report:{...delivery,documents:[]}});
    assert.equal((await report(buyer,late,rejected)).status,'FAILED');
    assert.equal((await get(`/signing-intents/${late.id}`,buyer)).attempts[0].outcome,'CHAIN_REJECTED');
    await call('DELETE',`${api}/wallets/${binding}`,receiver);
    assert.equal((await get('/me',receiver)).wallets[0].active,false);
    await link(receiver,'receiver');
    assert.equal((await get('/me',receiver)).wallets[0].id,binding);

    const inv=await post(`${po}/invoices`,buyer,{orgId:purchaser.id,invoice:{number:'INV-T1',date:'2026-12-20',currency:'NGN',
      subtotalMinor:'12000',taxMinor:'0',feeMinor:'0',totalMinor:'12000',lines:[{sku:'A',unit:'case',quantity:'6000',unitPriceMinor:'2000',taxMinor:'0',lineTotalMinor:'12000'}]}},201);
    const rec=await post(`${po}/invoices/${inv.id}/reconcile`,buyer,{orgId:purchaser.id});
    assert.equal(rec.status,'MISMATCH_FOUND');
    assert.deepEqual(rec.issues.map((i:{key:string})=>i.key),['OVER_RECEIVED:A']);
    await post(`${po}/reconciliations/${rec.id}/review`,buyer,{orgId:purchaser.id});
    // A cross-order duplicate is new evidence; approval cannot silently reuse
    // a snapshot created before that invoice was recorded.
    await drive(supplier,await orgAction(supplier,supplierId,{kind:'promote_supplier',wallet:wallets.supplier,revision:1}),'supplier');
    const second=await post('/purchase-orders',buyer,{orgId:purchaser.id,supplierId,terms:original},201);
    const secondPath=`/purchase-orders/${second.id}`;
    const secondStep=(u:User,alias:Role,kind:string,revision:number,extra={} )=>prepare(`${secondPath}/signing-intents`,u,
      {orgId:alias==='supplier'?supplierId:purchaser.id,wallet:wallets[alias],kind,revision,...extra}).then(i=>drive(u,i,alias));
    await secondStep(buyer,'buyer','create',0);
    await secondStep(supplier,'supplier','accept',1);
    const duplicateInvoice={number:'INV-T1',date:'2026-12-20',currency:'NGN',subtotalMinor:'2000',taxMinor:'0',feeMinor:'0',totalMinor:'2000',
      lines:[{sku:'A',unit:'case',quantity:'1000',unitPriceMinor:'2000',taxMinor:'0',lineTotalMinor:'2000'}]};
    const duplicate=await post(`${secondPath}/invoices`,buyer,{orgId:purchaser.id,invoice:duplicateInvoice},201);
    await post(`${po}/reconciliations/${rec.id}/review`,buyer,{orgId:purchaser.id},409);
    const changed=await post(`${po}/invoices/${inv.id}/reconcile`,buyer,{orgId:purchaser.id});
    assert.equal(changed.issues.some((x:{key:string})=>x.key==='DUPLICATE_INVOICE'),true);
    const replacement=await post(`${secondPath}/invoices/${duplicate.id}/replacements`,buyer,{orgId:purchaser.id,invoice:{...duplicateInvoice,number:'INV-T2'},reason:'Correct invoice number'},201);
    assert.equal(replacement.version,2);
    assert.equal((await get(`${secondPath}/invoices/${duplicate.id}`,buyer)).current,false);
    assert.equal((await post(`${po}/invoices/${inv.id}/reconcile`,buyer,{orgId:purchaser.id})).id,rec.id);
    assert.equal((await get(`${po}/reconciliations/${rec.id}/export`,supplier)).invoiceId,inv.id);
    const csv=await call<Buffer>('GET',`${api}${po}/reconciliations/${rec.id}/export?format=csv`,supplier);
    assert.ok(String(csv.headers['content-type']).startsWith('text/csv'));
    const raised=await step(buyer,'buyer','raise',6,{details:{type:'quantity',affected:{type:'invoice',id:inv.id,sku:'A'},
      summary:'Invoice exceeds accepted quantity',documents:[doc.id],reconciliationId:rec.id,issueKeys:['OVER_RECEIVED:A']}});
    const caseId=raised.signing.args[4];
    await step(supplier,'supplier','respond',7,{caseId,details:{summary:'We agree that two cases were not accepted'}});
    await step(supplier,'supplier','resolve_propose',8,{caseId,details:{outcome:'invoice_correction',extent:'partial',summary:'Correction for the first case'}});
    await step(buyer,'buyer','resolve_accept',9,{caseId});
    assert.equal((await get(`${po}/discrepancies/${caseId}`,buyer)).detail.resolved,false);
    await post(`${po}/signing-intents`,buyer,{kind:'close_propose',orgId:purchaser.id,wallet:wallets.buyer,revision:10,extent:'waive',explanation:'Remaining lines waived'},409,{'idempotency-key':id()});
    await step(supplier,'supplier','resolve_propose',10,{caseId,details:{outcome:'invoice_correction',extent:'final',summary:'Agreed correction for the remaining case'}});
    await step(buyer,'buyer','resolve_accept',11,{caseId});
    await step(buyer,'buyer','close_propose',12,{extent:'waive',explanation:'Both parties close outstanding quantities with a correction.'});
    const final=await step(supplier,'supplier','close_accept',13);
    await recheckHeight(db,c,rpc,Number(final.blockHeight));
    await syncOnce(db,c,rpc);
    await app.close(); app=await buildApp(appDeps);
    const refreshed=await login(supplier.email);
    const state=await get(po,refreshed);
    assert.equal(state.agreement,'COMPLETED');
    assert.equal(state.reconciliation,'RESOLVED');
    assert.equal(await rpc.snapshot(state.chainKey),`COMPLETED|14|2|${state.terms.commitment}|0|0`);
    const saved=await get(`${po}/commitments/${state.terms.id}`,refreshed);
    assert.equal(commit(saved.kind,saved.id,saved.version,JSON.parse(saved.canonical),saved.salt).commitment,saved.commitment);
    const history=await get<any[]>(`${po}/activity?limit=100`,refreshed);
    const shared=history.filter(row=>row.tx_hash);
    assert.equal(shared.length,14);
    await db.execute(sql`update orders set sync_conflict=true where id=${purchase.id}`);
    assert.equal((await reconcileOrderProjection(db,c,rpc,purchase.id)).state,'VERIFIED_PREVIEW');
    assert.equal((await get(po,buyer)).syncConflict,true,'preview did not change derived data');
    assert.equal((await reconcileOrderProjection(db,c,rpc,purchase.id,true)).state,'REPAIRED');
    assert.equal((await get(po,buyer)).syncConflict,false);
    assert.equal((await get(`${po}/activity?action=gno.receive`,supplier)).length,1);
    assert.equal((await get(`/purchase-orders?orgId=${purchaser.id}&q=${purchase.public_reference}&sort=newest`,buyer))[0].id,purchase.id);
    assert.ok((await get(`/organizations/${supplierId}/relationships`,supplier)).some((x:{buyer_id:string})=>x.buyer_id===purchaser.id));
    const otherBuyer=await post('/organizations',receiver,{mode:'buyer',profile:{...info,name:'Second buyer'}},201);
    const otherLink=await post(`/organizations/${otherBuyer.id}/invitations`,receiver,{kind:'supplier',email:supplier.email},201);
    await post('/invitations/claim',supplier,{token:otherLink.token,existingOrgId:supplierId});
    assert.equal((await get(`/organizations/${supplierId}/relationships`,supplier)).length,2);
    const otherSupplier=await post(invitePath,buyer,{kind:'supplier',email:outsider.email},201);
    await post('/invitations/claim',outsider,{token:otherSupplier.token,profile:{...info,name:'Second supplier'}});
    assert.equal((await get(`/organizations/${purchaser.id}/suppliers`,buyer)).length,2);
    c.SUPPORT_EMAILS=['outsider@pactora.test'];
    assert.ok((await get('/operator/chain',outsider)).cursor.last_poll_at);
    await get('/operator/chain',receiver,403);
    await get(`/organizations/${purchaser.id}/chain-diagnostics`,outsider,404);

    const receiptOne=(await secondStep(buyer,'buyer','receive',2,{report:{reference:'First parcel',date:'2026-12-20',lines:[
      {sku:'A',unit:'case',delivered:'5000',accepted:'5000',damaged:'0',rejected:'0'}]}})).signing.args[4];
    assert.equal((await get(secondPath,supplier)).fulfillment,'PARTIALLY_RECEIVED');
    const receiptTwo=(await secondStep(buyer,'buyer','receive',3,{report:{reference:'Second parcel',date:'2026-12-21',lines:[
      {sku:'A',unit:'case',delivered:'5000',accepted:'5000',damaged:'0',rejected:'0'},
      {sku:'B',unit:'box',delivered:'3000',accepted:'3000',damaged:'0',rejected:'0'}]}})).signing.args[4];
    assert.equal((await get(secondPath,supplier)).fulfillment,'RECEIVED');
    const contested=(await secondStep(supplier,'supplier','contest_receipt',4,{receiptId:receiptOne,details:{summary:'Quantity disputed'}})).signing.args[4];
    await secondStep(buyer,'buyer','respond',5,{caseId:contested,details:{summary:'Reviewed delivery evidence'}});
    await secondStep(supplier,'supplier','resolve_propose',6,{caseId:contested,details:{summary:'Confirm reported quantity by resolution',outcome:'no_discrepancy',extent:'final'}});
    await secondStep(buyer,'buyer','resolve_accept',7,{caseId:contested});
    await secondStep(supplier,'supplier','ack_receipt',8,{receiptId:receiptTwo});
    const receiptState=(await get(`${secondPath}/receipts`,supplier)).find((r:{id:string})=>r.id===receiptOne);
    assert.equal(receiptState.acknowledged_by,null); assert.ok(receiptState.decided_by);
    const secondComparison=await post(`${secondPath}/invoices/${replacement.id}/reconcile`,buyer,{orgId:purchaser.id});
    assert.equal(secondComparison.status,'MATCHED');
    await post(`${secondPath}/reconciliations/${secondComparison.id}/review`,buyer,{orgId:purchaser.id});
    await secondStep(buyer,'buyer','close_propose',9,{extent:'complete',explanation:'All goods and the latest invoice reconcile.'});
    await secondStep(supplier,'supplier','close_accept',10);
    assert.equal((await get(secondPath,supplier)).agreement,'COMPLETED');

    await call('PATCH',`${api}${change}`,buyer,{role:'receiver',active:true});
    await drive(buyer,await orgAction(buyer,purchaser.id,{kind:'propose_owner',wallet:wallets.buyer,revision:3,bindingId:binding}),'buyer');
    await drive(receiver,await orgAction(receiver,purchaser.id,{kind:'accept_owner',wallet:wallets.receiver,revision:4}),'receiver');
    assert.equal((await get(`/organizations/${purchaser.id}`,receiver)).role,'owner');
    assert.equal((await get(`/organizations/${purchaser.id}`,buyer)).role,'admin');
    assert.equal(await rpc.walletRole((await get(`/organizations/${purchaser.id}`,receiver)).chain_key,wallets.buyer),'');
    for (const item of shared) {
      const observed=(await rpc.block(Number(item.block_height))).observations.find(event=>event.hash===item.tx_hash && event.wire===item.receipt);
      assert.ok(observed,'entry reconstructs to the exact on-chain event');
      assert.equal(await rpc.proof(observed.actor,observed.args[0]),item.receipt);
      assert.ok(!item.receipt.includes('Private sample agreement'));
    }
    assert.equal((await get('/notifications',supplier)).some((m:{kind:string})=>m.kind==='raise'),true);
    await deliverNotifications(db,c,async()=>{throw new Error('isolated test mail outage');},1);
    const indexed=await one<{count:string}>(db,sql`select count(*) from notifications where email_attempts=1 and email_sent_at is null`);
    assert.equal(indexed?.count,'1');
    await db.execute(sql`update notifications set email_due_at=now()+interval '1 hour' where email_sent_at is null and email_attempts=0`);
    await db.execute(sql`update notifications set email_due_at=now()-interval '1 minute' where email_attempts=1`);
    const delivered: string[]=[];
    await deliverNotifications(db,c,async msg=>{delivered.push(msg.text);},1);
    assert.ok(delivered.length && !delivered[0].includes('INV-T1'));
    const retryDelivered=await one<{count:string}>(db,sql`select count(*) from notifications where email_attempts=1 and email_sent_at is not null`);
    assert.equal(retryDelivered?.count,'1');
    await assert.rejects(db.execute(sql`update activity set action='changed'`));
    t.diagnostic(`LOCAL ONLY — Confirmed Pactora closure: block ${final.blockHeight}, tx ${final.txHash}; ${shared.length} independently verified order transitions`);
});
