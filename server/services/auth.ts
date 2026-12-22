import type express from 'express';
import type { AppConfig } from '../config';
import type { Repository } from '../db/repository';
import type { SessionRecord, UserRecord } from '../domain';
import { type AuthContext, clientIp, unauthorized } from '../http/core';
import { generateOpaqueToken, newId, sha256Hex, type AccessTokenPayload, type TokenSigner } from '../security/tokens';

export const REFRESH_COOKIE = 'rm_refresh';
const REFRESH_COOKIE_PATH = '/api/auth';
/** A refresh token presented twice within this window is treated as a client race, not theft. */
const REFRESH_RACE_WINDOW_MS = 30_000;

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  session: SessionRecord;
  expiresIn: number;
}

export function normalisePakistaniPhone(input: string | undefined | null): { e164: string; display: string } | null {
  let digits = (input ?? '').replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(4);
  else if (digits.startsWith('92') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^3\d{9}$/.test(digits)) return null; // Pakistani mobile numbers: 3XX XXXXXXX
  return { e164: `+92${digits}`, display: `+92 ${digits.slice(0, 3)} ${digits.slice(3)}` };
}

export function requestPlatform(req: express.Request): 'web' | 'mobile' {
  return req.headers['x-client-platform'] === 'mobile' ? 'mobile' : 'web';
}

function parseCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function bearerToken(req: { headers: { authorization?: string } }): string | null {
  const h = req.headers.authorization;
  if (typeof h === 'string' && h.startsWith('Bearer ')) return h.slice(7).trim() || null;
  return null;
}

export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly repo: Repository,
    private readonly signer: TokenSigner
  ) {}

  private refreshExpiry(now = Date.now()): Date {
    return new Date(now + this.config.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  }

  signAccessToken(userId: string, sessionId: string): string {
    const iat = Math.floor(Date.now() / 1000);
    return this.signer.sign<AccessTokenPayload>({
      typ: 'access',
      sub: userId,
      sid: sessionId,
      iat,
      exp: iat + this.config.accessTokenTtlSec,
    });
  }

  async issueSession(
    user: UserRecord,
    req: express.Request,
    opts: { platform: 'web' | 'mobile'; mfaVerified: boolean }
  ): Promise<IssuedSession> {
    const refreshToken = generateOpaqueToken('rt');
    const expiresAt = this.refreshExpiry();
    const session: SessionRecord = {
      id: newId('sess'),
      user_id: user.id,
      platform: opts.platform,
      mfa_verified: opts.mfaVerified,
      user_agent: (req.headers['user-agent'] ?? '').slice(0, 200) || undefined,
      ip: clientIp(req),
      created_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      expires_at: expiresAt.toISOString(),
    };
    await this.repo.createSession(session, sha256Hex(refreshToken), expiresAt);
    await this.repo.updateUser(user.id, { last_active_at: new Date().toISOString() });
    return {
      accessToken: this.signAccessToken(user.id, session.id),
      refreshToken,
      session,
      expiresIn: this.config.accessTokenTtlSec,
    };
  }

  /**
   * Web clients keep the refresh token in an HttpOnly cookie scoped to /api/auth.
   * Native (Capacitor) clients get it in the response body and must keep it in
   * the platform's secure storage (Android Keystore / iOS Keychain).
   */
  sessionResponse(res: express.Response, issued: IssuedSession, user: unknown) {
    const body: Record<string, unknown> = {
      user,
      sessionToken: issued.accessToken,
      expiresIn: issued.expiresIn,
    };
    if (issued.session.platform === 'mobile') {
      body.refreshToken = issued.refreshToken;
    } else {
      this.setRefreshCookie(res, issued.refreshToken);
    }
    return body;
  }

  setRefreshCookie(res: express.Response, token: string) {
    const attrs = [
      `${REFRESH_COOKIE}=${encodeURIComponent(token)}`,
      `Path=${REFRESH_COOKIE_PATH}`,
      'HttpOnly',
      `SameSite=${this.config.cookieSameSite}`,
      `Max-Age=${this.config.refreshTokenTtlDays * 24 * 60 * 60}`,
    ];
    if (this.config.cookieSecure || this.config.cookieSameSite === 'None') attrs.push('Secure');
    if (this.config.cookieSameSite === 'None') attrs.push('Partitioned');
    res.append('Set-Cookie', attrs.join('; '));
  }

  clearRefreshCookie(res: express.Response) {
    const secure = this.config.cookieSecure || this.config.cookieSameSite === 'None' ? '; Secure' : '';
    res.append(
      'Set-Cookie',
      `${REFRESH_COOKIE}=; Path=${REFRESH_COOKIE_PATH}; HttpOnly; SameSite=${this.config.cookieSameSite}; Max-Age=0${secure}`
    );
    // Also clear the cookie used by the previous version of the server.
    res.append('Set-Cookie', `rm_session=; Path=/; HttpOnly; Max-Age=0${secure}`);
  }

  refreshTokenFrom(req: express.Request): string | null {
    const fromBody = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
    if (typeof fromBody === 'string' && fromBody.startsWith('rt_') && fromBody.length < 200) return fromBody;
    return parseCookie(req.headers.cookie, REFRESH_COOKIE);
  }

  /** Validates a Bearer access token and returns the live session + user. */
  async authenticate(token: string | null): Promise<{ ctx: AuthContext } | { error: 'missing' | 'invalid' | 'expired' | 'revoked' }> {
    if (!token) return { error: 'missing' };
    const verified = this.signer.verify<AccessTokenPayload>(token, 'access');
    if (!verified.ok) return { error: verified.reason };
    const session = await this.repo.getSession(verified.payload.sid);
    if (
      !session ||
      session.user_id !== verified.payload.sub ||
      session.revoked_at ||
      new Date(session.expires_at).getTime() <= Date.now()
    ) {
      return { error: 'revoked' };
    }
    const user = await this.repo.getUserById(session.user_id);
    if (!user || user.status !== 'active') return { error: 'revoked' };
    return { ctx: { user, session, accessToken: token } };
  }

  /** Rotates the refresh token. Re-use of an old token (outside a short race window) kills the session. */
  async refresh(
    req: express.Request,
    res: express.Response
  ): Promise<{ user: UserRecord; issued: IssuedSession }> {
    const presented = this.refreshTokenFrom(req);
    if (!presented) throw unauthorized('Your session has ended. Please sign in again.', 'SESSION_EXPIRED');

    const newRefresh = generateOpaqueToken('rt');
    const expiresAt = this.refreshExpiry();
    const now = new Date();
    const rotation = await this.repo.rotateRefreshToken(sha256Hex(presented), sha256Hex(newRefresh), expiresAt, now);

    if (rotation.status === 'reused') {
      const age = now.getTime() - new Date(rotation.usedAt).getTime();
      if (age <= REFRESH_RACE_WINDOW_MS) {
        throw unauthorized('Session refresh already in progress. Retry.', 'REFRESH_RACE');
      }
      await this.repo.revokeSession(rotation.sessionId, 'refresh_token_reuse');
      await this.repo.addAudit({
        action: 'auth.refresh_token_reuse_detected',
        target_type: 'session',
        target_id: rotation.sessionId,
        ip: clientIp(req),
      });
      this.clearRefreshCookie(res);
      throw unauthorized('Your session was signed out for security. Please sign in again.', 'SESSION_REVOKED');
    }
    if (rotation.status !== 'ok') {
      this.clearRefreshCookie(res);
      throw unauthorized('Your session has ended. Please sign in again.', 'SESSION_EXPIRED');
    }

    const user = await this.repo.getUserById(rotation.session.user_id);
    if (!user || user.status !== 'active') {
      await this.repo.revokeSession(rotation.session.id, 'account_inactive');
      this.clearRefreshCookie(res);
      throw unauthorized('This account is not active.', 'ACCOUNT_INACTIVE');
    }
    await this.repo.updateUser(user.id, { last_active_at: now.toISOString() });
    return {
      user,
      issued: {
        accessToken: this.signAccessToken(user.id, rotation.session.id),
        refreshToken: newRefresh,
        session: rotation.session,
        expiresIn: this.config.accessTokenTtlSec,
      },
    };
  }
}
