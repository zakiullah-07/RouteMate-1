import 'dotenv/config';
import { createApp } from './server/app';
import { loadConfig } from './server/config';
import { createContext } from './server/context';
import { scheduleRetention } from './server/services/retention';
import { seedDemoData } from './server/seed';

async function main() {
  const config = loadConfig();
  const ctx = await createContext(config);

  if (!config.databaseUrl) {
    console.warn('[db] DATABASE_URL not set: using an in-process PGlite database (development only).');
  }
  if (config.enableDemoAccounts && (await seedDemoData(ctx))) {
    console.log('[seed] demo accounts, rides and bookings created.');
  }

  const { server } = await createApp(ctx);
  const stopRetention = config.runBackgroundJobs ? scheduleRetention(ctx) : () => undefined;

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`RouteMate server + WebSocket running on http://0.0.0.0:${config.port} (${config.env})`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, shutting down…`);
    stopRetention();
    ctx.realtime.close();
    server.close(() => {
      void ctx.db.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
