import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonical,commit,sha256 } from '../apps/api/src/commitment.js';
import { address,canSign,currencyMetadata,fulfillment,invoice,receipt,reconcile,terms } from '../apps/api/src/domain.js';
import { hashInput,parseWire } from '../apps/api/src/chain.js';
import { checkLink,documentLink } from '../apps/api/src/documents.js';
import type { Config } from '../apps/api/src/config.js';

const sample = terms.parse({currency:'NGN',dueDate:'2026-12-12',lines:[{sku:'A',description:'Stock',unit:'case',quantity:'10000',unitPriceMinor:'10001'}]});
const accepted = {id:'r1',body:receipt.parse({reference:'r1',date:'2026-12-12',lines:[{sku:'A',unit:'case',delivered:'5500',accepted:'5000',damaged:'500',rejected:'0'}]})};
const bill = invoice.parse({number:'1',date:'2026-12-12',currency:'NGN',totalMinor:'10000',subtotalMinor:'10000',taxMinor:'0',feeMinor:'0',
  lines:[{sku:'A',unit:'case',quantity:'6000',unitPriceMinor:'10001',taxMinor:'0',lineTotalMinor:'10000'}]});

test('commitment canonicalises key ordering and Unicode, anchors record type and version and uses a nonce',()=>{
  const nonce='ab'.repeat(32), id='1'.repeat(32);
  const same=commit('terms',id,1,{amount:'10',name:'Cafe\u0301'},nonce);
  assert.equal(same.serialized,'{"amount":"10","name":"Café"}');
  assert.equal(same.commitment,commit('terms',id,1,{name:'Café',amount:'10'},nonce).commitment);
  assert.notEqual(same.commitment,commit('terms',id,2,{name:'Café',amount:'10'},nonce).commitment);
  assert.notEqual(commit('terms',id,1,{}).commitment,commit('terms',id,1,{}).commitment);
  assert.throws(()=>canonical({amount:3.14}));
  assert.throws(()=>canonical({name:'\uD800'}));
});

test('receipt accounting and reconciliation use exact quantities and rounded integer minor units',()=>{
  assert.equal(fulfillment(sample,[]),'NOT_STARTED');
  assert.equal(fulfillment(sample,[accepted]),'PARTIALLY_RECEIVED');
  assert.equal(fulfillment(sample,[accepted,accepted]),'RECEIVED');
  const result=reconcile(sample,'t1',[accepted],bill,'i1',['prior']);
  assert.equal(result.status,'MISMATCH_FOUND');
  assert.deepEqual(result.issues.find(x=>x.type==='OVER_RECEIVED'),{type:'OVER_RECEIVED',key:'OVER_RECEIVED:A',expected:'5000',observed:'6000',sources:['r1','i1']});
  assert.equal(result.issues.find(x=>x.key==='LINE_TOTAL:0')?.expected,'60006');
  assert.ok(result.issues.some(x=>x.key==='DUPLICATE_INVOICE'));
  const half=invoice.parse({...bill,subtotalMinor:'5',totalMinor:'5',lines:[{...bill.lines[0],quantity:'1',unitPriceMinor:'4500',lineTotalMinor:'5'}]});
  assert.equal(reconcile(sample,'t1',[accepted],half,'half',[]).issues.some(x=>x.type==='LINE_TOTAL'),false);
  assert.equal(receipt.safeParse({...accepted.body,lines:[{...accepted.body.lines[0],accepted:'5500'}]}).success,false);
  assert.equal(terms.safeParse({...sample,lines:[{...sample.lines[0],quantity:'1.5'}]}).success,false);
});

test('permission matrix and addresses are strict',()=>{
  const addr='g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5';
  assert.equal(address.parse(addr),addr);
  assert.equal(address.safeParse(addr.slice(0,-1)+'q').success,false);
  assert.equal(canSign('owner',true,'accept'),false);
  assert.equal(canSign('supplier_operator',false,'resolve_accept'),true);
  assert.equal(canSign('receiver',true,'receive'),true);
  assert.equal(canSign('finance',true,'receive'),false);
  assert.equal(canSign('auditor',false,'respond'),false);
  const proof=`p2|${addr}|${'1'.repeat(32)}|link||||0|||1900000000|`;
  assert.equal(parseWire(proof).actor,addr);
  assert.throws(()=>parseWire(proof+'|extra'));
  const hash=sha256('transaction');
  assert.equal(hashInput(Buffer.from(hash,'hex').toString('base64')),hash);
});

test('currency metadata preserves zero-, two- and three-decimal minor units',()=>{
  assert.equal(currencyMetadata('JPY').minorUnits,0);
  assert.equal(currencyMetadata('NGN').minorUnits,2);
  assert.equal(currencyMetadata('KWD').minorUnits,3);
  const mapped=invoice.parse({...bill,lines:[{...bill.lines[0],sku:'SUPPLIER-A',orderSku:'A'}]});
  assert.ok(reconcile(sample,'t1',[accepted],mapped,'i1',[]).issues.some(x=>x.key==='OVER_RECEIVED:A'));
});

test('document links are bound to user, action, record and five-minute validity',()=>{
  const c={APP_ORIGIN:'http://127.0.0.1:3000',DOCUMENT_SECRET:'test only not a production secret'} as Config;
  const now=1780000000000, id='a'.repeat(32);
  const result=documentLink(c,id,'buyer','download',now);
  const url=new URL(result.url), link={signature:url.searchParams.get('signature')!,expires:url.searchParams.get('expires')!};
  assert.equal(checkLink(c,id,'buyer','download',link,now),true);
  assert.equal(checkLink(c,id,'supplier','download',link,now),false);
  assert.equal(checkLink(c,id,'buyer','upload',link,now),false);
  assert.equal(checkLink(c,id,'buyer','download',link,now+300000),false);
});
