import type express from 'express';
import type { AppContext } from '../context';
import type { UserRecord } from '../domain';
import { ApiError, asyncHandler, forbidden, unauthorized } from '../http/core';
import { bearerToken } from '../services/auth';

export interface Guards {
  /** Attaches req.auth when a valid Bearer token is present; never rejects. */
  optionalAuth: express.RequestHandler;
  requireUser: express.RequestHandler;
  /** Admin role AND (in production) a session that passed TOTP two-factor login. */
  requireAdmin: express.RequestHandler;
}

export function createGuards(ctx: AppContext): Guards {
  const optionalAuth = asyncHandler(async (req, _res, next) => {
    const token = bearerToken(req);
    if (token) {
      const result = await ctx.auth.authenticate(token);
      if ('ctx' in result) req.auth = result.ctx;
      else req.authError = result.error;
    }
    next();
  });

  const requireUser: express.RequestHandler = (req, _res, next) => {
    if (req.auth) return next();
    if (req.authError === 'expired') {
      return next(unauthorized('Your sign-in has expired. Refreshing…', 'TOKEN_EXPIRED'));
    }
    if (req.authError === 'revoked') {
      return next(unauthorized('Your session has ended. Please sign in again.', 'SESSION_REVOKED'));
    }
    return next(unauthorized());
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    requireUser(req, res, (err?: unknown) => {
      if (err) return next(err);
      const { user, session } = req.auth!;
      if (user.role !== 'admin') return next(forbidden('Forbidden: Admin access required.', 'ADMIN_REQUIRED'));
      if (ctx.config.adminMfaRequired && !session.mfa_verified) {
        return next(forbidden('Admin access requires two-factor sign-in.', 'MFA_REQUIRED'));
      }
      next();
    });
  };

  return { optionalAuth, requireUser, requireAdmin };
}

export function isAdminSession(ctx: AppContext, req: express.Request): boolean {
  const auth = req.auth;
  return Boolean(
    auth && auth.user.role === 'admin' && (!ctx.config.adminMfaRequired || auth.session.mfa_verified)
  );
}

/** Agreed rule: phone verification via SMS before booking or offering rides (switch on with REQUIRE_PHONE_VERIFICATION). */
export function assertPhoneVerified(ctx: AppContext, user: UserRecord) {
  if (ctx.config.requirePhoneVerification && !user.phone_verified) {
    throw new ApiError(403, 'PHONE_NOT_VERIFIED', 'Please verify your mobile number with the SMS code first.');
  }
}
