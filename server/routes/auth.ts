import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../context';
import { DuplicatePhoneError } from '../db/repository';
import type { OtpPurpose, UserRecord } from '../domain';
import {
  ApiError,
  asyncHandler,
  badRequest,
  clientIp,
  conflict,
  forbidden,
  ok,
  parse,
  requireAuth,
  unauthorized,
} from '../http/core';
import {
  burnPasswordCheck,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  needsRehash,
  validateStrongPassword,
  verifyPassword,
} from '../security/passwords';
import { newId, sha256Hex, type MfaTokenPayload } from '../security/tokens';
import { verifyTotp } from '../security/totp';
import { enforceRateLimit } from '../services/access';
import { normalisePakistaniPhone, requestPlatform } from '../services/auth';
import { toClientUser, toDemoPreview } from '../views';
import type { Guards } from './middleware';

export const TERMS_VERSION = '2026.1';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const MIN = 60 * 1000;

const dataImageUrl = z
  .string()
  .max(400_000, 'Profile photo is too large (max ~300 KB).')
  .regex(/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/, 'Profile photo must be a PNG, JPEG or WebP image.');

const phoneField = z.string().max(24);
const passwordField = z.string().min(1, 'Enter your password.').max(MAX_PASSWORD_LENGTH);

function requirePhone(raw: string | undefined) {
  const phone = normalisePakistaniPhone(raw);
  if (!phone) throw badRequest('Please enter a valid Pakistani mobile number (e.g. 300 1234567).', 'INVALID_PHONE');
  return phone;
}

function strongPasswordOrThrow(password: string) {
  const check = validateStrongPassword(password);
  if (!check.valid) throw badRequest(check.errors[0], 'WEAK_PASSWORD');
}

export function hashOtp(ctx: AppContext, purpose: OtpPurpose, phoneE164: string, code: string): string {
  return crypto.createHmac('sha256', ctx.config.otpSecret).update(`${purpose}:${phoneE164}:${code}`).digest('hex');
}

async function issueOtp(ctx: AppContext, user: UserRecord, purpose: OtpPurpose): Promise<string> {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  await ctx.repo.saveOtp({
    purpose,
    phone_e164: user.phone_e164!,
    user_id: user.id,
    code_hash: hashOtp(ctx, purpose, user.phone_e164!, code),
    attempts: 0,
    expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
  });
  return code;
}

/** Throws unless `code` is the live OTP for this phone+purpose. Consumes it on success. */
async function consumeOtp(ctx: AppContext, purpose: OtpPurpose, phoneE164: string, code: string): Promise<string> {
  const challenge = await ctx.repo.getOtp(purpose, phoneE164);
  if (!challenge) throw badRequest('No active code. Please request a new one.', 'OTP_NOT_FOUND');
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    await ctx.repo.deleteOtp(purpose, phoneE164);
    throw badRequest('This code has expired. Request a new one.', 'OTP_EXPIRED');
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    await ctx.repo.deleteOtp(purpose, phoneE164);
    throw new ApiError(429, 'OTP_LOCKED', 'Too many wrong codes. Request a new one.');
  }
  const expected = Buffer.from(challenge.code_hash, 'hex');
  const actual = Buffer.from(hashOtp(ctx, purpose, phoneE164, code), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    const attempts = await ctx.repo.incrementOtpAttempts(purpose, phoneE164);
    throw unauthorized(
      `Incorrect code. ${Math.max(0, OTP_MAX_ATTEMPTS - attempts)} attempt(s) remaining.`,
      'OTP_INVALID'
    );
  }
  await ctx.repo.deleteOtp(purpose, phoneE164);
  return challenge.user_id;
}

function assertLoginAllowed(user: UserRecord) {
  if (user.status === 'deletion_pending') {
    throw forbidden('This account is scheduled for deletion. Contact RouteMate support to restore it.', 'ACCOUNT_DELETION_PENDING');
  }
  if (user.status !== 'active') throw forbidden('This account is not active.', 'ACCOUNT_DISABLED');
}

export function registerAuthRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  app.get('/api/config', (_req, res) => {
    ok(res, {
      paymentMethods: ctx.config.paymentMethods,
      demoAccountsEnabled: ctx.config.enableDemoAccounts,
      phoneVerificationRequired: ctx.config.requirePhoneVerification,
      smsConfigured: ctx.sms.configured,
      pushConfigured: ctx.push.configured,
      termsVersion: TERMS_VERSION,
      passwordPolicy: { minLength: 8, maxLength: MAX_PASSWORD_LENGTH, requires: ['upper', 'lower', 'digit', 'symbol'] },
    });
  });

  // Demo accounts exist only in development (ENABLE_DEMO_ACCOUNTS); production refuses to start with them on.
  app.get('/api/demo-accounts', asyncHandler(async (_req, res) => {
    if (!ctx.config.enableDemoAccounts) return ok(res, { accounts: [] });
    const users = await ctx.repo.listUsersByIds(['user-passenger-1', 'driver-1']);
    ok(res, { accounts: users.map(toDemoPreview) });
  }));

  app.post('/api/auth/demo-login', asyncHandler(async (req, res) => {
    if (!ctx.config.enableDemoAccounts) throw forbidden('Demo login is disabled.', 'DEMO_DISABLED');
    const { accountId } = parse(z.object({ accountId: z.enum(['user-passenger-1', 'driver-1']) }), req.body);
    const user = await ctx.repo.getUserById(accountId);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'Account not found.');
    const issued = await ctx.auth.issueSession(user, req, { platform: requestPlatform(req), mfaVerified: false });
    ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(user)));
  }));

  app.get('/api/auth/me', asyncHandler(async (req, res) => {
    if (req.auth) {
      return ok(res, { user: toClientUser(req.auth.user), sessionToken: req.auth.accessToken });
    }
    if (ctx.auth.refreshTokenFrom(req)) {
      const { user, issued } = await ctx.auth.refresh(req, res);
      return ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(user)));
    }
    throw unauthorized('Not authenticated');
  }));

  app.post('/api/auth/refresh', asyncHandler(async (req, res) => {
    const { user, issued } = await ctx.auth.refresh(req, res);
    ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(user)));
  }));

  app.post('/api/auth/login', asyncHandler(async (req, res) => {
    const body = parse(z.object({ phoneDigits: phoneField, password: passwordField }), req.body);
    const phone = requirePhone(body.phoneDigits);
    const ip = clientIp(req);
    await enforceRateLimit(ctx.repo, `login:ip:${ip}`, 30, 15 * MIN, 'Too many sign-in attempts. Please retry in {retry} seconds.');
    await enforceRateLimit(ctx.repo, `login:phone:${phone.e164}`, 10, 15 * MIN, 'Too many sign-in attempts for this number. Please retry in {retry} seconds.');

    const user = await ctx.repo.getUserByPhone(phone.e164);
    if (!user || !user.password_hash) {
      await burnPasswordCheck(body.password);
      throw unauthorized('Invalid mobile number or password.', 'INVALID_CREDENTIALS');
    }
    if (!(await verifyPassword(body.password, user.password_hash))) {
      if (user.role === 'admin') {
        await ctx.repo.addAudit({ actor_id: user.id, action: 'auth.admin_login_failed', ip });
      }
      throw unauthorized('Invalid mobile number or password.', 'INVALID_CREDENTIALS');
    }
    assertLoginAllowed(user);
    if (needsRehash(user.password_hash)) {
      await ctx.repo.updateUser(user.id, { password_hash: await hashPassword(body.password) });
    }

    const platform = requestPlatform(req);
    if (user.role === 'admin' && (ctx.config.adminMfaRequired || user.mfa_enabled)) {
      if (!user.mfa_enabled || !user.mfa_secret_enc) {
        throw forbidden(
          'Two-factor authentication is not set up for this admin account. Run "npm run admin:create" on the server to enrol.',
          'MFA_ENROLLMENT_REQUIRED'
        );
      }
      const iat = Math.floor(Date.now() / 1000);
      const mfaToken = ctx.signer.sign<MfaTokenPayload>({ typ: 'mfa', sub: user.id, platform, iat, exp: iat + 300 });
      return ok(res, { mfaRequired: true, mfaToken });
    }

    const issued = await ctx.auth.issueSession(user, req, { platform, mfaVerified: false });
    if (user.role === 'admin') await ctx.repo.addAudit({ actor_id: user.id, action: 'auth.admin_login', ip });
    ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(user)));
  }));

  app.post('/api/auth/mfa/verify', asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ mfaToken: z.string().max(2048), code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.') }),
      req.body
    );
    const verified = ctx.signer.verify<MfaTokenPayload>(body.mfaToken, 'mfa');
    if (!verified.ok) throw unauthorized('Sign-in step expired. Please sign in again.', 'MFA_TOKEN_INVALID');
    const userId = verified.payload.sub;
    await enforceRateLimit(ctx.repo, `mfa:${userId}`, 5, 15 * MIN, 'Too many attempts. Please retry in {retry} seconds.');

    const user = await ctx.repo.getUserById(userId);
    if (!user || user.role !== 'admin' || !user.mfa_enabled || !user.mfa_secret_enc) {
      throw unauthorized('Sign-in step expired. Please sign in again.', 'MFA_TOKEN_INVALID');
    }
    assertLoginAllowed(user);
    const secret = ctx.encryptor.decryptString(user.mfa_secret_enc, `totp:${user.id}`);
    const step = verifyTotp(secret, body.code, user.mfa_last_step);
    if (step === null) {
      await ctx.repo.addAudit({ actor_id: user.id, action: 'auth.admin_mfa_failed', ip: clientIp(req) });
      throw unauthorized('Incorrect or already-used code.', 'MFA_CODE_INVALID');
    }
    await ctx.repo.updateUser(user.id, { mfa_last_step: step });
    const issued = await ctx.auth.issueSession(user, req, { platform: verified.payload.platform, mfaVerified: true });
    await ctx.repo.addAudit({ actor_id: user.id, action: 'auth.admin_login', ip: clientIp(req), metadata: { mfa: true } });
    ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(user)));
  }));

  app.post('/api/auth/register', asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        full_name: z.string().trim().min(3, 'Full name must be between 3 and 80 characters.').max(80, 'Full name must be between 3 and 80 characters.'),
        phoneDigits: phoneField,
        password: z.string().max(MAX_PASSWORD_LENGTH),
        avatar_url: dataImageUrl.optional().or(z.literal('')),
        org_badge: z.string().trim().max(40).optional(),
        apply_as_driver: z.boolean().optional(),
        car_model: z.string().trim().max(60).optional(),
        car_color: z.string().trim().max(30).optional(),
        plate_number: z.string().trim().max(16).optional(),
        accepted_terms: z.literal(true, { error: 'You must read and accept the RouteMate Terms & Conditions to register.' }),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `register:ip:${clientIp(req)}`, 10, 60 * MIN, 'Too many registration attempts. Please try later.');
    const phone = requirePhone(body.phoneDigits);
    strongPasswordOrThrow(body.password);

    const applyDriver = Boolean(body.apply_as_driver);
    if (applyDriver && (!body.car_model || !body.car_color || !body.plate_number)) {
      throw badRequest('Driver application requires Car Model, Car Color, and Number Plate.');
    }

    const now = new Date().toISOString();
    let created: UserRecord;
    try {
      created = await ctx.repo.createUser({
        id: newId('user'),
        full_name: body.full_name,
        phone_whatsapp: phone.display,
        phone_e164: phone.e164,
        phone_verified: false,
        avatar_url: body.avatar_url || undefined,
        is_verified: false,
        org_badge: body.org_badge || undefined,
        role: 'passenger',
        driver_verification_status: applyDriver ? 'pending' : 'none',
        car_model: applyDriver ? body.car_model : undefined,
        car_color: applyDriver ? body.car_color : undefined,
        plate_number: applyDriver ? body.plate_number!.toUpperCase() : undefined,
        cnic_verified: false,
        license_verified: false,
        vehicle_card_verified: false,
        face_verified: false,
        terms_accepted_at: now,
        terms_version: TERMS_VERSION,
        wallet_balance_pkr: 0,
        rating: 5,
        total_ratings: 0,
        password_hash: await hashPassword(body.password),
        password_changed_at: now,
        mfa_enabled: false,
        status: 'active',
        created_at: now,
      });
    } catch (err) {
      if (err instanceof DuplicatePhoneError) throw conflict(err.message, 'PHONE_TAKEN');
      throw err;
    }
    const issued = await ctx.auth.issueSession(created, req, { platform: requestPlatform(req), mfaVerified: false });
    ok(res, ctx.auth.sessionResponse(res, issued, toClientUser(created)), 201);
  }));

  app.post('/api/auth/logout', asyncHandler(async (req, res) => {
    let sessionId = req.auth?.session.id;
    if (!sessionId) {
      const refresh = ctx.auth.refreshTokenFrom(req);
      if (refresh) {
        sessionId = (await ctx.repo.getSessionByRefreshHash(sha256Hex(refresh)))?.id;
      }
    }
    if (sessionId) await ctx.repo.revokeSession(sessionId, 'logout');
    ctx.auth.clearRefreshCookie(res);
    ok(res, { success: true });
  }));

  app.post('/api/auth/logout-all', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    await ctx.repo.revokeUserSessions(user.id, 'logout_all');
    ctx.realtime.disconnectUser(user.id);
    ctx.auth.clearRefreshCookie(res);
    ok(res, { success: true });
  }));

  // ---- Phone verification by SMS code -------------------------------------
  app.post('/api/auth/otp/request', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    if (user.phone_verified) return ok(res, { success: true, alreadyVerified: true });
    if (ctx.config.isProduction && !ctx.sms.configured) {
      throw new ApiError(503, 'SMS_UNAVAILABLE', 'SMS service is not available right now.');
    }
    await enforceRateLimit(ctx.repo, `otp-cooldown:${user.id}`, 1, MIN, 'Please wait {retry}s before requesting another code.');
    await enforceRateLimit(ctx.repo, `otp-window:${user.id}`, 5, 60 * MIN, 'Too many code requests. Please try again later.');
    const code = await issueOtp(ctx, user, 'verify_phone');
    const sent = await ctx.sms.send({
      toE164: user.phone_e164!,
      message: `Your RouteMate verification code is ${code}. It expires in 5 minutes. Never share this code.`,
      purpose: 'otp',
      recipientUserId: user.id,
    });
    if (ctx.config.isProduction && !sent.delivered) {
      throw new ApiError(502, 'SMS_FAILED', 'Could not send the SMS. Please try again.');
    }
    ok(res, { success: true, expiresInSeconds: OTP_TTL_MS / 1000, providerConfigured: ctx.sms.configured });
  }));

  app.post('/api/auth/otp/verify', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.') }), req.body);
    await consumeOtp(ctx, 'verify_phone', user.phone_e164!, code);
    const updated = await ctx.repo.updateUser(user.id, { phone_verified: true });
    ok(res, { success: true, user: toClientUser(updated!) });
  }));

  // ---- Forgotten password: SMS code, then new password ----------------------
  app.post('/api/auth/password/forgot', asyncHandler(async (req, res) => {
    const { phoneDigits } = parse(z.object({ phoneDigits: phoneField }), req.body);
    const phone = requirePhone(phoneDigits);
    await enforceRateLimit(ctx.repo, `forgot:ip:${clientIp(req)}`, 10, 60 * MIN, 'Too many requests. Please try again later.');
    await enforceRateLimit(ctx.repo, `forgot:phone:${phone.e164}`, 3, 60 * MIN, 'Too many requests for this number. Please try again later.');
    const user = await ctx.repo.getUserByPhone(phone.e164);
    if (user && user.status === 'active' && user.password_hash) {
      const code = await issueOtp(ctx, user, 'reset_password');
      // Not awaited: the response time must not reveal whether the number has an account.
      void ctx.sms.send({
        toE164: phone.e164,
        message: `Your RouteMate password reset code is ${code}. It expires in 5 minutes. If you did not ask for this, ignore this SMS.`,
        purpose: 'password_reset',
        recipientUserId: user.id,
      });
    }
    ok(res, { success: true, message: 'If an account exists for this number, a reset code has been sent by SMS.' });
  }));

  app.post('/api/auth/password/reset', asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        phoneDigits: phoneField,
        code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
        newPassword: z.string().max(MAX_PASSWORD_LENGTH),
      }),
      req.body
    );
    const phone = requirePhone(body.phoneDigits);
    await enforceRateLimit(ctx.repo, `reset:ip:${clientIp(req)}`, 20, 60 * MIN, 'Too many attempts. Please try again later.');
    strongPasswordOrThrow(body.newPassword);
    const userId = await consumeOtp(ctx, 'reset_password', phone.e164, body.code);
    await ctx.repo.updateUser(userId, {
      password_hash: await hashPassword(body.newPassword),
      password_changed_at: new Date().toISOString(),
    });
    await ctx.repo.revokeUserSessions(userId, 'password_reset');
    ctx.realtime.disconnectUser(userId);
    await ctx.repo.addAudit({ actor_id: userId, action: 'auth.password_reset', ip: clientIp(req) });
    ok(res, { success: true });
  }));

  app.post('/api/auth/password/change', requireUser, asyncHandler(async (req, res) => {
    const { user, session } = requireAuth(req);
    const body = parse(
      z.object({ currentPassword: passwordField, newPassword: z.string().max(MAX_PASSWORD_LENGTH) }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `pwchange:${user.id}`, 5, 15 * MIN, 'Too many attempts. Please retry in {retry} seconds.');
    if (!(await verifyPassword(body.currentPassword, user.password_hash))) {
      throw unauthorized('Current password is incorrect.', 'INVALID_CREDENTIALS');
    }
    strongPasswordOrThrow(body.newPassword);
    await ctx.repo.updateUser(user.id, {
      password_hash: await hashPassword(body.newPassword),
      password_changed_at: new Date().toISOString(),
    });
    await ctx.repo.revokeUserSessions(user.id, 'password_changed', session.id);
    await ctx.repo.addAudit({ actor_id: user.id, action: 'auth.password_changed', ip: clientIp(req) });
    ok(res, { success: true });
  }));
}
