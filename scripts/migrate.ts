/** Applies pending SQL migrations from supabase/migrations to DATABASE_URL. */
import 'dotenv/config';
import { loadConfig } from '../server/config';
import { createDb, runMigrations } from '../server/db/client';

async function main() {
  const config = loadConfig();
  if (!config.databaseUrl) throw new Error('DATABASE_URL is not set.');
  const db = await createDb(config);
  const applied = await runMigrations(db);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
  await db.close();
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
