import crypto from 'crypto';

/**
 * AES-256-GCM encryption with key versioning (for key rotation).
 *
 * Binary layout: "RME1" | keyId (1 byte) | iv (12 bytes) | auth tag (16 bytes) | ciphertext
 *
 * Every ciphertext is bound to a context string (additional authenticated data),
 * e.g. the document id, so an attacker with database/storage write access cannot
 * swap one user's encrypted file or secret into another record.
 */
const MAGIC = Buffer.from('RME1', 'ascii');
const HEADER_LEN = MAGIC.length + 1 + 12 + 16;

export class Encryptor {
  constructor(
    private readonly keys: Map<number, Buffer>,
    private readonly activeKeyId: number
  ) {
    if (!keys.has(activeKeyId)) throw new Error('Active encryption key is missing.');
  }

  get activeKey(): number {
    return this.activeKeyId;
  }

  encrypt(plaintext: Buffer, context: string): Buffer {
    const key = this.keys.get(this.activeKeyId)!;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([MAGIC, Buffer.from([this.activeKeyId]), iv, cipher.getAuthTag(), ciphertext]);
  }

  decrypt(blob: Buffer, context: string): Buffer {
    if (blob.length < HEADER_LEN || !blob.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new Error('Not an encrypted RouteMate payload.');
    }
    const keyId = blob[MAGIC.length];
    const key = this.keys.get(keyId);
    if (!key) throw new Error(`Encryption key ${keyId} is not configured.`);
    const iv = blob.subarray(MAGIC.length + 1, MAGIC.length + 13);
    const tag = blob.subarray(MAGIC.length + 13, HEADER_LEN);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(blob.subarray(HEADER_LEN)), decipher.final()]);
  }

  encryptString(value: string, context: string): string {
    return `enc1:${this.encrypt(Buffer.from(value, 'utf8'), context).toString('base64')}`;
  }

  decryptString(value: string, context: string): string {
    if (!value.startsWith('enc1:')) throw new Error('Not an encrypted string.');
    return this.decrypt(Buffer.from(value.slice(5), 'base64'), context).toString('utf8');
  }
}
