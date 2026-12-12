import { Injectable, Logger } from '@nestjs/common';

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
