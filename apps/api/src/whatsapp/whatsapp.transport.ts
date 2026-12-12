import { Injectable, Logger } from '@nestjs/common';
import { WhatsAppConfig } from './whatsapp.config.js';

/** جسم رسالة Cloud API بدون حقل المستلم (to) */
export type WhatsAppBody = Record<string, unknown> & { type: string };

export interface SendResult {
  wamid: string;
}

/** خطأ إرسال: retryable=false يعني أن إعادة المحاولة لن تفيد (رقم غير صالح، قالب مرفوض...) */
export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code?: number,
  ) {
    super(message);
    this.name = 'WhatsAppSendError';
  }
}

export interface WhatsAppTransport {
  send(toE164: string, body: WhatsAppBody): Promise<SendResult>;
}

export const WHATSAPP_TRANSPORT = Symbol('WHATSAPP_TRANSPORT');

/**
 * الإرسال الحقيقي عبر WhatsApp Cloud API:
 * POST https://graph.facebook.com/{version}/{phone-number-id}/messages
 */
@Injectable()
export class CloudApiTransport implements WhatsAppTransport {
  constructor(private readonly config: WhatsAppConfig) {}

  async send(toE164: string, body: WhatsAppBody): Promise<SendResult> {
    const cfg = await this.config.get();
    if (!cfg.phoneNumberId || !cfg.accessToken) {
      // تبقى الرسالة في صندوق الصادر حتى تكتمل الإعدادات
      throw new WhatsAppSendError('WhatsApp Cloud API is not configured', true);
    }
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${cfg.phoneNumberId}/messages`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toE164.replace(/^\+/, ''),
          ...body,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new WhatsAppSendError(`network: ${(err as Error).message}`, true);
    }
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !json.messages?.[0]?.id) {
      const code = json.error?.code;
      // 429 / 5xx / حدود المعدل (130429, 131048, 131056, 80007) تستحق إعادة المحاولة
      const retryable =
        res.status === 429 ||
        res.status >= 500 ||
        code === 130429 ||
        code === 131048 ||
        code === 131056 ||
        code === 80007;
      throw new WhatsAppSendError(
        `HTTP ${res.status}: ${json.error?.message ?? 'unknown error'}`,
        retryable,
        code,
      );
    }
    return { wamid: json.messages[0].id };
  }
}

/**
 * للتطوير والاختبار: لا يرسل شيئًا، يحفظ الرسائل في الذاكرة ويطبعها في السجل.
 * ممنوع في الإنتاج (يتحقق منه loadEnv).
 */
@Injectable()
export class MockWhatsAppTransport implements WhatsAppTransport {
  private readonly logger = new Logger('WhatsApp(mock)');
  readonly sent: { to: string; body: WhatsAppBody; wamid: string }[] = [];
  /** للاختبارات: الفشل في الإرسال القادم */
  failNext: WhatsAppSendError | null = null;
  private seq = 0;

  async send(toE164: string, body: WhatsAppBody): Promise<SendResult> {
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = null;
      throw err;
    }
    const wamid = `wamid.mock.${++this.seq}`;
    this.sent.push({ to: toE164, body, wamid });
    const label =
      body.type === 'template' ? (body.template as { name: string }).name : String(body.type);
    this.logger.log(`-> ${toE164} [${label}]`);
    return { wamid };
  }

  /** للاختبارات: الرسائل المرسلة لرقم معين */
  to(phone: string) {
    return this.sent.filter((m) => m.to === phone);
  }

  clear(): void {
    this.sent.length = 0;
  }
}

/** يختار المزوّد وقت الإرسال حسب الإعدادات الحالية (قد تتغير من لوحة التحكم) */
@Injectable()
export class WhatsAppTransportRouter implements WhatsAppTransport {
  constructor(
    private readonly config: WhatsAppConfig,
    private readonly cloud: CloudApiTransport,
    private readonly mock: MockWhatsAppTransport,
  ) {}

  async send(toE164: string, body: WhatsAppBody): Promise<SendResult> {
    const { provider } = await this.config.get();
    return provider === 'cloud' ? this.cloud.send(toE164, body) : this.mock.send(toE164, body);
  }
}
