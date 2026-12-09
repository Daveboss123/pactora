import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export { sql };
export type Db = ReturnType<typeof drizzle>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Queryable = Db | Tx;

export function store(connectionString: string) {
  const pool = new Pool({ connectionString, max: 12, connectionTimeoutMillis: 4000, statement_timeout: 8000 });
  pool.on('error', () => console.error('Idle PostgreSQL connection closed unexpectedly'));
  return { pool, db: drizzle(pool) };
}

export async function all<T extends Record<string, unknown>>(db: Queryable, query: SQL): Promise<T[]> {
  return (await db.execute(query)).rows as T[];
}

export async function one<T extends Record<string, unknown>>(db: Queryable, query: SQL): Promise<T | undefined> {
  return (await all<T>(db, query))[0];
}

export function json(value: unknown) { return sql`${JSON.stringify(value)}::jsonb`; }

export async function migrate(pool: Pool) {
  // Resolve from the compiled module so the serverless bundle works regardless
  // of the working directory; keep the project-relative path as a fallback.
  const local = resolve('apps/api/migrations');
  const bundled = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../apps/api/migrations');
  const folder = existsSync(local) ? local : bundled;
  const files = (await readdir(folder)).filter(x => /^\d+_[a-z0-9_]+\.sql$/.test(x)).sort();
  if (!files.length) throw new Error('No Pactora migrations found');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(782090421)');
    await client.query('CREATE TABLE IF NOT EXISTS pactora_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const file of files) {
      const source = await readFile(resolve(folder, file), 'utf8');
      const hash = createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex');
      const old = (await client.query<{sha256: string}>('SELECT sha256 FROM pactora_migrations WHERE name=$1', [file])).rows[0];
      if (old) {
        if (old.sha256 !== hash) throw new Error(`Migration was modified: ${file}`);
        continue;
      }
      await client.query(source);
      await client.query('INSERT INTO pactora_migrations (name,sha256) VALUES ($1,$2)', [file, hash]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
