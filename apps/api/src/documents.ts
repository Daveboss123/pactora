import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { z } from 'zod';
import type { Identity } from './auth.js';
import type { Config } from './config.js';
import { id, sha256 } from './commitment.js';
import { one, sql } from './db.js';
import type { Db, Queryable, Tx } from './db.js';
import { check, missing } from './errors.js';
import { digest, opaque, text } from './domain.js';
import { activity, getOrder } from './workspace.js';

// Vercel Functions cap request and response bodies near 4.5 MB; 4 MiB keeps
// private evidence inside that limit while leaving room for HTTP overhead.
export const maxFile = 4 * 1024 * 1024;
const types = {'application/pdf': ['.pdf'], 'image/png': ['.png'], 'image/jpeg': ['.jpg','.jpeg']} as const;
export const documentInput = z.strictObject({orgId: opaque, filename: text(200).refine(x=>!/[\\/:\u0000-\u001f\u007f]/.test(x)),
  mime: z.enum(['application/pdf','image/png','image/jpeg']), size: z.number().int().positive().max(maxFile), sha256: digest});
type Input = z.infer<typeof documentInput>;
type Record = {id: string; order_id: string; owner_org: string; filename: string; mime: Input['mime']; size: number; sha256: string; ready: boolean; uploaded_by: string};
type Transfer = 'upload'|'download';
export type Link = {expires: string; signature: string};
const ttl = 300;
const version = 'pactora-document-v1';

export function documentLink(c: Config, docId: string, userId: string, op: Transfer, now = Date.now()) {
  const expires = String(Math.floor(now/1000)+ttl);
  const signature = createHmac('sha256',c.DOCUMENT_SECRET).update(JSON.stringify([version,docId,userId,op,expires])).digest('hex');
  return {url:`${c.APP_ORIGIN}/api/v1/documents/${docId}/${op}?expires=${expires}&signature=${signature}`, expiresAt: new Date(Number(expires)*1000)};
}
export function checkLink(c: Config, docId: string, userId: string, op: Transfer, link: Link, now = Date.now()) {
  const limit = Number(link.expires), seconds = Math.floor(now/1000);
  if (!/^\d{10,12}$/.test(link.expires) || !digest.safeParse(link.signature).success || limit <= seconds || limit > seconds+ttl) return false;
  const expected = createHmac('sha256',c.DOCUMENT_SECRET).update(JSON.stringify([version,docId,userId,op,link.expires])).digest();
  return timingSafeEqual(expected,Buffer.from(link.signature,'hex'));
}

export interface BlobStore { put(key: string, bytes: Buffer, digest: string): Promise<void>; get(key: string): Promise<Buffer>; remove(key:string):Promise<void>; }
export function blobStore(c: Config): BlobStore {
  function object(key: string) {
    if (!opaque.safeParse(key).success) throw new Error('Invalid object key');
    return `pactora/${key}`;
  }
  if (c.S3_BUCKET) {
    const client = new S3Client({region:c.S3_REGION,endpoint:c.S3_ENDPOINT,forcePathStyle:Boolean(c.S3_ENDPOINT)});
    return {
      async put(key,bytes,digest) {
        try { await client.send(new PutObjectCommand({Bucket:c.S3_BUCKET,Key:object(key),Body:bytes,ContentLength:bytes.length,
          ContentType:'application/octet-stream',ChecksumSHA256:Buffer.from(digest,'hex').toString('base64'),IfNoneMatch:'*'}),{abortSignal:AbortSignal.timeout(12000)}); }
        catch (e) { if (!(e instanceof S3ServiceException && e.$metadata.httpStatusCode === 412 && sha256(await this.get(key))===digest)) throw e; }
      },
      async get(key) {
        const row = await client.send(new GetObjectCommand({Bucket:c.S3_BUCKET,Key:object(key)}),{abortSignal:AbortSignal.timeout(12000)});
        if (!row.Body || row.ContentLength === undefined || row.ContentLength > maxFile) {
          if (row.Body && 'destroy' in row.Body) row.Body.destroy();
          throw new Error('Private object length is invalid');
        }
        return Buffer.from(await row.Body.transformToByteArray());
      },
      async remove(key) { await client.send(new DeleteObjectCommand({Bucket:c.S3_BUCKET,Key:object(key)}),{abortSignal:AbortSignal.timeout(12000)}); }
    };
  }
  const root = resolve(c.LOCAL_DOCUMENT_DIR!);
  return {
    async put(key,bytes,digest) {
      const file = resolve(root,object(key));
      await mkdir(resolve(root,'pactora'),{recursive:true,mode:0o700});
      let existing: Buffer|undefined;
      try { existing = await this.get(key); }
      catch (error) { if ((error as {code?:string}).code !== 'ENOENT') throw error; }
      if (existing) {
        if (sha256(existing) !== digest) throw new Error('Existing private blob has a different digest');
        return;
      }
      const tmp = `${file}.${id()}.tmp`;
      try { await writeFile(tmp,bytes,{flag:'wx',mode:0o600}); await rename(tmp,file); }
      finally { await unlink(tmp).catch(()=>{}); }
    },
    async get(key) {
      const file = resolve(root,object(key));
      if ((await stat(file)).size > maxFile) throw new Error('Private object exceeds file size limit');
      return readFile(file);
    },
    async remove(key) {
      await unlink(resolve(root,object(key))).catch(error=>{if ((error as {code?:string}).code!=='ENOENT') throw error;});
    }
  };
}

function magic(mime: Input['mime'], bytes: Buffer) {
  if (mime==='application/pdf') return bytes.subarray(0,5).toString('ascii')==='%PDF-';
  if (mime==='image/png') return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  return bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
}

export async function requestUpload(tx: Tx,c: Config,user: Identity,orderId: string,input: Input) {
  const scope = await getOrder(tx,user.id,orderId,input.orgId,true);
  check(scope.org.role!=='auditor' && !['COMPLETED','CANCELLED','DECLINED'].includes(scope.order.agreement),403,'FORBIDDEN','This role or purchase state cannot upload evidence');
  check((types[input.mime] as readonly string[]).includes(extname(input.filename).toLowerCase()),400,'FILE_TYPE','The extension must match the document MIME type');
  const docId = id();
  await tx.execute(sql`insert into documents(id,order_id,owner_org,filename,mime,size,sha256,uploaded_by)
    values(${docId},${orderId},${input.orgId},${input.filename},${input.mime},${input.size},${input.sha256},${user.id})`);
  return {id:docId,...documentLink(c,docId,user.id,'upload')};
}

async function document(db: Queryable,docId: string,lock=false) {
  const row = await one<Record>(db,sql`select * from documents where id=${docId} ${lock ? sql`for update` : sql``}`);
  if (!row) throw missing();
  return row;
}
export async function storeUpload(tx: Tx,c: Config,blobs: BlobStore,user: Identity,docId: string,link: Link,mime: string|undefined,bytes: unknown) {
  check(checkLink(c,docId,user.id,'upload',link),403,'INVALID_FILE_LINK','Upload link expired or is invalid');
  const doc = await document(tx,docId,true);
  if (doc.uploaded_by!==user.id) throw missing();
  const scope = await getOrder(tx,user.id,doc.order_id,doc.owner_org);
  check(scope.org.role!=='auditor' && !['COMPLETED','CANCELLED','DECLINED'].includes(scope.order.agreement),403,'FORBIDDEN','This role or purchase state cannot upload evidence');
  check(mime===doc.mime && Buffer.isBuffer(bytes) && bytes.length===doc.size && magic(doc.mime,bytes) && sha256(bytes)===doc.sha256,
    400,'FILE_INTEGRITY','Uploaded bytes, digest, size and file signature must match the upload intent');
  if (!doc.ready) {
    await blobs.put(docId,bytes,doc.sha256);
    await tx.execute(sql`update documents set ready=true,updated_at=now() where id=${docId}`);
    await activity(tx,'document.stored',doc.owner_org,user.id,doc.order_id,docId);
  }
  return {id:docId,ready:true};
}
export async function renewUpload(tx: Tx,c: Config,user: Identity,docId:string) {
  const doc=await document(tx,docId,true);
  if (doc.uploaded_by!==user.id) throw missing();
  const scope=await getOrder(tx,user.id,doc.order_id,doc.owner_org);
  check(scope.org.role!=='auditor' && !scope.guest && !['COMPLETED','CANCELLED','DECLINED'].includes(scope.order.agreement),403,'FORBIDDEN','This role or purchase state cannot upload evidence');
  check(!doc.ready,409,'DOCUMENT_READY','The document is already complete');
  await tx.execute(sql`update documents set updated_at=now() where id=${docId}`);
  return {id:docId,...documentLink(c,docId,user.id,'upload')};
}

export async function cleanupUploads(db:Db,blobs:BlobStore,limit=8) {
  let count=0;
  for (let i=0;i<limit;i++) {
    const removed=await db.transaction(async tx=>{
      const doc=await one<{id:string;order_id:string;owner_org:string}>(tx,sql`select id,order_id,owner_org from documents
        where not ready and updated_at<now()-interval '24 hours' order by updated_at,id limit 1 for update skip locked`);
      if (!doc) return false;
      await blobs.remove(doc.id); // Exact object key; ready files are not eligible.
      await tx.execute(sql`delete from documents where id=${doc.id} and not ready`);
      await activity(tx,'document.expired',doc.owner_org,null,doc.order_id,doc.id);
      return true;
    });
    if (!removed) break;
    count++;
  }
  return count;
}
async function downloadAccess(db: Queryable,user: Identity,docId: string) {
  const doc = await document(db,docId);
  if (!doc.ready) throw missing();
  const scope = await getOrder(db,user.id,doc.order_id);
  const owner = await one(db,sql`select 1 from memberships where org_id=${doc.owner_org} and user_id=${user.id} and active`);
  if (!owner) {
    const shared = await one(db,sql`select 1 from artifacts where order_id=${doc.order_id} and confirmed_by is not null
      and (body->'documents') ? ${doc.id} union all select 1 from invoices where order_id=${doc.order_id} and body->>'documentId'=${doc.id} limit 1`);
    if (scope.order.agreement==='DRAFT' || !shared) throw missing();
  }
  return doc;
}
export async function requestDownload(db: Queryable,c: Config,user: Identity,docId: string) {
  const doc = await downloadAccess(db,user,docId);
  return {id:docId, filename:doc.filename, mime:doc.mime,size:doc.size,sha256:doc.sha256,...documentLink(c,docId,user.id,'download')};
}
export async function listDocuments(db:Queryable,user:Identity,orderId:string,page:{after?:string;limit:number}) {
  await getOrder(db,user.id,orderId);
  return (await db.execute(sql`select d.id,d.filename,d.mime,d.size,d.sha256,d.ready,d.created_at from documents d
    where d.order_id=${orderId} ${page.after?sql`and d.id>${page.after}`:sql``}
    and (d.uploaded_by=${user.id} and exists(select 1 from memberships m where m.org_id=d.owner_org and m.user_id=${user.id} and m.active)
      or d.ready and (exists(select 1 from memberships m where m.org_id=d.owner_org and m.user_id=${user.id} and m.active)
        or exists(select 1 from artifacts a where a.order_id=${orderId} and a.confirmed_by is not null and (a.body->'documents') ? d.id)
        or exists(select 1 from invoices i where i.order_id=${orderId} and i.body->>'documentId'=d.id))) order by d.id limit ${page.limit}`)).rows;
}
export async function download(db: Queryable,c: Config,blobs: BlobStore,user: Identity,docId: string,link: Link) {
  check(checkLink(c,docId,user.id,'download',link),403,'INVALID_FILE_LINK','Download link expired or is invalid');
  const doc = await downloadAccess(db,user,docId);
  const bytes = await blobs.get(docId);
  check(bytes.length===doc.size && sha256(bytes)===doc.sha256,503,'FILE_INTEGRITY','Stored document failed integrity verification');
  const disposition = encodeURIComponent(doc.filename).replace(/['()*]/g,ch=>`%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return {bytes, disposition:`attachment; filename*=UTF-8''${disposition}`};
}
