import type express from 'express';
import { ZodError, type ZodType } from 'zod';
import type { SessionRecord, UserRecord } from '../domain';

/**
 * Agreed response format:
 *   success -> { ok: true, data: <payload> }
 *   failure -> { ok: false, error: "<human readable>", code: "<MACHINE_CODE>", requestId }
 */

export interface AuthContext {
  user: UserRecord;
  session: SessionRecord;
  accessToken: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: AuthContext;
      /** Why a presented Bearer token was not accepted (missing/invalid/expired/revoked). */
      authError?: string;
    }
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra?: { retryAfterSec?: number; details?: Record<string, unknown> }
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST') => new ApiError(400, code, message);
export const unauthorized = (message = 'Please sign in first.', code = 'UNAUTHENTICATED') =>
  new ApiError(401, code, message);
export const forbidden = (message = 'You do not have access to this resource.', code = 'FORBIDDEN') =>
  new ApiError(403, code, message);
export const notFound = (message = 'Not found.', code = 'NOT_FOUND') => new ApiError(404, code, message);
export const conflict = (message: string, code = 'CONFLICT') => new ApiError(409, code, message);
export const tooManyRequests = (message: string, retryAfterSec: number) =>
  new ApiError(429, 'RATE_LIMITED', message, { retryAfterSec });

export function ok(res: express.Response, data: unknown, status = 200) {
  res.status(status).json({ ok: true, data });
}

export function sendError(res: express.Response, req: express.Request, err: ApiError) {
  if (err.extra?.retryAfterSec) res.setHeader('Retry-After', String(err.extra.retryAfterSec));
  res.status(err.status).json({
    ok: false,
    error: err.message,
    code: err.code,
    ...(err.extra?.details ? { details: err.extra.details } : {}),
    requestId: req.requestId,
  });
}

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<unknown> | unknown;

export function asyncHandler(fn: Handler): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/** Validates and returns the parsed input, or throws a 400 with the first problem. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {});
  if (!result.success) throw validationError(result.error);
  return result.data;
}

export function validationError(error: ZodError): ApiError {
  const issue = error.issues[0];
  const field = issue?.path?.join('.');
  const message = issue?.message && !issue.message.startsWith('Invalid input')
    ? issue.message
    : `Invalid value${field ? ` for "${field}"` : ''}.`;
  return new ApiError(400, 'VALIDATION_ERROR', message, field ? { details: { field } } : undefined);
}

export function requireAuth(req: express.Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

export function clientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function errorHandler(isProduction: boolean): express.ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof ApiError) {
      sendError(res, req, err);
      return;
    }
    if (err instanceof ZodError) {
      sendError(res, req, validationError(err));
      return;
    }
    const e = err as Error & { type?: string; status?: number };
    if (e.type === 'entity.parse.failed') {
      sendError(res, req, badRequest('Invalid JSON request body.', 'INVALID_JSON'));
      return;
    }
    if (e.type === 'entity.too.large') {
      sendError(res, req, new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'));
      return;
    }
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'unhandled_error',
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        error: e.message,
        stack: isProduction ? undefined : e.stack,
      })
    );
    sendError(res, req, new ApiError(500, 'INTERNAL_ERROR', isProduction ? 'Internal server error.' : e.message));
  };
}
