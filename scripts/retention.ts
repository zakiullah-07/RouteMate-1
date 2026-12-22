/** Runs the data-retention job once (for a cron / Cloud Scheduler job instead of the in-process timer). */
import 'dotenv/config';
import { loadConfig } from '../server/config';
import { createContext } from '../server/context';
import { runRetention } from '../server/services/retention';

async function main() {
  const ctx = await createContext(loadConfig({ runBackgroundJobs: false }));
  const summary = await runRetention(ctx);
  console.log(JSON.stringify(summary));
  await ctx.db.close();
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
