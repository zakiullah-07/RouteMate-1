import type { AppConfig } from './config';
import { createDb, runMigrations, type Db } from './db/client';
import { Repository } from './db/repository';
import { Encryptor } from './security/encryption';
import { TokenSigner } from './security/tokens';
import { AuthService } from './services/auth';
import { createBlobStorage, DocumentVault, type BlobStorage } from './services/documents';
import { Notifier } from './services/notifier';
import { PushService } from './services/push';
import { RealtimeHub } from './services/realtime';
import { SmsService } from './services/sms';

export interface AppContext {
  config: AppConfig;
  db: Db;
  repo: Repository;
  signer: TokenSigner;
  encryptor: Encryptor;
  vault: DocumentVault;
  auth: AuthService;
  sms: SmsService;
  push: PushService;
  realtime: RealtimeHub;
  notifier: Notifier;
}

export async function createContext(
  config: AppConfig,
  opts: { db?: Db; blobStorage?: BlobStorage } = {}
): Promise<AppContext> {
  const db = opts.db ?? (await createDb(config));
  if (config.dbAutoMigrate) {
    const applied = await runMigrations(db);
    if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`);
  }
  const repo = new Repository(db);
  const signer = new TokenSigner(config.tokenSecret);
  const encryptor = new Encryptor(config.encryptionKeys, config.activeEncryptionKeyId);
  const vault = new DocumentVault(opts.blobStorage ?? createBlobStorage(config), encryptor);
  const auth = new AuthService(config, repo, signer);
  const sms = new SmsService(config, repo);
  const push = new PushService(config, repo);
  const realtime = new RealtimeHub(config, repo, auth);
  const notifier = new Notifier(repo, push, realtime);
  return { config, db, repo, signer, encryptor, vault, auth, sms, push, realtime, notifier };
}
