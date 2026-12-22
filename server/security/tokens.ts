import crypto from 'crypto';

/**
 * Compact signed tokens: "rm1.<base64url JSON payload>.<base64url HMAC-SHA256>".
 * Each purpose (access, mfa challenge) uses its own HKDF-derived key, so a
 * token minted for one purpose can never be accepted for another.
 */

export type TokenPurpose = 'access' | 'mfa';

export interface AccessTokenPayload {
  typ: 'access';
  sub: string; // user id
  sid: string; // session id
  iat: number;
  exp: number;
}

export interface MfaTokenPayload {
  typ: 'mfa';
  sub: string;
  platform: 'web' | 'mobile';
  iat: number;
  exp: number;
}

type AnyPayload = AccessTokenPayload | MfaTokenPayload;

const b64url = (buf: Buffer) => buf.toString('base64url');

export class TokenSigner {
  private readonly keys: Record<TokenPurpose, Buffer>;

  constructor(secret: string) {
    const derive = (info: string) =>
      Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), info, 32));
    this.keys = { access: derive('routemate:access-token:v1'), mfa: derive('routemate:mfa-token:v1') };
  }

  sign<T extends AnyPayload>(payload: T): string {
    const body = b64url(Buffer.from(JSON.stringify(payload), 'utf8'));
    const sig = crypto.createHmac('sha256', this.keys[payload.typ]).update(`rm1.${body}`).digest();
    return `rm1.${body}.${b64url(sig)}`;
  }

  verify<T extends AnyPayload>(
    token: string | undefined | null,
    purpose: T['typ'],
    nowSec = Math.floor(Date.now() / 1000)
  ): { ok: true; payload: T } | { ok: false; reason: 'invalid' | 'expired' } {
    if (!token || token.length > 2048) return { ok: false, reason: 'invalid' };
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'rm1') return { ok: false, reason: 'invalid' };
    const expected = crypto.createHmac('sha256', this.keys[purpose]).update(`rm1.${parts[1]}`).digest();
    const given = Buffer.from(parts[2], 'base64url');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return { ok: false, reason: 'invalid' };
    }
    let payload: T;
    try {
      payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as T;
    } catch {
      return { ok: false, reason: 'invalid' };
    }
    if (payload.typ !== purpose || typeof payload.exp !== 'number' || typeof payload.sub !== 'string') {
      return { ok: false, reason: 'invalid' };
    }
    if (payload.exp <= nowSec) return { ok: false, reason: 'expired' };
    return { ok: true, payload };
  }
}

export function generateOpaqueToken(prefix: string, bytes = 32): string {
  return `${prefix}_${crypto.randomBytes(bytes).toString('base64url')}`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
