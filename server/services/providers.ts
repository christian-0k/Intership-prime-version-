import crypto from 'crypto';

export interface NotificationMessage {
  recipient: string;
  channel: 'email' | 'sms' | 'whatsapp' | 'push';
  subject?: string;
  body: string;
  locale?: 'en' | 'fr';
}

export interface NotificationResult {
  messageId: string;
  provider: string;
  status: 'queued' | 'delivered_simulated';
  timestamp: string;
}

export interface NotificationProvider {
  send(message: NotificationMessage): Promise<NotificationResult>;
}

export class LocalSimulatorNotificationProvider implements NotificationProvider {
  async send(message: NotificationMessage): Promise<NotificationResult> {
    return {
      messageId: `sim-msg-${crypto.randomBytes(4).toString('hex')}`,
      provider: 'local-simulator',
      status: 'delivered_simulated',
      timestamp: new Date().toISOString(),
    };
  }
}

export interface PaymentWebhookPayload {
  providerRef: string;
  studentId: string;
  amount: number;
  currency: string;
  status: 'paid' | 'failed';
}

export interface PaymentProvider {
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
  parseWebhook(payload: unknown): PaymentWebhookPayload;
}

export class LocalMobileMoneySimulatorProvider implements PaymentProvider {
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    const secret = process.env.MOBILE_MONEY_WEBHOOK_SECRET || 'dev_momo_webhook_secret';
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (signatureHeader.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
  }

  parseWebhook(payload: unknown): PaymentWebhookPayload {
    const data = payload as Record<string, unknown>;
    return {
      providerRef: String(data.providerRef || ''),
      studentId: String(data.studentId || ''),
      amount: Number(data.amount || 0),
      currency: String(data.currency || 'XAF'),
      status: data.status === 'paid' ? 'paid' : 'failed',
    };
  }
}
