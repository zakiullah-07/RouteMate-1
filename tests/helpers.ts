import type express from 'express';
import type { AddressInfo } from 'net';
import { createApp } from '../server/app';
import { loadConfig, type AppConfig } from '../server/config';
import { createContext, type AppContext } from '../server/context';
import type { UserRecord } from '../server/domain';
import { hashPassword } from '../server/security/passwords';
import type { BlobStorage } from '../server/services/documents';
import { seedDemoData } from '../server/seed';

export const DEMO_PASSWORD = 'Demo#Pass123';
export const ADMIN_PASSWORD = 'Admin#Pass123';

export class MemoryBlobStorage implements BlobStorage {
  readonly blobs = new Map<string, Buffer>();
  async put(key: string, data: Buffer) {
    this.blobs.set(key, Buffer.from(data));
  }
  async get(key: string) {
    return this.blobs.get(key) ?? null;
  }
  async delete(key: string) {
    this.blobs.delete(key);
  }
}

export interface ApiResult {
  status: number;
  body: any;
  headers: Headers;
  raw: Response;
}

export interface TestServer {
  ctx: AppContext;
  base: string;
  storage: MemoryBlobStorage;
  api: (
    method: string,
    path: string,
    opts?: { token?: string; body?: unknown; headers?: Record<string, string>; cookie?: string }
  ) => Promise<ApiResult>;
  createUser: (phoneDigits: string, overrides?: Partial<UserRecord>) => Promise<UserRecord>;
  tokenFor: (user: UserRecord, opts?: { mfaVerified?: boolean }) => Promise<string>;
  close: () => Promise<void>;
}

const fakeReq = { headers: {}, ip: '127.0.0.1', socket: {} } as unknown as express.Request;

export async function startTestServer(overrides: Partial<AppConfig> = {}): Promise<TestServer> {
  process.env.NODE_ENV = 'test';
  delete process.env.DATABASE_URL;
  const config = loadConfig({
    serveFrontend: false,
    runBackgroundJobs: false,
    enableDemoAccounts: true,
    demoUserPassword: DEMO_PASSWORD,
    devAdminPassword: ADMIN_PASSWORD,
    adminMfaRequired: false,
    paymentMethods: ['cash', 'wallet', 'online'],
    appUrl: 'https://app.routemate.test',
    ...overrides,
  });
  const storage = new MemoryBlobStorage();
  const ctx = await createContext(config, { blobStorage: storage });
  await seedDemoData(ctx);
  const { server } = await createApp(ctx, { frontend: 'none' });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const api: TestServer['api'] = async (method, path, opts = {}) => {
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest', ...opts.headers };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts.cookie) headers.Cookie = opts.cookie;
    const raw = await fetch(base + path, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const type = raw.headers.get('content-type') ?? '';
    const body = type.includes('application/json') ? await raw.json() : Buffer.from(await raw.arrayBuffer());
    return { status: raw.status, body, headers: raw.headers, raw };
  };

  let passwordHash: string | undefined;
  const createUser: TestServer['createUser'] = async (phoneDigits, o = {}) => {
    passwordHash ??= await hashPassword(DEMO_PASSWORD);
    const now = new Date().toISOString();
    return ctx.repo.createUser({
      id: `user-test-${phoneDigits}`,
      full_name: `Test User ${phoneDigits.slice(-4)}`,
      phone_e164: `+92${phoneDigits}`,
      phone_whatsapp: `+92 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`,
      phone_verified: true,
      is_verified: false,
      role: 'passenger',
      driver_verification_status: 'none',
      cnic_verified: false,
      license_verified: false,
      vehicle_card_verified: false,
      face_verified: false,
      wallet_balance_pkr: 0,
      rating: 5,
      total_ratings: 0,
      mfa_enabled: false,
      status: 'active',
      created_at: now,
      password_hash: passwordHash,
      ...o,
    });
  };

  const tokenFor: TestServer['tokenFor'] = async (user, opts = {}) =>
    (await ctx.auth.issueSession(user, fakeReq, { platform: 'web', mfaVerified: Boolean(opts.mfaVerified) })).accessToken;

  return {
    ctx,
    base,
    storage,
    api,
    createUser,
    tokenFor,
    close: async () => {
      ctx.realtime.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await ctx.db.close();
    },
  };
}

/** Extracts "name=value" for a Set-Cookie header so it can be sent back. */
export function cookieFrom(headers: Headers, name: string): string | null {
  const all = headers.getSetCookie?.() ?? [];
  for (const line of all) {
    const [pair] = line.split(';');
    if (pair.startsWith(`${name}=`) && pair.length > name.length + 1) return pair;
  }
  return null;
}

/** A tiny valid JPEG with an EXIF (APP1) segment containing a fake GPS marker. */
export function jpegWithExif(): Buffer {
  const exifPayload = Buffer.from('Exif\0\0GPS-SECRET-LOCATION', 'binary');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([0, exifPayload.length + 2]), exifPayload]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0x56, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, sos]);
}
