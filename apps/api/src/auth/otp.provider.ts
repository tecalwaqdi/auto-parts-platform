import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../common/errors.js';
import { otpMessage } from '../whatsapp/templates.js';
import { WhatsAppConfig } from '../whatsapp/whatsapp.config.js';
import { WHATSAPP_TRANSPORT, type WhatsAppTransport } from '../whatsapp/whatsapp.transport.js';

/** واجهة إرسال رمز التحقق. التنفيذ الحقيقي عبر قالب WhatsApp Authentication (المرحلة 5). */
export interface OtpSender {
  send(phone: string, code: string): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');

/**
 * مزوّد للتطوير والاختبار فقط: يطبع الرمز في السجل ويحفظ آخر رمز في الذاكرة.
 * ممنوع في الإنتاج (يتحقق منه loadEnv).
 */
@Injectable()
export class ConsoleOtpSender implements OtpSender {
  private readonly logger = new Logger('OTP');
  private readonly last = new Map<string, string>();

  async send(phone: string, code: string): Promise<void> {
    this.last.set(phone, code);
    this.logger.log(`OTP for ${phone}: ${code}`);
  }

  /** للاختبارات فقط */
  lastCodeFor(phone: string): string | undefined {
    return this.last.get(phone);
  }
}

/**
 * رمز التحقق عبر قالب WhatsApp Authentication (زر «نسخ الرمز»).
 * يُرسل مباشرة دون صندوق الصادر: رمز متأخر لا فائدة منه، والأفضل أن يعرف المستخدم فورًا
 * أن الإرسال فشل ليطلب رمزًا جديدًا.
 */
@Injectable()
export class WhatsAppOtpSender implements OtpSender {
  private readonly logger = new Logger('OTP');

  constructor(
    @Inject(WHATSAPP_TRANSPORT) private readonly transport: WhatsAppTransport,
    private readonly config: WhatsAppConfig,
  ) {}

  async send(phone: string, code: string): Promise<void> {
    const cfg = await this.config.get();
    try {
      await this.transport.send(
        phone,
        otpMessage({ lang: cfg.templateLang, webUrl: cfg.webUrl, offerFlowId: '' }, code),
      );
    } catch (err) {
      this.logger.error(`WhatsApp OTP to ${phone} failed: ${(err as Error).message}`);
      throw new AppError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'OTP_SEND_FAILED',
        'تعذر إرسال رمز التحقق عبر واتساب، حاول مرة أخرى بعد قليل',
      );
    }
  }
}
