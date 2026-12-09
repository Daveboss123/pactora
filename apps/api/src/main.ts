import { buildApp } from './app.js';
import { mailer, verifyMail } from './auth.js';
import { config } from './config.js';
import { store } from './db.js';
import { RpcChain } from './chain.js';
import { prepareCursor,runWorker } from './sync.js';
import { deliverNotifications } from './notifications.js';
import { blobStore,cleanupUploads } from './documents.js';

try {
  const c = config();
  const {pool,db} = store(c.DATABASE_URL);
  try {
    await prepareCursor(db,c);
    const mail = mailer(c);
    const blobs=blobStore(c);
    const app = await buildApp({config:c,db,pool,mail,blobs,logging:true});
    await app.listen({host:c.HOST, port:c.PORT});
    if (c.SMTP_URL) {
      await verifyMail(c).then(() => app.log.info({event:'mail_transport_verified'}))
        .catch(error => app.log.warn({event:'mail_transport_unverified', code:(error as {code?:string}).code ?? 'UNKNOWN'}));
    }
    const stop = new AbortController();
    let nextCleanup=Date.now()+60_000;
    const worker = runWorker(db,c,new RpcChain(c),stop.signal,(event,detail)=>app.log.warn({event,detail}),async ()=>{
      if (c.SMTP_URL) await deliverNotifications(db,c,mail);
      if (Date.now()>=nextCleanup) {
        nextCleanup=Date.now()+15*60_000;
        await cleanupUploads(db,blobs).catch(()=>app.log.warn({event:'document_cleanup_failed'}));
      }
    });
    const close = async () => {
      if (stop.signal.aborted) return;
      stop.abort();
      await app.close();
      await worker;
      await pool.end();
    };
    process.on('SIGINT',()=>void close().catch(()=>{process.exitCode=1;}));
    process.on('SIGTERM',()=>void close().catch(()=>{process.exitCode=1;}));
  } catch (error) { await pool.end(); throw error; }
} catch (error) {
  console.error('Pactora could not start. Check environment settings, PostgreSQL connectivity and migrations.',{type:(error as Error).name});
  process.exitCode=1;
}
