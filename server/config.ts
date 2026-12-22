import crypto from 'crypto';
import path from 'path';
import type { PaymentMethod } from '../src/types/routemate';

export type AppEnv = 'production' | 'development' | 'test';

export interface AppConfig {
  env: AppEnv;
  isProduction: boolean;
  port: number;
  appUrl?: string;
  /** postgres://… (Supabase connection string). Unset = in-process PGlite (dev/test only). */
  databaseUrl?: string;
  pgliteDataDir?: string;
  dbAutoMigrate: boolean;
  dbSsl: boolean;

  tokenSecret: string;
  otpSecret: string;
  /** keyId -> 32-byte AES key */
  encryptionKeys: Map<number, Buffer>;
  activeEncryptionKeyId: number;

  accessTokenTtlSec: number;
  refreshTokenTtlDays: number;
  cookieSameSite: 'Strict' | 'Lax' | 'None';
  cookieSecure: boolean;
  corsOrigins: string[];
  forceHttps: boolean;
  trustProxy: number | boolean | string;
  cspEnabled: boolean;
  frameAncestors: string;

  enableDemoAccounts: boolean;
  demoUserPassword?: string;
  devAdminPassword?: string;
  adminMfaRequired: boolean;
  requirePhoneVerification: boolean;
  paymentMethods: PaymentMethod[];

  documentStorage: 'local' | 'supabase';
  localDocumentsDir: string;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  supabaseBucket: string;

  smsGatewayUrl?: string;
  smsGatewayApiKey?: string;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFrom?: string;

  fcmServiceAccount?: { project_id: string; client_email: string; private_key: string };

  retention: {
    deletedAccountDays: number;
    rejectedDocumentsDays: number;
    approvedDocumentsAfterInactiveDays: number;
    liveLocationHours: number;
    shareLinkHours: number;
  };
  runBackgroundJobs: boolean;
  serveFrontend: boolean;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "1:<base64 32 bytes>,2:<base64 32 bytes>" */
function parseEncryptionKeys(raw: string | undefined): Map<number, Buffer> {
  const keys = new Map<number, Buffer>();
  for (const entry of list(raw)) {
    const idx = entry.indexOf(':');
    if (idx <= 0) throw new Error('DATA_ENCRYPTION_KEYS entries must look like "1:<base64 key>".');
    const id = Number.parseInt(entry.slice(0, idx), 10);
    const key = Buffer.from(entry.slice(idx + 1), 'base64');
    if (!Number.isInteger(id) || id < 1 || id > 255) {
      throw new Error('DATA_ENCRYPTION_KEYS key ids must be integers between 1 and 255.');
    }
    if (key.length !== 32) {
      throw new Error(`DATA_ENCRYPTION_KEYS key ${id} must be exactly 32 bytes (base64).`);
    }
    keys.set(id, key);
  }
  return keys;
}

function parseServiceAccount(raw: string | undefined): AppConfig['fcmServiceAccount'] {
  if (!raw?.trim()) return undefined;
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const parsed = JSON.parse(text) as Record<string, string>;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON must contain project_id, client_email and private_key.');
  }
  return {
    project_id: parsed.project_id,
    client_email: parsed.client_email,
    private_key: parsed.private_key,
  };
}

const ALL_PAYMENT_METHODS: PaymentMethod[] = ['cash', 'wallet', 'online'];

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const e = process.env;
  const env: AppEnv =
    e.NODE_ENV === 'production' ? 'production' : e.NODE_ENV === 'test' ? 'test' : 'development';
  const isProduction = env === 'production';
  const problems: string[] = [];

  let tokenSecret = e.AUTH_TOKEN_SECRET ?? '';
  if (tokenSecret.length < 32) {
    if (isProduction) problems.push('AUTH_TOKEN_SECRET must be set to at least 32 random characters.');
    tokenSecret = crypto.randomBytes(32).toString('hex');
  }

  let otpSecret = e.OTP_HMAC_SECRET ?? '';
  if (otpSecret.length < 32) {
    if (isProduction) problems.push('OTP_HMAC_SECRET must be set to at least 32 random characters.');
    otpSecret = crypto.randomBytes(32).toString('hex');
  }

  let encryptionKeys = new Map<number, Buffer>();
  try {
    encryptionKeys = parseEncryptionKeys(e.DATA_ENCRYPTION_KEYS);
  } catch (err) {
    problems.push((err as Error).message);
  }
  if (encryptionKeys.size === 0) {
    if (isProduction) {
      problems.push('DATA_ENCRYPTION_KEYS must be set, e.g. "1:<base64 of 32 random bytes>".');
    }
    // Dev/test only: an ephemeral key. Documents become unreadable after a restart,
    // which matches the default in-memory dev database.
    encryptionKeys.set(1, crypto.randomBytes(32));
  }
  const activeEncryptionKeyId = int(
    e.DATA_ENCRYPTION_ACTIVE_KEY_ID,
    Math.max(...Array.from(encryptionKeys.keys()))
  );
  if (!encryptionKeys.has(activeEncryptionKeyId)) {
    problems.push(`DATA_ENCRYPTION_ACTIVE_KEY_ID ${activeEncryptionKeyId} is not in DATA_ENCRYPTION_KEYS.`);
  }

  const databaseUrl = e.DATABASE_URL?.trim() || undefined;
  if (isProduction && !databaseUrl) {
    problems.push('DATABASE_URL must point at the production PostgreSQL (Supabase) database.');
  }

  const documentStorage = (e.DOCUMENT_STORAGE ?? (e.SUPABASE_URL ? 'supabase' : 'local')) as
    | 'local'
    | 'supabase';
  if (documentStorage === 'supabase' && (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_ROLE_KEY)) {
    problems.push('DOCUMENT_STORAGE=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }

  const paymentMethods = (list(e.ENABLED_PAYMENT_METHODS).length
    ? list(e.ENABLED_PAYMENT_METHODS)
    : isProduction
      ? ['cash']
      : ALL_PAYMENT_METHODS) as PaymentMethod[];
  for (const m of paymentMethods) {
    if (!ALL_PAYMENT_METHODS.includes(m)) problems.push(`Unknown payment method "${m}".`);
  }

  const cookieSameSiteRaw = (e.COOKIE_SAMESITE ?? 'Lax').toLowerCase();
  const cookieSameSite =
    cookieSameSiteRaw === 'none' ? 'None' : cookieSameSiteRaw === 'strict' ? 'Strict' : 'Lax';

  let fcmServiceAccount: AppConfig['fcmServiceAccount'];
  try {
    fcmServiceAccount = parseServiceAccount(e.FCM_SERVICE_ACCOUNT_JSON);
  } catch (err) {
    problems.push(`FCM_SERVICE_ACCOUNT_JSON: ${(err as Error).message}`);
  }

  const trustProxyRaw = e.TRUST_PROXY?.trim() || undefined;
  const trustProxy =
    trustProxyRaw === undefined
      ? 1
      : /^\d+$/.test(trustProxyRaw)
        ? Number(trustProxyRaw)
        : trustProxyRaw === 'true'
          ? true
          : trustProxyRaw === 'false'
            ? false
            : trustProxyRaw;

  const enableDemoAccounts = bool(e.ENABLE_DEMO_ACCOUNTS, !isProduction);
  if (isProduction && enableDemoAccounts) {
    problems.push('ENABLE_DEMO_ACCOUNTS must not be enabled in production (demo login has no password).');
  }

  const config: AppConfig = {
    env,
    isProduction,
    port: int(e.PORT, 3000),
    appUrl: e.APP_URL && e.APP_URL !== 'MY_APP_URL' ? e.APP_URL.replace(/\/+$/, '') : undefined,
    databaseUrl,
    pgliteDataDir: e.PGLITE_DATA_DIR?.trim() || undefined,
    dbAutoMigrate: bool(e.DB_AUTO_MIGRATE, true),
    dbSsl: bool(e.DATABASE_SSL, isProduction),
    tokenSecret,
    otpSecret,
    encryptionKeys,
    activeEncryptionKeyId,
    accessTokenTtlSec: int(e.ACCESS_TOKEN_TTL_SECONDS, 15 * 60),
    refreshTokenTtlDays: int(e.REFRESH_TOKEN_TTL_DAYS, 30),
    cookieSameSite,
    cookieSecure: bool(e.COOKIE_SECURE, isProduction),
    corsOrigins: list(e.CORS_ORIGINS),
    forceHttps: bool(e.FORCE_HTTPS, isProduction),
    trustProxy,
    cspEnabled: bool(e.CSP_ENABLED, isProduction),
    frameAncestors: e.FRAME_ANCESTORS?.trim() || "'self'",
    enableDemoAccounts,
    demoUserPassword: e.DEMO_USER_PASSWORD || undefined,
    devAdminPassword: e.ADMIN_PASSWORD || undefined,
    adminMfaRequired: bool(e.ADMIN_MFA_REQUIRED, isProduction),
    requirePhoneVerification: bool(e.REQUIRE_PHONE_VERIFICATION, false),
    paymentMethods,
    documentStorage,
    localDocumentsDir: path.resolve(e.LOCAL_DOCUMENTS_DIR || path.join(process.cwd(), 'private_uploads', 'docs')),
    supabaseUrl: e.SUPABASE_URL?.replace(/\/+$/, '') || undefined,
    supabaseServiceRoleKey: e.SUPABASE_SERVICE_ROLE_KEY || undefined,
    supabaseBucket: e.SUPABASE_DOCUMENTS_BUCKET || 'driver-documents',
    smsGatewayUrl: e.SMS_GATEWAY_URL || undefined,
    smsGatewayApiKey: e.SMS_GATEWAY_API_KEY || undefined,
    twilioAccountSid: e.TWILIO_ACCOUNT_SID || undefined,
    twilioAuthToken: e.TWILIO_AUTH_TOKEN || undefined,
    twilioFrom: e.TWILIO_SMS_FROM || undefined,
    fcmServiceAccount,
    retention: {
      deletedAccountDays: int(e.RETENTION_DELETED_ACCOUNT_DAYS, 30),
      rejectedDocumentsDays: int(e.RETENTION_REJECTED_DOCUMENTS_DAYS, 30),
      approvedDocumentsAfterInactiveDays: int(e.RETENTION_APPROVED_DOCUMENTS_INACTIVE_DAYS, 365),
      liveLocationHours: int(e.RETENTION_LIVE_LOCATION_HOURS, 24),
      shareLinkHours: int(e.RETENTION_SHARE_LINK_HOURS, 24),
    },
    runBackgroundJobs: bool(e.RUN_BACKGROUND_JOBS, env !== 'test'),
    serveFrontend: bool(e.SERVE_FRONTEND, true),
    ...overrides,
  };

  if (problems.length > 0) {
    throw new Error(`RouteMate configuration is not safe to start:\n - ${problems.join('\n - ')}`);
  }
  return config;
}
