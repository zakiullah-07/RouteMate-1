import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { Encryptor } from '../server/security/encryption';
import { hashPassword, validateStrongPassword, verifyPassword } from '../server/security/passwords';
import { TokenSigner } from '../server/security/tokens';
import { base32Encode, totpCode, verifyTotp } from '../server/security/totp';
import { normalisePakistaniPhone } from '../server/services/auth';
import { redactForPush } from '../server/services/push';
import { detectMimeByMagicBytes, stripJpegMetadata } from '../server/services/documents';
import { jpegWithExif } from './helpers';

describe('passwords', () => {
  it('hashes with scrypt and verifies only the right password', async () => {
    const hash = await hashPassword('Correct#Horse9');
    assert.match(hash, /^scrypt\$32768\$8\$1\$/);
    assert.equal(await verifyPassword('Correct#Horse9', hash), true);
    assert.equal(await verifyPassword('correct#horse9', hash), false);
    assert.equal(await verifyPassword('x'.repeat(500), hash), false);
  });

  it('enforces the agreed password policy', () => {
    assert.equal(validateStrongPassword('Short1!').valid, false);
    assert.equal(validateStrongPassword('alllowercase1!').valid, false);
    assert.equal(validateStrongPassword('NoSymbols123').valid, false);
    assert.equal(validateStrongPassword('Good#Passw0rd').valid, true);
  });
});

describe('AES-256-GCM encryption', () => {
  const keys = new Map([
    [1, crypto.randomBytes(32)],
    [2, crypto.randomBytes(32)],
  ]);

  it('round-trips and supports key rotation', () => {
    const old = new Encryptor(keys, 1);
    const blob = old.encrypt(Buffer.from('CNIC 12345'), 'document:doc-1');
    const rotated = new Encryptor(keys, 2);
    assert.equal(rotated.decrypt(blob, 'document:doc-1').toString(), 'CNIC 12345');
    assert.equal(rotated.encrypt(Buffer.from('x'), 'c')[4], 2);
  });

  it('rejects tampering and ciphertexts moved to another record', () => {
    const enc = new Encryptor(keys, 1);
    const blob = enc.encrypt(Buffer.from('secret'), 'document:doc-1');
    assert.throws(() => enc.decrypt(blob, 'document:doc-2'));
    const tampered = Buffer.from(blob);
    tampered[tampered.length - 1] ^= 0xff;
    assert.throws(() => enc.decrypt(tampered, 'document:doc-1'));
  });
});

describe('signed tokens', () => {
  const signer = new TokenSigner('a'.repeat(64));
  const now = Math.floor(Date.now() / 1000);

  it('accepts valid tokens and rejects expired, forged or wrong-purpose ones', () => {
    const token = signer.sign({ typ: 'access', sub: 'u1', sid: 's1', iat: now, exp: now + 60 });
    assert.equal(signer.verify(token, 'access').ok, true);
    assert.deepEqual(signer.verify(signer.sign({ typ: 'access', sub: 'u1', sid: 's1', iat: now - 100, exp: now - 1 }), 'access'), {
      ok: false,
      reason: 'expired',
    });
    assert.equal(signer.verify(token, 'mfa').ok, false);
    const [p, body, sig] = token.split('.');
    const forgedBody = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), sub: 'admin' })).toString('base64url');
    assert.equal(signer.verify(`${p}.${forgedBody}.${sig}`, 'access').ok, false);
    assert.equal(new TokenSigner('b'.repeat(64)).verify(token, 'access').ok, false);
  });
});

describe('TOTP (RFC 6238)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));

  it('matches the RFC 6238 SHA-1 test vector', () => {
    assert.equal(totpCode(secret, 1), '287082'); // T=59s -> 94287082
    assert.equal(totpCode(secret, 37037036), '081804'); // T=1111111109 -> 07081804
  });

  it('accepts the current code once and blocks replay', () => {
    const now = Date.now();
    const step = Math.floor(now / 30000);
    const code = totpCode(secret, step);
    assert.equal(verifyTotp(secret, code, null, now), step);
    assert.equal(verifyTotp(secret, code, step, now), null);
    assert.equal(verifyTotp(secret, '000000', null, now) === step, false);
  });
});

describe('helpers', () => {
  it('normalises Pakistani mobile numbers', () => {
    assert.deepEqual(normalisePakistaniPhone('300 1234567'), { e164: '+923001234567', display: '+92 300 1234567' });
    assert.equal(normalisePakistaniPhone('03001234567')?.e164, '+923001234567');
    assert.equal(normalisePakistaniPhone('+92 300 1234567')?.e164, '+923001234567');
    assert.equal(normalisePakistaniPhone('12345'), null);
    assert.equal(normalisePakistaniPhone('2001234567'), null);
  });

  it('keeps phone numbers out of push notifications', () => {
    assert.equal(redactForPush('Driver mobile (+92 300 1234567) unlocked'), 'Driver mobile ((number hidden)) unlocked');
  });

  it('detects file types by content and strips JPEG EXIF', () => {
    const jpeg = jpegWithExif();
    assert.equal(detectMimeByMagicBytes(jpeg), 'image/jpeg');
    assert.equal(detectMimeByMagicBytes(Buffer.from('<html><script>alert(1)</script>')), null);
    const stripped = stripJpegMetadata(jpeg);
    assert.equal(stripped.includes(Buffer.from('GPS-SECRET-LOCATION')), false);
    assert.equal(detectMimeByMagicBytes(stripped), 'image/jpeg');
  });
});
