// Opt-in synthetic acceptance. Never run against a customer's database or wallet.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { buildApp } from '../dist/apps/api/src/app.js';
import { RpcChain, hashInput } from '../dist/apps/api/src/chain.js';
import { config } from '../dist/apps/api/src/config.js';
import { migrate, store } from '../dist/apps/api/src/db.js';
import { id } from '../dist/apps/api/src/commitment.js';
import { prepareCursor, syncOnce } from '../dist/apps/api/src/sync.js';

const run = promisify(execFile);
const webPath = resolve('scripts/onyx.sh');
const scriptPath = process.platform==='win32' ? webPath.replace(/\\/g,'/').replace(/^([A-Za-z]):/,(_m,d)=>`/mnt/${d.toLowerCase()}`) : webPath;
function cli(...args) {
  return process.platform==='win32' ? run('wsl.exe',['-d',process.env.PACTORA_WSL_DISTRO??'Ubuntu-24.04','--','bash',scriptPath,...args],{timeout:90_000})
    : run('bash',[scriptPath,...args],{timeout:90_000});
}

const database = process.env.PACTORA_ONYX_DATABASE_URL;
const start = Number(process.env.PACTORA_ONYX_DEPLOY_HEIGHT);
const deployHash = hashInput(process.env.PACTORA_ONYX_DEPLOY_HASH??'');
if (!database || !Number.isSafeInteger(start) || start<=0 || !deployHash || process.env.PACTORA_ACCEPT_SYNTHETIC_ONYX!=='yes')
  throw new Error('Set PACTORA_ONYX_DATABASE_URL (disposable database), PACTORA_ONYX_DEPLOY_HEIGHT, PACTORA_ONYX_DEPLOY_HASH and PACTORA_ACCEPT_SYNTHETIC_ONYX=yes');

const resolved = Object.fromEntries((await cli('addresses')).stdout.trim().split(/\r?\n/).map(s=>s.split('=')));
const {PACTORA_ONYX_BUYER:buyerWallet,PACTORA_ONYX_SUPPLIER:supplierWallet,PACTORA_ONYX_REALM:realm} = resolved;
assert.ok(buyerWallet && supplierWallet && buyerWallet!==supplierWallet && realm===`gno.land/r/${buyerWallet}/pactora`);
const origin='http://127.0.0.1:3006', api='/api/v1';
const scratchRoot=process.platform==='win32' && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA,'Temp','opencode') : tmpdir();
const scratch=await mkdtemp(join(scratchRoot,'pactora-onyx-'));
const schema=`onyx_${id()}`;
const admin=store(database).pool;
try { await admin.query(`CREATE SCHEMA ${schema}`); } finally { await admin.end(); }
const scoped=new URL(database);
scoped.searchParams.set('options',`-c search_path=${schema}`);
const output=process.env.PACTORA_ONYX_EVIDENCE ?? 'docs/onyx-acceptance.json';
const c=config({NODE_ENV:'test',APP_ORIGIN:origin,DATABASE_URL:scoped.href,AUTH_SECRET:`isolated ${id()}`,DOCUMENT_SECRET:`isolated ${id()}`,
  LOCAL_DOCUMENT_DIR:scratch,GNO_CHAIN_ID:'onyx-1',GNO_RPC_URL:'https://rpc.onyx.testnets.gno.land:443',GNO_REALM_PATH:realm,GNO_START_HEIGHT:String(start)});
const {db,pool}=store(c.DATABASE_URL);
const rpc=new RpcChain(c);
let app;
try {
  assert.ok(await rpc.tip()>=start,'Onyx deployment height exists');
  assert.ok((await rpc.block(start)).transactions.some(t=>t.hash===deployHash && !t.failed),'deployment transaction committed successfully');
  assert.equal(await rpc.organizationSnapshot(`${buyerWallet}_${'0'.repeat(32)}`),'','deployed realm responds to authoritative state queries');
  await migrate(pool);
  await prepareCursor(db,c);
  const mail=[];
  app=await buildApp({config:c,db,pool,mail:async msg=>{mail.push(msg);}});

  async function call(method,path,{user=null,body,code=200,key}={}) {
    const res=await app.inject({method,url:`${api}${path}`,headers:{origin,...(user?{cookie:user.cookie}:{}),...(key?{'idempotency-key':key}:{})},
      ...(body===undefined?{}:{payload:body})});
    assert.equal(res.statusCode,code,`${method} ${path}: ${res.statusCode>=400?res.body:res.statusCode}`);
    return res;
  }
  async function register(label) {
    const email=`onyx-${label}-${id()}@pactora.test`,password=`test-only-${id()}`;
    await call('POST','/auth/sign-up/email',{body:{name:`Synthetic ${label}`,email,password}});
    const msg=mail.find(e=>e.to===email);
    assert.ok(msg);
    const url=new URL(msg.text.slice(msg.text.indexOf('http')));
    assert.ok([200,302].includes((await app.inject({method:'GET',url:`${url.pathname}${url.search}`})).statusCode));
    return {email,password,...await login(email,password)};
  }
  async function login(email,password) {
    const r=await call('POST','/auth/sign-in/email',{body:{email,password}});
    const cookies=[r.headers['set-cookie']??[]].flat();
    assert.ok(cookies.length);
    return {cookie:cookies.map(v=>v.split(';')[0]).join('; ')};
  }
  const get=async (path,user,code=200)=>(await call('GET',path,{user,code})).json().data;
  const post=async (path,user,body,code=200,key)=>(await call('POST',path,{user,body,code,key})).json().data;
  const buyer=await register('buyer'),supplier=await register('supplier'), outsider=await register('outsider');
  const profile={name:'Synthetic Onyx buyer',country:'NG',businessType:'Wholesale',currency:'NGN',timezone:'Africa/Lagos'};
  const b=await post('/organizations',buyer,{mode:'buyer',profile},201);
  const signed=[];
  async function sign(path,user,alias,body) {
    const i=await post(path,user,body,200,id());
    assert.equal(i.status,'AWAITING_SIGNATURE');
    assert.equal(i.signing.signer,alias==='buyer'?buyerWallet:supplierWallet);
    assert.equal(i.signing.chainId,'onyx-1');
    assert.equal(i.signing.realm,realm);
    const args=i.signing.args;
    const encoded=Buffer.from(JSON.stringify(args)).toString('base64url');
    let broadcast;
    try { broadcast=await cli('call',alias,encoded); }
    catch (error) {
      // It is not safe to assume an RPC timeout means a transaction never ran.
      // Scan once or wait below; do not broadcast the same action again.
      broadcast=error;
      console.error(`CLI did not report success for ${args[1]}; checking committed history once before treating it as unconfirmed.`);
    }
    for(let n=0;n<20;n++) {
      await syncOnce(db,c,rpc,36);
      const found=await get(`/signing-intents/${i.id}`,user);
      if(found.status==='CONFIRMED') {
        const height=Number(found.blockHeight), seen=(await rpc.block(height)).observations.find(e=>e.hash===found.txHash && e.actor===i.signing.signer);
        assert.ok(seen && JSON.stringify(seen.args)===JSON.stringify(args) && await rpc.proof(seen.actor,args[0])===seen.wire);
        const result={action:args[1],actor:seen.actor,hash:seen.hash,height};
        signed.push(result);
        console.log(`${result.action}: confirmed #${height} ${seen.hash}`);
        return {intent:found,args,hash:seen.hash,height};
      }
      if (broadcast instanceof Error && n>=3 && !/timeout|timed out|connection/i.test(String(broadcast.stderr??''))) break;
      await wait(1800);
    }
    throw new Error(`${args[1]} was not confirmed; no automatic rebroadcast. ${broadcast instanceof Error ? broadcast.stderr??broadcast.message : ''}`);
  }
  await sign('/wallets/challenges',buyer,'buyer',{address:buyerWallet});
  await sign(`/organizations/${b.id}/signing-intents`,buyer,'buyer',{kind:'register',wallet:buyerWallet});
  const terms={currency:'NGN',dueDate:'2026-12-30',notes:'Synthetic: no goods, customer or payment',lines:[
    {sku:'CUPS',description:'Training cups',unit:'case',quantity:'10000',unitPriceMinor:'2000'},
    {sku:'TRAYS',description:'Training trays',unit:'box',quantity:'3000',unitPriceMinor:'700'}]};
  const draft=await post('/purchase-orders',buyer,{orgId:b.id,terms},201);
  const order=`/purchase-orders/${draft.id}`;
  const invitation=await post(`/organizations/${b.id}/invitations`,buyer,{kind:'supplier',email:supplier.email,orderId:draft.id},201);
  const s=await post('/invitations/claim',supplier,{token:invitation.token,profile:{...profile,name:'Synthetic Onyx supplier'},lightweight:true});
  await sign('/wallets/challenges',supplier,'supplier',{address:supplierWallet});
  await sign(`/organizations/${s.organizationId}/signing-intents`,supplier,'supplier',{kind:'register',wallet:supplierWallet});
  const stage=(kind,revision,alias,extra={})=>sign(`${order}/signing-intents`,alias==='buyer'?buyer:supplier,alias,{kind,revision,
    orgId:alias==='buyer'?b.id:s.organizationId,wallet:alias==='buyer'?buyerWallet:supplierWallet,...extra});
  await stage('create',0,'buyer');
  await get(order,outsider,404);
  assert.equal((await get(order,supplier)).agreement,'PENDING_SUPPLIER');
  await stage('accept',1,'supplier');
  await stage('amend',2,'buyer',{terms:{...terms,lines:terms.lines.map(x=>x.sku==='TRAYS'?{...x,unitPriceMinor:'750'}:x)}});
  await stage('accept_amendment',3,'supplier');
  const receipt=(await stage('receive',4,'buyer',{report:{reference:'Synthetic partial receipt',date:'2026-12-20',lines:[
    {sku:'CUPS',unit:'case',delivered:'5000',accepted:'4000',damaged:'1000',rejected:'0'}]}})).args[4];
  assert.equal((await get(order,supplier)).fulfillment,'PARTIALLY_RECEIVED');
  await stage('ack_receipt',5,'supplier',{receiptId:receipt});
  const bill=await post(`${order}/invoices`,buyer,{orgId:b.id,invoice:{number:'SYNTHETIC-ONYX-1',date:'2026-12-20',currency:'NGN',subtotalMinor:'12000',taxMinor:'0',feeMinor:'0',totalMinor:'12000',
    lines:[{sku:'CUPS',unit:'case',quantity:'6000',unitPriceMinor:'2000',taxMinor:'0',lineTotalMinor:'12000'}]}},201);
  const comparison=await post(`${order}/invoices/${bill.id}/reconcile`,buyer,{orgId:b.id});
  assert.deepEqual(comparison.issues.map(x=>[x.key,x.expected,x.observed]),[['OVER_RECEIVED:CUPS','4000','6000']]);
  await post(`${order}/reconciliations/${comparison.id}/review`,buyer,{orgId:b.id});
  const caseId=(await stage('raise',6,'buyer',{details:{type:'quantity',affected:{type:'invoice',id:bill.id,sku:'CUPS'},summary:'Synthetic quantity mismatch',reconciliationId:comparison.id,issueKeys:['OVER_RECEIVED:CUPS']}})).args[4];
  await stage('respond',7,'supplier',{caseId,details:{summary:'Synthetic counterparty response'}});
  await stage('resolve_propose',8,'supplier',{caseId,details:{summary:'Synthetic partial correction',outcome:'invoice_correction',extent:'partial'}});
  await stage('resolve_accept',9,'buyer',{caseId});
  assert.equal((await get(`${order}/discrepancies/${caseId}`,supplier)).detail.resolved,false);
  await stage('resolve_propose',10,'supplier',{caseId,details:{summary:'Synthetic final correction',outcome:'invoice_correction',extent:'final'}});
  await stage('resolve_accept',11,'buyer',{caseId});
  await stage('close_propose',12,'buyer',{extent:'waive',explanation:'Synthetic parties agreed to close the remaining quantities'});
  const closing=await stage('close_accept',13,'supplier');
  const view=await get(order,await login(supplier.email,supplier.password));
  assert.equal(view.agreement,'COMPLETED');
  assert.equal(view.reconciliation,'RESOLVED');
  const snapshot=await rpc.snapshot(view.chainKey);
  assert.equal(snapshot,`COMPLETED|14|2|${view.terms.commitment}|0|0`);
  const events=(await get(`${order}/activity?limit=100`,buyer)).filter(x=>x.tx_hash);
  assert.equal(events.length,14);
  for (const event of events) {
    const seen=(await rpc.block(Number(event.block_height))).observations.find(e=>e.hash===event.tx_hash && e.wire===event.receipt);
    assert.ok(seen && await rpc.proof(seen.actor,seen.args[0])===event.receipt);
  }
  await writeFile(output,JSON.stringify({label:'Synthetic Gno Onyx testnet acceptance; no goods, money or customer data',chain:'onyx-1',rpc:c.GNO_RPC_URL,realm,
    deployment:{height:start,hash:deployHash},purchase:view.chainKey,closing:{height:closing.height,hash:closing.hash},snapshot,signedTransactions:signed},null,2)+'\n',{flag:'wx'});
  console.log(`Onyx passed: 14 order transitions; evidence written to ${output}`);
} finally {
  if(app) await app.close();
  await pool.end();
}
