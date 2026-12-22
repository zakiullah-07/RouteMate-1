import crypto from 'crypto';
import type express from 'express';
import type { AppConfig } from '../config';
import { ApiError, sendError } from './core';

const NATIVE_APP_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost'];

export function isAllowedOrigin(config: AppConfig, origin: string, host?: string): boolean {
  if (host) {
    try {
      if (new URL(origin).host === host) return true; // same-origin
    } catch {
      return false;
    }
  }
  if (config.appUrl && origin === new URL(config.appUrl).origin) return true;
  if (config.corsOrigins.includes(origin)) return true;
  if (NATIVE_APP_ORIGINS.includes(origin) && config.corsOrigins.includes('native-app')) return true;
  if (!config.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

export function requestId(): express.RequestHandler {
  return (req, res, next) => {
    const incoming = req.headers['x-request-id'];
    req.requestId =
      typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  };
}

/** Redirects plain-HTTP requests (behind a TLS-terminating proxy) to HTTPS. */
export function httpsRedirect(config: AppConfig): express.RequestHandler {
  return (req, res, next) => {
    if (!config.forceHttps || req.secure || req.path === '/api/health') return next();
    const host = req.headers.host;
    if (!host) return next();
    if (req.method === 'GET' || req.method === 'HEAD') {
      res.redirect(308, `https://${host}${req.originalUrl}`);
      return;
    }
    sendError(res, req, new ApiError(403, 'HTTPS_REQUIRED', 'HTTPS is required.'));
  };
}

function spaContentSecurityPolicy(config: AppConfig): string {
  return [
    "default-src 'self'",
    "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com",
    "connect-src 'self' ws: wss: https://*.googleapis.com https://*.google.com https://*.gstatic.com",
    "media-src 'self' blob: mediastream:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${config.frameAncestors}`,
  ].join('; ');
}

export function securityHeaders(config: AppConfig): express.RequestHandler {
  const spaCsp = spaContentSecurityPolicy(config);
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=()');
    if (config.forceHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      res.setHeader('X-Frame-Options', 'DENY');
    } else if (config.cspEnabled) {
      res.setHeader('Content-Security-Policy', spaCsp);
    }
    next();
  };
}

/** CORS for the native app / separately hosted frontend. Same-origin requests need nothing. */
export function cors(config: AppConfig): express.RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin || !req.path.startsWith('/api/')) return next();
    if (isAllowedOrigin(config, origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-Requested-With, X-Client-Platform, X-Request-Id'
        );
        res.setHeader('Access-Control-Max-Age', '600');
        res.status(204).end();
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(403).end();
      return;
    }
    next();
  };
}

/**
 * CSRF protection. API calls authenticate with a Bearer header, which a
 * malicious site cannot attach. The only cookie is the refresh token (scoped to
 * /api/auth), so state-changing requests from a foreign Origin are refused and
 * cookie-authenticated auth endpoints additionally require X-Requested-With.
 */
export function csrfGuard(config: AppConfig): express.RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/') || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && !isAllowedOrigin(config, origin, req.headers.host)) {
      sendError(res, req, new ApiError(403, 'CSRF_ORIGIN_REJECTED', 'Request origin is not allowed.'));
      return;
    }
    const usesCookie = !req.headers.authorization && Boolean(req.headers.cookie?.includes('rm_refresh='));
    if (usesCookie && req.path.startsWith('/api/auth/') && req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      sendError(res, req, new ApiError(403, 'CSRF_HEADER_MISSING', 'Missing X-Requested-With header.'));
      return;
    }
    next();
  };
}

/**
 * Per-instance burst limiter for all API traffic (DB-backed limits protect
 * the sensitive endpoints across instances; this one just absorbs floods).
 */
export function globalRateLimit(maxPerMinute: number): express.RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }, 60_000).unref();
  return (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const key = req.ip || 'unknown';
    const now = Date.now();
    const b = buckets.get(key);
    if (!b || b.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    b.count += 1;
    if (b.count > maxPerMinute) {
      const retry = Math.ceil((b.resetAt - now) / 1000);
      sendError(res, req, new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please slow down.', { retryAfterSec: retry }));
      return;
    }
    next();
  };
}

export function accessLog(isProduction: boolean): express.RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      // Paths contain only opaque ids; query strings and bodies are never logged.
      const line = {
        level: res.statusCode >= 500 ? 'error' : 'info',
        msg: 'request',
        requestId: req.requestId,
        method: req.method,
        path: req.path.replace(/\/api\/safety\/track\/[^/]+/, '/api/safety/track/:token'),
        status: res.statusCode,
        ms: Math.round(ms),
        userId: req.auth?.user.id,
      };
      if (isProduction || res.statusCode >= 500) console.log(JSON.stringify(line));
    });
    next();
  };
}
