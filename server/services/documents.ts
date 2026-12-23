import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AppConfig } from '../config';
import type { Encryptor } from '../security/encryption';

export interface BlobStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

function assertSafeKey(key: string) {
  if (!SAFE_KEY.test(key)) throw new Error('Unsafe storage key.');
}

/** Local disk, confined to one directory. Suitable for development or a single VM with a persistent disk. */
export class LocalBlobStorage implements BlobStorage {
  private readonly base: string;

  constructor(dir: string) {
    this.base = path.resolve(dir);
    fs.mkdirSync(this.base, { recursive: true, mode: 0o700 });
  }

  private resolve(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.base, key);
    if (!full.startsWith(this.base + path.sep)) throw new Error('Path escapes storage directory.');
    return full;
  }

  async put(key: string, data: Buffer) {
    await fs.promises.writeFile(this.resolve(key), data, { mode: 0o600, flag: 'wx' });
  }

  async get(key: string) {
    try {
      return await fs.promises.readFile(this.resolve(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(key: string) {
    await fs.promises.rm(this.resolve(key), { force: true });
  }
}

/** Supabase Storage private bucket, accessed only with the server-side service-role key. */
export class SupabaseBlobStorage implements BlobStorage {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
    private readonly bucket: string
  ) {}

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  async put(key: string, data: Buffer) {
    assertSafeKey(key);
    const resp = await fetch(`${this.url}/storage/v1/object/${this.bucket}/${key}`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' }),
      body: new Uint8Array(data),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) throw new Error(`Supabase Storage upload failed (HTTP ${resp.status}).`);
  }

  async get(key: string) {
    assertSafeKey(key);
    const resp = await fetch(`${this.url}/storage/v1/object/authenticated/${this.bucket}/${key}`, {
      headers: this.headers(),
      signal: AbortSignal.timeout(30_000),
    });
    if (resp.status === 404 || resp.status === 400) return null;
    if (!resp.ok) throw new Error(`Supabase Storage download failed (HTTP ${resp.status}).`);
    return Buffer.from(await resp.arrayBuffer());
  }

  async delete(key: string) {
    assertSafeKey(key);
    const resp = await fetch(`${this.url}/storage/v1/object/${this.bucket}`, {
      method: 'DELETE',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [key] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok && resp.status !== 404) throw new Error(`Supabase Storage delete failed (HTTP ${resp.status}).`);
  }
}

export function createBlobStorage(config: AppConfig): BlobStorage {
  if (config.documentStorage === 'supabase') {
    return new SupabaseBlobStorage(config.supabaseUrl!, config.supabaseServiceRoleKey!, config.supabaseBucket);
  }
  return new LocalBlobStorage(config.localDocumentsDir);
}

/**
 * KYC documents are encrypted with AES-256-GCM before they leave the backend,
 * so neither the storage bucket nor its backups ever hold readable CNIC,
 * licence or selfie images. The document id is bound in as authenticated data.
 */
export class DocumentVault {
  constructor(
    private readonly storage: BlobStorage,
    private readonly encryptor: Encryptor
  ) {}

  get keyId(): number {
    return this.encryptor.activeKey;
  }

  async store(docId: string, plaintext: Buffer): Promise<{ storageKey: string; sha256: string }> {
    const storageKey = `${docId}.bin`;
    const sha256 = crypto.createHash('sha256').update(plaintext).digest('hex');
    await this.storage.put(storageKey, this.encryptor.encrypt(plaintext, `document:${docId}`));
    return { storageKey, sha256 };
  }

  async read(docId: string, storageKey: string, expectedSha256: string): Promise<Buffer | null> {
    const blob = await this.storage.get(storageKey);
    if (!blob) return null;
    const plaintext = this.encryptor.decrypt(blob, `document:${docId}`);
    const actual = crypto.createHash('sha256').update(plaintext).digest('hex');
    if (actual !== expectedSha256) throw new Error('Document integrity check failed.');
    return plaintext;
  }

  async remove(storageKey: string): Promise<void> {
    await this.storage.delete(storageKey);
  }
}

export function detectMimeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/** Removes EXIF/XMP metadata (APP1 segments) from a JPEG, e.g. GPS coordinates embedded by phone cameras. */
export function stripJpegMetadata(buf: Buffer): Buffer {
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // malformed: leave untouched
    const marker = buf[i + 1];
    if (marker === 0xda) {
      parts.push(buf.subarray(i)); // start of scan: copy the rest verbatim
      return Buffer.concat(parts);
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    if (marker !== 0xe1) parts.push(buf.subarray(i, i + 2 + len)); // drop APP1 (EXIF/XMP)
    i += 2 + len;
  }
  return buf;
}
