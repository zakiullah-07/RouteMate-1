import express from 'express';
import http from 'http';
import path from 'path';
import type { AppContext } from './context';
import { asyncHandler, errorHandler, notFound, ok } from './http/core';
import { accessLog, cors, csrfGuard, globalRateLimit, httpsRedirect, requestId, securityHeaders } from './http/security';
import { registerAccountRoutes } from './routes/account';
import { registerAdminRoutes } from './routes/admin';
import { registerAuthRoutes } from './routes/auth';
import { registerBookingRoutes } from './routes/bookings';
import { registerDocumentRoutes } from './routes/documents';
import { createGuards } from './routes/middleware';
import { registerProfileRoutes } from './routes/profile';
import { registerRideRoutes } from './routes/rides';
import { registerSafetyRoutes } from './routes/safety';

export async function createApp(ctx: AppContext, opts: { frontend?: 'vite' | 'static' | 'none' } = {}) {
  const { config } = ctx;
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.disable('etag');

  app.use(requestId());
  app.use(httpsRedirect(config));
  app.use(securityHeaders(config));
  app.use(cors(config));
  app.use(accessLog(config.isProduction));
  app.use(globalRateLimit(config.isProduction ? 300 : 3000));

  // Body size limits: large only where files/photos are uploaded.
  app.use('/api/documents/upload', express.json({ limit: '8mb' }));
  app.use(['/api/auth/register', '/api/profile'], express.json({ limit: '600kb' }));
  app.use(express.json({ limit: '64kb' }));
  app.use(csrfGuard(config));

  const guards = createGuards(ctx);
  app.use('/api', guards.optionalAuth);

  app.get('/api/health', (_req, res) => ok(res, { status: 'ok' }));
  app.get('/api/ready', asyncHandler(async (_req, res) => {
    await ctx.repo.ping();
    ok(res, { status: 'ready', database: ctx.db.kind });
  }));

  registerAuthRoutes(app, ctx, guards);
  registerAccountRoutes(app, ctx, guards);
  registerDocumentRoutes(app, ctx, guards);
  registerRideRoutes(app, ctx, guards);
  registerBookingRoutes(app, ctx, guards);
  registerProfileRoutes(app, ctx, guards);
  registerAdminRoutes(app, ctx, guards);
  registerSafetyRoutes(app, ctx);

  app.all('/api/*', (_req, _res, next) => next(notFound('API endpoint not found.')));

  const frontend = opts.frontend ?? (config.serveFrontend ? (config.isProduction ? 'static' : 'vite') : 'none');
  if (frontend === 'static') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  } else if (frontend === 'vite') {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }

  app.use(errorHandler(config.isProduction));

  const server = http.createServer(app);
  server.headersTimeout = 30_000;
  server.requestTimeout = 60_000;
  ctx.realtime.attach(server);
  return { app, server };
}
