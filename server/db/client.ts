import fs from 'fs';
import path from 'path';
import type { AppConfig } from '../config';

/** Minimal SQL client used by the repository: works over node-postgres and PGlite. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs a multi-statement SQL script (migrations). */
  exec(sql: string): Promise<void>;
  /** Runs fn inside BEGIN/COMMIT; rolls back if fn throws. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly kind: 'postgres' | 'pglite';
}

export async function createDb(config: AppConfig): Promise<Db> {
  if (config.databaseUrl) return createPgDb(config);
  return createPgliteDb(config.pgliteDataDir);
}

async function createPgDb(config: AppConfig): Promise<Db> {
  const pg = await import('pg');
  const Pool = pg.default?.Pool ?? (pg as unknown as { Pool: typeof import('pg').Pool }).Pool;
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
    application_name: 'routemate-backend',
  });
  pool.on('error', (err) => console.error('[db] idle client error', err.message));

  const wrap = (client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }): Db => ({
    kind: 'postgres',
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await client.query(sql, params);
      return res.rows as T[];
    },
    async exec(sql: string) {
      await client.query(sql);
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      return fn(this); // already inside a transaction
    },
    async close() {
      // no-op for a checked-out client
    },
  });

  return {
    kind: 'postgres',
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return res.rows as T[];
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const pglite = new PGlite(dataDir);
  await pglite.waitReady;

  type Queryable = {
    query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
    exec: (sql: string) => Promise<unknown>;
  };
  const wrapTx = (tx: Queryable): Db => ({
    kind: 'pglite',
    async query<T>(sql: string, params: unknown[] = []) {
      return (await tx.query(sql, params)).rows as T[];
    },
    async exec(sql: string) {
      await tx.exec(sql);
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      return fn(this);
    },
    async close() {
      // no-op inside a transaction
    },
  });

  // PGlite is a single connection; serialise transactions so they never interleave.
  let chain: Promise<unknown> = Promise.resolve();

  return {
    kind: 'pglite',
    async query<T>(sql: string, params: unknown[] = []) {
      return (await pglite.query(sql, params)).rows as T[];
    },
    async exec(sql: string) {
      await pglite.exec(sql);
    },
    tx<T>(fn: (db: Db) => Promise<T>) {
      const run = chain.then(() => pglite.transaction((tx) => fn(wrapTx(tx as unknown as Queryable))));
      chain = run.catch(() => undefined);
      return run as Promise<T>;
    },
    async close() {
      await pglite.close();
    },
  };
}

export function migrationsDir(): string {
  return path.resolve(process.cwd(), 'supabase', 'migrations');
}

/** Applies supabase/migrations/*.sql in name order, once each, recording them in schema_migrations. */
export async function runMigrations(db: Db, dir = migrationsDir()): Promise<string[]> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`
  );
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();
  const applied = new Set(
    (await db.query<{ version: string }>('SELECT version FROM schema_migrations')).map((r) => r.version)
  );
  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await db.tx(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
    });
    newlyApplied.push(file);
  }
  return newlyApplied;
}
