import crypto from 'crypto';
import type { AppConfig } from '../config';
import type { Repository } from '../db/repository';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}

const PHONE_PATTERN = /\+?92[\s-]?\d{3}[\s-]?\d{7}/g;

/** Push text shows on lock screens and passes through Google: never include phone numbers. */
export function redactForPush(text: string): string {
  return text.replace(PHONE_PATTERN, '(number hidden)').slice(0, 240);
}

/**
 * Firebase Cloud Messaging HTTP v1, authenticated with a service-account JWT
 * (RS256) exchanged for a short-lived OAuth token. No Firebase SDK needed.
 */
export class PushService {
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly repo: Repository
  ) {}

  get configured(): boolean {
    return Boolean(this.config.fcmServiceAccount);
  }

  async sendToUser(userId: string, message: PushMessage): Promise<void> {
    if (!this.configured) return;
    const devices = await this.repo.listDeviceTokens(userId);
    await Promise.all(devices.map((d) => this.sendToToken(d.token, message)));
  }

  private async getAccessToken(): Promise<string> {
    const sa = this.config.fcmServiceAccount!;
    const now = Math.floor(Date.now() / 1000);
    if (this.accessToken && this.accessToken.expiresAt - 60 > now) return this.accessToken.value;

    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claims = Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      })
    ).toString('base64url');
    const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), sa.private_key).toString('base64url');

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${header}.${claims}.${signature}`,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) throw new Error(`FCM auth failed with HTTP ${resp.status}`);
    const body = (await resp.json()) as { access_token: string; expires_in: number };
    this.accessToken = { value: body.access_token, expiresAt: now + body.expires_in };
    return body.access_token;
  }

  private async sendToToken(token: string, message: PushMessage): Promise<void> {
    try {
      const accessToken = await this.getAccessToken();
      const resp = await fetch(
        `https://fcm.googleapis.com/v1/projects/${this.config.fcmServiceAccount!.project_id}/messages:send`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: redactForPush(message.title), body: redactForPush(message.body) },
              data: message.data ?? {},
              android: { priority: 'high' },
            },
          }),
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (resp.status === 404 || resp.status === 400) {
        const text = await resp.text();
        if (/UNREGISTERED|INVALID_ARGUMENT|registration-token-not-registered/i.test(text)) {
          await this.repo.deleteDeviceToken(token);
        }
      } else if (!resp.ok) {
        console.warn(`[push] FCM returned HTTP ${resp.status}`);
      }
    } catch (err) {
      console.warn(`[push] send failed: ${(err as Error).message}`);
    }
  }
}
