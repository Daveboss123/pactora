import { config } from './config.js';
import { store, migrate } from './db.js';

try {
  const { pool } = store(config().DATABASE_URL);
  try { await migrate(pool); console.log('Pactora migrations applied'); }
  finally { await pool.end(); }
} catch (error) {
  console.error('Migration failed', { kind: (error as Error).name, code: (error as {code?: string}).code });
  process.exitCode = 1;
}
