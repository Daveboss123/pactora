import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { actionSchema, address, invoice, memberRole, mode, opaque, orgAction, profile, terms, text } from '../dist/apps/api/src/domain.js';
import { documentInput } from '../dist/apps/api/src/documents.js';

const input = schema => {
  const {$schema, ...out} = z.toJSONSchema(schema,{io:'input',unrepresentable:'any'});
  return out;
};
const obj = z.strictObject;
const email = z.email().max(254);
const org = obj({orgId:opaque});
const starting = z.enum(['DRAFT','PENDING_SUPPLIER','AMENDMENT_PENDING','ACCEPTED','DECLINED','CANCELLED','COMPLETED']);
const q = (name,schema,required=false)=>({name,in:'query',required,schema});
const page = numeric=>[q('after',{type:'string',pattern:numeric?'^[1-9][0-9]{0,17}$':'^[a-f0-9]{32}$'}),q('limit',{type:'integer',minimum:1,maximum:100,default:30})];
const auth = name=>`/auth/${name}`;
const path = {};
const str={type:'string'}, bool={type:'boolean'}, int={type:'integer',minimum:0}, timestamp={type:'string',format:'date-time'};
const hexId=input(opaque), hash={type:'string',pattern:'^[a-f0-9]{64}$'};
const nullable=s=>({anyOf:[s,{type:'null'}]});
const array=items=>({type:'array',items});
const fields=(properties,required=Object.keys(properties))=>({type:'object',properties,required});
const ref=name=>({$ref:`#/components/schemas/${name}`});
const kind={enum:['owner','admin','purchasing','receiver','finance','supplier_admin','supplier_operator','auditor']};
const issue=fields({key:str,type:str,expected:str,observed:str,sources:array(str)});
const purchaseFields={id:hexId,organizationId:hexId,buyerId:hexId,supplierId:nullable(hexId),chainKey:nullable(str),reference:str,
  agreement:input(starting),revision:int,version:int,syncConflict:bool,terms:nullable(ref('TermsRecord')),versions:array(ref('Version')),
  pendingTerms:nullable({type:'object'}),terminal:nullable({type:'object'}),fulfillment:{enum:['NOT_STARTED','PARTIALLY_RECEIVED','RECEIVED']},
  reconciliation:{enum:['NOT_STARTED','MATCHED','MISMATCH_FOUND','UNDER_REVIEW','RESOLUTION_PENDING','RESOLVED']},draft:input(terms),draftRevision:int};
const inviteOptions={email,hours:z.number().int().min(1).max(168).optional(),sendEmail:z.boolean().optional()};
const lastActivity=[q('action',{type:'string',pattern:'^[a-z_.]{1,60}$'}),...page(true)];
const responseByOperation=new Map();
function results(method,schema,...names){for(const name of names) responseByOperation.set(`${method} ${name}`,schema);}
function route(method, name, summary, opts={}) {
  const parameters = [...name.matchAll(/\{([^}]+)\}/g)].map(([,part])=>({name:part,in:'path',required:true,
    schema:{type:'string',...(part==='notice'?{pattern:'^[1-9][0-9]{0,17}$'}:part==='code'?{pattern:'^[A-Z]{3}$'}: ['member','token'].includes(part)?{}:{pattern:'^[a-f0-9]{32}$'})}}));
  parameters.push(...(opts.query ?? []));
  if (opts.sign) parameters.push({name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',pattern:'^[A-Za-z0-9_-]{16,80}$'}});
  const success = opts.code ?? '200';
  const response = opts.redirect ? {description:'Redirect to verified callback'} : opts.file
    ? {description:'Verified attachment bytes',content:{'application/octet-stream':{schema:{type:'string',format:'binary'}}}}
    : {description:opts.description ?? 'Operation result. See API_CONTRACT.md for fields and authority.', content:{'application/json':{schema:opts.raw ? {type:'object'} : {
      type:'object',required:['data'],properties:{data: opts.sign ? ref('SigningIntent') : opts.out ?? {type:'object'}}
    }}}};
  if(opts.csv) response.content['text/csv']={schema:{type:'string'},description:'CSV attachment; untrusted formula prefixes are escaped.'};
  (path[name] ??= {})[method] = {summary,operationId:`${method}_${name.replaceAll(/[^a-zA-Z0-9]+/g,'_').replace(/^_|_$/g,'')}`,parameters,
    ...(opts.public?{security:[]} : {}),
    ...(opts.body?{requestBody:{required:true,content:{'application/json':{schema:input(opts.body)}}}} : opts.upload ? {requestBody:{required:true,
      content:Object.fromEntries(['application/pdf','image/png','image/jpeg'].map(x=>[x,{schema:{type:'string',format:'binary'}}]))}} : {}),
    responses:{[success]:response, default:opts.raw?{description:'Authentication provider or service error'}:{$ref:'#/components/responses/Error'}}};
}
const pub={public:true,raw:true};
const readAuth={raw:true};
const purchase='/purchase-orders/{id}', organization='/organizations/{org}';
const limit=page(false), seq=page(true);
route('get','/healthz','Database readiness',pub);
route('post',auth('sign-up/email'),'Register and request verification',{...pub,body:obj({name:z.string().max(100),email,password:z.string().min(12).max(128)})});
route('get',auth('verify-email'),'Verify the recipient’s email',{...pub,query:[q('token',{type:'string'},true),q('callbackURL',{type:'string'})]});
route('post',auth('sign-in/email'),'Sign in',{...pub,body:obj({email,password:z.string().min(1).max(128)})});
route('post',auth('sign-out'),'Revoke session',readAuth);
route('post',auth('update-user'),'Update own display name',{...readAuth,body:obj({name:z.string().max(100)})});
route('post',auth('send-verification-email'),'Request a new verification email',{...pub,body:obj({email})});
route('post',auth('request-password-reset'),'Request account recovery',{...pub,body:obj({email,redirectTo:z.string().regex(/^\/(?!\/)[A-Za-z0-9/_-]{0,127}$/).optional()})});
route('get',auth('reset-password/{token}'),'Process a password-reset callback',{...pub,redirect:true,code:'302',query:[q('callbackURL',{type:'string'},true)]});
route('post',auth('reset-password'),'Set new password and revoke prior sessions',{...pub,body:obj({token:z.string(),newPassword:z.string().min(12).max(128)})});
route('get','/me','Verified identity and own wallets');
route('get','/currencies/{code}','Minor-unit and quantity rules for a supported currency');
route('post','/organizations','Create an organisation',{body:obj({mode,profile}),code:'201'});
route('get','/organizations','List organisations for the session');
route('get',organization,'View organisation');
route('patch',organization,'Edit private business profile',{body:profile});
route('get',`${organization}/members`,'List members');
route('patch',`${organization}/members/{member}`,'Change application membership',{body:obj({role:memberRole,active:z.boolean()})});
route('get',`${organization}/signatories`,'Read wallet authority projections');
route('get',`${organization}/chain-diagnostics`,'Read chain health and scoped divergence',{out:ref('Diagnostics')});
route('get','/operator/chain','Read aggregate chain health (read-only support)',{out:ref('Diagnostics')});
route('get',`${organization}/work-queue`,'List actionable workspace orders',{query:limit,out:array(ref('WorkQueueItem'))});
route('post',`${organization}/signing-intents`,'Prepare organisation authority transaction',{body:orgAction,sign:true});
route('post','/wallets/challenges','Prepare wallet-control challenge',{body:obj({address}),sign:true});
route('delete','/wallets/{id}','Unlink an unused wallet',{out:fields({id:hexId,active:{const:false}})});
route('get','/signing-intents','Find own intent records',{query:limit,out:array(ref('SigningIntent'))});
route('get','/signing-intents/{id}','Read current intent, attempt history and confirmation status',{out:ref('SigningIntent')});
route('post','/signing-intents/{id}/retire','Mark a request abandoned without relaxing its on-chain deadline',{out:ref('SigningIntent')});
route('post','/signing-intents/{id}/reported-transaction','Report a submission hint',{body:obj({hash:z.string().min(42).max(64)}),code:'202',out:ref('SigningIntent')});
route('post',`${organization}/invitations`,'Issue a scoped supplier, team or transaction-auditor invitation',{body:z.discriminatedUnion('kind',[
  obj({kind:z.literal('supplier'),orderId:opaque.optional(),...inviteOptions}),obj({kind:z.literal('member'),role:memberRole,...inviteOptions}),
  obj({kind:z.literal('auditor'),orderId:opaque,...inviteOptions})]),code:'201',out:ref('IssuedInvitation')});
route('get',`${organization}/invitations`,'List accessible invitation status (no tokens)',{query:[...limit,q('status',{enum:['PENDING','CLAIMED','EXPIRED','REVOKED']})],out:array(ref('InvitationStatus'))});
route('post',`${organization}/invitations/{invite}/reissue`,'Replace an unused invitation token',{body:obj({hours:inviteOptions.hours,sendEmail:inviteOptions.sendEmail}),out:ref('IssuedInvitation')});
route('post','/invitations/claim','Use a single-use invitation',{body:obj({token:z.string().length(43),existingOrgId:opaque.optional(),profile:profile.optional(),lightweight:z.boolean().optional()})});
route('post',`${organization}/invitations/{invite}/revoke`,'Revoke unused invitation');
route('get',`${organization}/suppliers`,'List scoped supplier relationships',{query:limit});
route('get',`${organization}/relationships`,'List authorised buyer/supplier relationships',{query:limit,out:array(ref('Relationship'))});
route('get',`${organization}/relationships/{relationship}`,'View an authorised relationship',{out:ref('Relationship')});
route('get',`${organization}/activity`,'Read organisation audit history',{query:lastActivity,out:array(ref('Activity'))});
route('get','/audit-orders','List transaction-scoped read-only assignments',{query:limit,out:array(fields({id:hexId,public_reference:str,agreement:input(starting)}))});
route('get',`${purchase}/auditors`,'List grants made by the selected counterparty',{query:[q('orgId',hexId,true)],out:array(fields({user_id:str,active:bool}))});
route('delete',`${purchase}/auditors/{member}`,'Revoke a transaction-specific auditor',{body:org,out:fields({userId:str,active:{const:false}})});
route('post','/purchase-orders','Save private draft',{body:obj({orgId:opaque,terms,supplierId:opaque.nullable().optional()}),code:'201'});
route('get','/purchase-orders','List and search orders in active tenant',{query:[q('orgId',input(opaque),true),q('agreement',input(starting)),q('q',{type:'string',maxLength:100}),q('sort',{enum:['id','newest','oldest']}),q('side',{enum:['buyer','supplier']}),...limit],out:array(ref('OrderSummary'))});
route('get',purchase,'Read purchase state and private current terms',{query:[q('orgId',input(opaque))],out:ref('Purchase')});
route('patch',`${purchase}/draft`,'Save new draft revision before signing',{body:obj({orgId:opaque,draftRevision:z.number().int().positive(),terms,supplierId:opaque.nullable().optional()})});
route('post',`${purchase}/signing-intents`,'Prepare a wallet-authorised lifecycle action',{body:actionSchema,sign:true});
route('post',`${purchase}/shipments`,'Record a private expected shipment',{body:obj({orgId:opaque,reference:text(120),expectedOn:z.iso.date(),notes:text(2000).optional()}),code:'201'});
route('get',`${purchase}/shipments`,'List private supplier shipment notices',{query:limit});
route('get',`${purchase}/receipts`,'List confirmed receipt reports');
route('post',`${purchase}/invoices`,'Record an invoice without processing payment',{body:obj({orgId:opaque,invoice}),code:'201'});
route('get',`${purchase}/invoices`,'List current order invoices',{query:limit});
route('get',`${purchase}/invoices/{invoice}`,'Read structured invoice');
route('post',`${purchase}/invoices/{invoice}/replacements`,'Record an immutable replacement for the current invoice',{body:obj({orgId:opaque,invoice,reason:text(1000)}),code:'201',out:ref('InvoiceWritten')});
route('post',`${purchase}/invoices/{invoice}/reconcile`,'Compare invoice, accepted order and receiving',{body:org});
route('get',`${purchase}/reconciliations`,'List comparisons and record bases',{query:limit});
route('post',`${purchase}/reconciliations/{comparison}/review`,'Mark exact comparison reviewed',{body:org});
route('get',`${purchase}/reconciliations/{comparison}/export`,'Export a scoped reconciliation snapshot',{query:[q('format',{enum:['json','csv']})],out:ref('ComparisonExport'),csv:true});
route('get',`${purchase}/discrepancies`,'List discrepancy records',{query:limit});
route('get',`${purchase}/discrepancies/{case}`,'Read verified discrepancy timeline');
route('get',`${purchase}/commitments/{artifact}`,'Retrieve private commitment bytes and salt');
route('get',`${purchase}/activity`,'Reconstruct verified order history',{query:lastActivity,out:array(ref('Activity'))});
route('get',`${purchase}/documents`,'List private order evidence visible to the caller',{query:limit,out:array(ref('Document'))});
route('post',`${purchase}/documents/upload-intents`,'Prepare private evidence upload',{body:documentInput,code:'201'});
const signed=[q('expires',{type:'string'},true),q('signature',{type:'string'},true)];
route('put','/documents/{id}/upload','Upload and verify exact document bytes',{upload:true,query:signed});
route('post','/documents/{id}/renew-upload','Renew the current uploader’s unfinished document',{out:ref('DocumentLink')});
route('get','/documents/{id}/download-url','Prepare short-lived download URL');
route('get','/documents/{id}/download','Retrieve scoped document as attachment',{file:true,query:signed});
route('get','/notifications','List notifications in current scope',{query:seq});
route('patch','/notifications/{notice}/read','Mark own accessible notification read');

results('get',fields({id:str,email:str,name:str,wallets:array(fields({id:hexId,address:input(address),linked_at:timestamp,active:bool}))}),'/me');
results('get',fields({code:str,minorUnits:int,quantityDecimals:{const:3},rounding:{const:'PER_LINE_HALF_UP'}}),'/currencies/{code}');
results('get',array(ref('Organization')),'/organizations'); results('get',ref('Organization'),organization);
results('post',fields({id:hexId,profile:input(profile),mode:input(mode),scopedOrderId:nullable(hexId)}),'/organizations');
results('patch',fields({id:hexId,profile:input(profile)}),organization);
results('get',array(fields({user_id:str,name:str,role:kind,active:bool})),`${organization}/members`);
results('patch',fields({userId:str,role:kind,active:bool}),`${organization}/members/{member}`);
results('get',array(fields({id:hexId,address:input(address),user_id:str,role:kind,signer_role:nullable(kind),active:nullable(bool),tx_hash:nullable(hash)})),`${organization}/signatories`);
results('post',fields({organizationId:nullable(hexId),orderId:nullable(hexId),relationshipId:hexId},['organizationId','orderId']),'/invitations/claim');
results('post',fields({id:hexId,revoked:{const:true}}),`${organization}/invitations/{invite}/revoke`);
results('get',array(fields({id:hexId,supplier_id:hexId,profile:input(profile),scoped_order_id:nullable(hexId)})),`${organization}/suppliers`);
results('post',fields({id:hexId,buyer_id:hexId,supplier_id:nullable(hexId),agreement:{const:'DRAFT'},draft:input(terms),draft_revision:int}),'/purchase-orders');
results('patch',fields({id:hexId,draftRevision:int}),`${purchase}/draft`);
results('post',fields({id:hexId,reference:str,expectedOn:{type:'string',format:'date'},chainAnchored:{const:false}}),`${purchase}/shipments`);
results('get',array(fields({id:hexId,reference:str,expectedOn:{type:'string',format:'date'},notes:nullable(str),created_at:timestamp,chainAnchored:{const:false}})),`${purchase}/shipments`);
results('get',array(fields({id:hexId,body:{type:'object'},digest:hash,acknowledged_by:nullable(hexId),contest_id:nullable(hexId),decided_by:nullable(hexId)})),`${purchase}/receipts`);
results('post',ref('InvoiceWritten'),`${purchase}/invoices`);
results('get',array(fields({id:hexId,version:int,body:input(invoice),current:bool,supersedes_id:nullable(hexId),revision_reason:nullable(str),created_at:timestamp})),`${purchase}/invoices`);
results('get',fields({id:hexId,body:input(invoice),version:int,current:bool,supersedesId:nullable(hexId),revisionReason:nullable(str)}),`${purchase}/invoices/{invoice}`);
results('post',fields({id:hexId,status:{enum:['MATCHED','MISMATCH_FOUND']},issues:array(issue)}),`${purchase}/invoices/{invoice}/reconcile`);
results('get',array(fields({id:hexId,invoice_id:hexId,terms_id:hexId,receipt_ids:array(hexId),invoice_basis:array(hexId),result:fields({status:str,issues:array(issue)}),reviewed:bool,created_at:timestamp})),`${purchase}/reconciliations`);
results('post',fields({id:hexId,reviewed:{const:true}}),`${purchase}/reconciliations/{comparison}/review`);
results('get',array(ref('Discrepancy')),`${purchase}/discrepancies`);
results('get',fields({detail:ref('Discrepancy'),record:ref('TermsRecord'),timeline:array(fields({operation:str,org_id:hexId,tx_hash:hash,block_height:str,artifact_id:nullable(hexId),body:nullable({type:'object'}),commitment:nullable(hash)}))}),`${purchase}/discrepancies/{case}`);
results('get',fields({id:hexId,kind:str,version:int,commitment:hash,salt:hash,canonical:str}),`${purchase}/commitments/{artifact}`);
results('get',array(ref('Document')),`${purchase}/documents`);
results('post',ref('DocumentLink'),`${purchase}/documents/upload-intents`);
results('post',ref('DocumentLink'),'/documents/{id}/renew-upload');
results('put',fields({id:hexId,ready:{const:true}}),'/documents/{id}/upload');
results('get',fields({id:hexId,filename:str,mime:str,size:int,sha256:hash,url:str,expiresAt:timestamp}),'/documents/{id}/download-url');
results('get',array(fields({id:str,kind:str,order_id:hexId,created_at:timestamp,read_at:nullable(timestamp)})),'/notifications');
results('patch',fields({id:str,read_at:timestamp}),'/notifications/{notice}/read');
for (const [p,methods] of Object.entries(path)) for (const [m,op] of Object.entries(methods)) {
  const shape=responseByOperation.get(`${m} ${p}`);
  if(shape) Object.values(op.responses)[0].content['application/json'].schema.properties.data=shape;
}
const paths=Object.fromEntries(Object.entries(path).map(([p,v])=>[p==='/healthz'?p:`/api/v1${p}`,v]));
const spec={openapi:'3.1.0', info:{title:'Pactora Backend',version:'1.0.0', description:'Pactora API v1 and Gno signing wire p2. See API_CONTRACT.md for roles and allowed state transitions.'},
  servers:[{url:'http://127.0.0.1:3000',description:'Local only'}], security:[{session:[]}], paths, components:{
    securitySchemes:{session:{type:'apiKey',in:'cookie',name:'better-auth.session_token',description:'Secure hosted cookie has a security prefix. Mutations require the configured trusted Origin.'}},
    responses:{Error:{description:'Structured application error',content:{'application/json':{schema:{type:'object',required:['error'],properties:{
      error:{type:'object',required:['code','message','requestId'],properties:{code:{type:'string'},message:{type:'string'},requestId:{type:'string'},issues:{type:'array'}}}}}}}}},
    schemas:{
      SigningIntent:fields({id:hexId,status:{enum:['PREPARED','AWAITING_SIGNATURE','SUBMITTED','UNKNOWN','FAILED','CONFIRMED','EXPIRED']},
        reportedHash:nullable(hash),txHash:nullable(hash),blockHeight:nullable(str),reason:nullable(str),signUntil:nullable(timestamp),retireRequestedAt:nullable(timestamp),canSign:bool,
        preview:fields({action:str,organizationId:nullable(hexId),orderId:nullable(hexId),revision:int,version:nullable(int),commitment:nullable(hash)}),
        signing:fields({chainId:str,rpc:str,signer:input(address),realm:str,function:{const:'Apply'},gnoConnectPath:str,send:{const:''},
          args:{type:'array',description:'Exactly op, kind, org, target, ref, revision, digest, option, UTC Unix deadline in seconds; including empty strings.',minItems:9,maxItems:9,items:str}}),
        attempts:array(fields({tx_hash:hash,reported_at:timestamp,block_height:nullable(str),outcome:nullable({enum:['EXPECTED','CHAIN_REJECTED','OTHER_TRANSACTION']})}))},
      ['id','status','reportedHash','txHash','blockHeight','reason','signUntil','retireRequestedAt','canSign','preview','signing']),
      Purchase:fields(purchaseFields,Object.keys(purchaseFields).filter(k=>!['draft','draftRevision'].includes(k))),
      TermsRecord:fields({id:hexId,kind:str,version:int,body:{type:'object'},commitment:hash}),
      Version:fields({id:hexId,kind:str,version:int,commitment:hash}),
      OrderSummary:fields({id:hexId,buyer_id:hexId,supplier_id:nullable(hexId),public_reference:str,agreement:input(starting),revision:int,version:int,created_at:timestamp,updated_at:timestamp,sync_conflict:bool}),
      Organization:fields({id:hexId,role:kind,profile:input(profile),mode:input(mode),scoped_order_id:nullable(hexId),chain_key:nullable(str),chain_revision:int,sync_conflict:bool}),
      InvoiceWritten:fields({id:hexId,version:int,supersedesId:nullable(hexId)}),
      ComparisonExport:fields({id:hexId,invoiceId:hexId,termsId:hexId,receiptIds:array(hexId),invoiceIds:array(hexId),reviewed:bool,status:str,issues:array(issue)}),
      IssuedInvitation:fields({id:hexId,token:str,expiresAt:timestamp,delivery:{enum:['NOT_REQUESTED','SENT','UNAVAILABLE']}}),
      InvitationStatus:fields({id:hexId,email:str,kind:{enum:['supplier','member','auditor']},order_id:nullable(hexId),invited_role:nullable(kind),expires_at:timestamp,last_sent_at:nullable(timestamp),status:{enum:['PENDING','CLAIMED','EXPIRED','REVOKED']}}),
      Relationship:fields({id:hexId,buyer_id:hexId,supplier_id:hexId,side:str,counterparty:input(profile),scoped_order_id:nullable(hexId),created_at:timestamp}),
      Activity:fields({id:str,action:str,order_id:nullable(hexId),subject:nullable(hexId),tx_hash:nullable(hash),block_height:nullable(str),created_at:timestamp,
        receipt:nullable(str),tx_index:nullable(int),event_index:nullable(int),org_id:nullable(hexId)},['id','action','order_id','subject','tx_hash','block_height','created_at']),
      Discrepancy:fields({id:hexId,opened_by:hexId,last_org:hexId,pending_resolution:nullable(hexId),responded:bool,resolved:bool,reconciliation_id:nullable(hexId),body:{type:'object'},commitment:hash},
      ['id','opened_by','last_org','pending_resolution','responded','resolved']),
      Document:fields({id:hexId,filename:str,mime:str,size:int,sha256:hash,ready:bool,created_at:timestamp}),
      DocumentLink:fields({id:hexId,url:str,expiresAt:timestamp}),
      Diagnostics:fields({chainId:str,realm:str,cursor:nullable(fields({next_height:str,observed_tip:nullable(str),last_block_at:nullable(timestamp),last_poll_at:nullable(timestamp),last_poll_error_at:nullable(timestamp),lag_blocks:str})),
        intents:array(fields({state:str,count:int})),conflicts:{anyOf:[array(fields({id:hexId,revision:int,agreement:input(starting)})),fields({orders:int,organizations:int})]},organizationConflict:nullable(bool)}),
      WorkQueueItem:fields({id:hexId,public_reference:str,agreement:input(starting),revision:int,updated_at:timestamp,sync_conflict:bool,side:str,
        own_pending_signature:bool,supplier_decision_needed:bool,amendment_decision_needed:bool,final_decision_needed:bool,unacknowledged_receipts:int,open_discrepancies:int,unread_notifications:int})
    }
  }};
await writeFile(new URL('../docs/openapi.json',import.meta.url),JSON.stringify(spec,null,2)+'\n');
