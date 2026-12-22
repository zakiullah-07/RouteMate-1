import type { AppConfig } from '../config';
import type { Repository } from '../db/repository';

export type SmsChannel = 'local_gateway' | 'twilio' | 'dev_console' | 'none';

export interface SmsResult {
  delivered: boolean;
  channel: SmsChannel;
}

/**
 * Local Pakistani SMS aggregator first (agreed: cheaper, better local delivery),
 * Twilio as backup. Message bodies are never stored or logged in production.
 */
export class SmsService {
  constructor(
    private readonly config: AppConfig,
    private readonly repo: Repository
  ) {}

  get configured(): boolean {
    return Boolean(
      (this.config.smsGatewayUrl && this.config.smsGatewayApiKey) ||
        (this.config.twilioAccountSid && this.config.twilioAuthToken && this.config.twilioFrom)
    );
  }

  async send(params: {
    toE164: string;
    message: string;
    purpose: 'otp' | 'password_reset' | 'booking_alert' | 'sos';
    recipientUserId?: string;
    bookingId?: string;
  }): Promise<SmsResult> {
    const result = await this.dispatch(params.toE164, params.message);
    if (!result.delivered && !this.config.isProduction && result.channel === 'none') {
      // Development only: no provider configured, print so the flow can be tested.
      console.log(`[sms:dev] to ${params.toE164} (${params.purpose}): ${params.message}`);
      result.channel = 'dev_console';
    }
    await this.repo
      .logSms({
        recipientUserId: params.recipientUserId,
        purpose: params.purpose,
        channel: result.channel,
        delivered: result.delivered,
        bookingId: params.bookingId,
      })
      .catch(() => undefined);
    return result;
  }

  private async dispatch(to: string, message: string): Promise<SmsResult> {
    const c = this.config;
    if (c.smsGatewayUrl && c.smsGatewayApiKey) {
      try {
        const resp = await fetch(c.smsGatewayUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${c.smsGatewayApiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ to, message }),
          signal: AbortSignal.timeout(10_000),
        });
        if (resp.ok) return { delivered: true, channel: 'local_gateway' };
        console.warn(`[sms] local gateway returned HTTP ${resp.status}; trying backup`);
      } catch (err) {
        console.warn(`[sms] local gateway failed: ${(err as Error).message}; trying backup`);
      }
    }
    if (c.twilioAccountSid && c.twilioAuthToken && c.twilioFrom) {
      try {
        const auth = Buffer.from(`${c.twilioAccountSid}:${c.twilioAuthToken}`).toString('base64');
        const resp = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.twilioAccountSid)}/Messages.json`,
          {
            method: 'POST',
            headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ To: to, From: c.twilioFrom, Body: message }).toString(),
            signal: AbortSignal.timeout(10_000),
          }
        );
        if (resp.ok) return { delivered: true, channel: 'twilio' };
        console.warn(`[sms] Twilio returned HTTP ${resp.status}`);
      } catch (err) {
        console.warn(`[sms] Twilio failed: ${(err as Error).message}`);
      }
      return { delivered: false, channel: 'twilio' };
    }
    return { delivered: false, channel: c.smsGatewayUrl ? 'local_gateway' : 'none' };
  }
}
