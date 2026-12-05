import { RpcChain } from './chain.js';
import { config } from './config.js';
import { store } from './db.js';
import { prepareCursor,recheckHeight,syncOnce } from './sync.js';
import { reconcileOrderProjection } from './repair.js';

try {
  const c = config(), {pool,db} = store(c.DATABASE_URL), chain = new RpcChain(c);
  try {
    await prepareCursor(db,c);
    const args = process.argv.slice(2);
    if (!args.length) console.log(await syncOnce(db,c,chain));
    else if (args[0]==='--order' && /^[0-9a-f]{32}$/.test(args[1]??'') && (args.length===2 || args.length===3&&args[2]==='--apply')) {
      const result=await reconcileOrderProjection(db,c,chain,args[1],args[2]==='--apply');
      console.log(result);
      if (result.state==='BLOCKED_MISSING_PRIVATE_INTENT') process.exitCode=2;
    } else {
      if (args.length !== 1 || !/^[1-9][0-9]{0,12}$/.test(args[0])) throw new Error('Usage: npm run resync -- [previously-scanned-height]');
      await recheckHeight(db,c,chain,Number(args[0]));
      console.log('Verified and ingested the requested block again');
    }
  } finally { await pool.end(); }
} catch { console.error('Resync failed. Verify the chain, cursor and requested height/order. Usage: npm run resync -- [height | --order <id> [--apply]]'); process.exitCode=1; }
