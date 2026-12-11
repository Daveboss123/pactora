import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { mailer } from './auth.js';
import type { Mail } from './auth.js';
import type { Chain } from './chain.js';
import { RpcChain } from './chain.js';
import { config } from './config.js';
import type { Config } from './config.js';
import { migrate, store, sql } from './db.js';
import type { Db } from './db.js';
import { blobStore, cleanupUploads } from './documents.js';
import type { BlobStore } from './documents.js';
import { deliverNotifications } from './notifications.js';
import { prepareCursor, syncOnce } from './sync.js';

type Runtime = {app: FastifyInstance; c: Config; db: Db; pool: Pool; mail: Mail; blobs: BlobStore;
  refresh: ()=>Promise<void>; catchUp: ()=>Promise<unknown>};

const refreshWindowMs = 1500;
let runtime: Promise<Runtime> | undefined;
let lastSync = 0;
let syncing: Promise<void> | null = null;

async function boot(): Promise<Runtime> {
  const c = config();
  const {pool,db} = store(c.DATABASE_URL);
  try {
    // The hosted function has no separate release step; the migrator is hashed and
    // serialised with an advisory lock, so a cold start is safe to run it.
    await migrate(pool);
    await prepareCursor(db,c);
    const mail = mailer(c);
    const blobs = blobStore(c);
    const chain: Chain = new RpcChain(c);
    let lastCleanup = 0;

    const run = async (limit: number, notify = true) => {
      const status = await syncOnce(db,c,chain,limit,limit > 6 ? 'catch-up' : 'serial');
      if (notify && c.SMTP_URL) await deliverNotifications(db,c,mail).catch(()=>{});
      return status;
    };
    const refresh = async () => {
      if (syncing) return syncing;
      if (Date.now() - lastSync < refreshWindowMs) return;
      syncing = (async () => {
        try { await run(40); }
        catch (error) { console.warn('Pactora chain refresh failed', {type: (error as Error).name}); }
        finally { lastSync = Date.now(); syncing = null; }
      })();
      return syncing;
    };
    const catchUp = async () => {
      // Vercel Hobby limits cron to daily and the function to 60s. Drain several
      // batches per guarded call so an external schedule keeps the cursor near the
      // tip. A public RPC occasionally drops a request; retry the first batch once
      // before reporting failure, and leave a breadcrumb for diagnosis.
      const started = Date.now();
      try {
        const deadline = started + 25_000;
        // The public RPC drops or rejects individual requests under load. Every
        // batch retries from the same durable cursor, so a retry re-reads only the
        // heights that were not committed yet.
        const attempt = async (limit: number) => {
          let last: unknown = new Error('catch-up did not run');
          for (let tries = 0; tries < 3; tries++) {
            try { return await run(limit, false); }
            catch (error) {
              last = error;
              if (Date.now() - started > 20_000) break;
              console.warn('Pactora catch-up retrying a failed batch', {type: (error as Error).name, attempt: tries + 1});
              await new Promise(resolve => setTimeout(resolve, 1_000 * (tries + 1)));
            }
          }
          throw last;
        };
        let status = await attempt(120);
        for (let batch = 0; batch < 7 && status.lag > 4 && Date.now() < deadline; batch++) {
          status = await attempt(120);
        }
        // One notification keeps the guarded call inside the 60-second function cap
        // even when SMTP is slow; the signing-read refresh sends the rest. Skip it
        // when the drain already used most of the budget.
        if (c.SMTP_URL && Date.now() - started < 35_000) await deliverNotifications(db,c,mail,1).catch(()=>{});
        if (Date.now() >= lastCleanup) {
          lastCleanup = Date.now() + 15 * 60_000;
          await cleanupUploads(db,blobs).catch(()=>console.warn('Pactora document cleanup failed'));
        }
        return status;
      } catch (error) {
        await db.execute(sql`update chain_cursors set last_poll_error_at=now() where chain_id=${c.GNO_CHAIN_ID} and realm_path=${c.GNO_REALM_PATH}`).catch(()=>{});
        throw error;
      }
    };
    const app = await buildApp({config:c,db,pool,mail,blobs,logging:true,refresh,catchUp});
    return {app,c,db,pool,mail,blobs,refresh,catchUp};
  } catch (error) {
    await pool.end().catch(()=>{});
    throw error;
  }
}

function ready() {
  if (!runtime) runtime = boot().catch(error => { runtime = undefined; throw error; });
  return runtime;
}

/** Vercel Node.js entry point. Fastify reads the untouched request stream. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const {app} = await ready();
    await app.ready();
    // Requires NODEJS_HELPERS=0 in the Vercel project. Vercel's helpers drain
    // the request stream and only partially restore it, which left Fastify
    // reading an empty JSON body. With helpers off, Fastify owns the stream and
    // reads JSON and private document uploads byte for byte.
    app.server.emit('request', req, res);
  } catch (error) {
    console.error('Pactora function could not start', {type: (error as Error).name});
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('content-type','application/json');
      res.setHeader('cache-control','no-store');
      res.end(JSON.stringify({error:{code:'SERVICE_UNAVAILABLE',message:'The service is not available yet'}}));
    }
  }
}
