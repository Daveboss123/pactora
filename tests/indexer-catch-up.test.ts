import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type { Chain } from '../apps/api/src/chain.js';
import { config } from '../apps/api/src/config.js';
import { id } from '../apps/api/src/commitment.js';
import { migrate, store } from '../apps/api/src/db.js';
import { nextHeight, prepareCursor, syncOnce } from '../apps/api/src/sync.js';

const testDb = process.env.PACTORA_TEST_DATABASE_URL;

test('indexer read-ahead is bounded and cannot project past a failed block', {
  skip: testDb ? false : 'Set PACTORA_TEST_DATABASE_URL to a disposable PostgreSQL database', timeout: 20_000
}, async () => {
  const schema = `catchup_${id()}`;
  const admin = store(testDb!).pool;
  const scoped = new URL(testDb!);
  scoped.searchParams.set('options', `-c search_path=${schema}`);
  const c = config({NODE_ENV:'test', APP_ORIGIN:'http://127.0.0.1:3000', DATABASE_URL:scoped.href,
    AUTH_SECRET:`test auth ${id()}`, DOCUMENT_SECRET:`test files ${id()}`, LOCAL_DOCUMENT_DIR:'.local/documents-test',
    GNO_CHAIN_ID:'dev', GNO_REALM_PATH:'gno.land/r/dev/pactora', GNO_START_HEIGHT:'1', GNO_RPC_URL:'http://127.0.0.1:36659'});
  const {db,pool} = store(c.DATABASE_URL);
  let fail = true, activeReads = 0, peakReads = 0;
  const finished: number[] = [];
  const chain: Chain = {
    tip: async () => 5,
    block: async height => {
      peakReads = Math.max(peakReads, ++activeReads);
      try {
        await delay((6 - height) * 10);
        finished.push(height);
        if (fail && height === 2) throw new Error('fixture block unavailable');
        return {height, time:new Date(Date.UTC(2026, 0, 1, 0, 0, height)).toISOString(), observations:[],
          transactions:[{hash:height.toString(16).padStart(64,'0'), failed:false}]};
      } finally { activeReads--; }
    },
    proof: async () => { throw new Error('There are no realm events in this fixture'); },
    snapshot: async () => { throw new Error('Unexpected snapshot lookup'); }
  };
  const ingested = async () => (await pool.query('select block_height from chain_tx_observations order by block_height')).rows.map(row => Number(row.block_height));
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await migrate(pool);
    await prepareCursor(db,c);
    await assert.rejects(syncOnce(db,c,chain,20,'catch-up'), /fixture block unavailable/);
    assert.equal(peakReads, 4);
    assert.ok(finished.indexOf(3) < finished.indexOf(2), 'A later block was read before the unavailable one');
    assert.deepEqual(await ingested(), [1]);
    assert.equal(await nextHeight(db,c), 2);

    fail = false;
    assert.deepEqual(await syncOnce(db,c,chain,20,'catch-up'), {nextHeight:6,tip:5,lag:0});
    assert.deepEqual(await ingested(), [1,2,3,4,5]);
    assert.equal(await nextHeight(db,c), 6);
  } finally {
    await pool.end();
    try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await admin.end(); }
  }
});
