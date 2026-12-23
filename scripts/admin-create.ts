/**
 * Creates (or resets) a Trust & Safety admin account with TOTP two-factor login.
 *
 *   ADMIN_PHONE=3001234567 ADMIN_NAME="Ops Admin" ADMIN_PASSWORD='S3cure!pass' npm run admin:create
 *
 * Prints an otpauth:// URI once: add it to an authenticator app (Google
 * Authenticator, Authy, 1Password). The secret is stored AES-256-GCM encrypted.
 */
import 'dotenv/config';
import { loadConfig } from '../server/config';
import { createContext } from '../server/context';
import { hashPassword, validateStrongPassword } from '../server/security/passwords';
import { newId } from '../server/security/tokens';
import { generateTotpSecret, otpauthUri } from '../server/security/totp';
import { normalisePakistaniPhone } from '../server/services/auth';
import { TERMS_VERSION } from '../server/routes/auth';

async function main() {
  const phone = normalisePakistaniPhone(process.env.ADMIN_PHONE);
  const name = (process.env.ADMIN_NAME ?? '').trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!phone) throw new Error('ADMIN_PHONE must be a Pakistani mobile number, e.g. 3001234567.');
  if (name.length < 3) throw new Error('ADMIN_NAME must be at least 3 characters.');
  const strength = validateStrongPassword(password);
  if (!strength.valid) throw new Error(`ADMIN_PASSWORD: ${strength.errors[0]}`);

  const config = loadConfig({ runBackgroundJobs: false });
  const ctx = await createContext(config);
  const secret = generateTotpSecret();
  const now = new Date().toISOString();

  let user = await ctx.repo.getUserByPhone(phone.e164);
  if (user && user.role !== 'admin') {
    throw new Error('That phone number belongs to a non-admin account. Use a dedicated admin number.');
  }
  if (!user) {
    user = await ctx.repo.createUser({
      id: newId('admin'),
      full_name: name,
      phone_e164: phone.e164,
      phone_whatsapp: phone.display,
      phone_verified: true,
      is_verified: true,
      org_badge: 'RouteMate HQ',
      role: 'admin',
      driver_verification_status: 'none',
      terms_accepted_at: now,
      terms_version: TERMS_VERSION,
      wallet_balance_pkr: 0,
      rating: 5,
      total_ratings: 0,
      mfa_enabled: false,
      status: 'active',
      created_at: now,
    });
  }
  await ctx.repo.updateUser(user.id, {
    full_name: name,
    password_hash: await hashPassword(password),
    password_changed_at: now,
    mfa_enabled: true,
    mfa_secret_enc: ctx.encryptor.encryptString(secret, `totp:${user.id}`),
    mfa_last_step: null,
  });
  await ctx.repo.revokeUserSessions(user.id, 'admin_reset');
  await ctx.repo.addAudit({ action: 'admin.created_or_reset', target_type: 'user', target_id: user.id });
  await ctx.db.close();

  console.log(`\nAdmin ready: ${name} (${phone.display})`);
  console.log('Add this to an authenticator app now (shown only once):\n');
  console.log(`  ${otpauthUri(secret, phone.display)}\n`);
  console.log(`  Manual entry secret: ${secret}\n`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
