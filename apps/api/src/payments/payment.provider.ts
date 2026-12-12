import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

export type ProviderPaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface CheckoutRequest {
  paymentId: string;
  amount: number;
  description: string;
}

/**
 * واجهة بوابة الدفع. المنصة لا تستقبل بيانات البطاقة أبدًا: العميل يدفع في صفحة البوابة.
 * التنفيذ الحقيقي (مدى / Visa / Apple Pay) يُضاف في المرحلة 6 بعد اختيار البوابة.
 */
export interface PaymentProvider {
  readonly name: string;
  createCheckout(req: CheckoutRequest): Promise<{ providerRef: string; redirectUrl: string }>;
  /** المصدر الوحيد للحقيقة: نسأل البوابة مباشرة ولا نعتمد على صفحة "تم الدفع" */
  fetchStatus(providerRef: string): Promise<ProviderPaymentStatus>;
  /** التحقق من توقيع الإشعار الوارد قبل قراءته */
  verifyWebhook(rawBody: string, signature: string | undefined): boolean;
  refund(providerRef: string, amount: number): Promise<void>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** بوابة وهمية للتطوير والاختبار فقط (ممنوعة في الإنتاج) */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  private readonly statuses = new Map<string, ProviderPaymentStatus>();

  constructor(@Inject(ENV) private readonly env: Env) {}

  async createCheckout(req: CheckoutRequest) {
    const providerRef = `mock_${randomUUID()}`;
    this.statuses.set(providerRef, 'PENDING');
    return { providerRef, redirectUrl: `/pay/mock?ref=${providerRef}&payment=${req.paymentId}` };
  }

  async fetchStatus(providerRef: string): Promise<ProviderPaymentStatus> {
    return this.statuses.get(providerRef) ?? 'FAILED';
  }

  sign(rawBody: string): string {
    return createHmac('sha256', this.env.PAYMENT_WEBHOOK_SECRET).update(rawBody).digest('hex');
  }

  verifyWebhook(rawBody: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = Buffer.from(this.sign(rawBody), 'hex');
    const actual = Buffer.from(signature, 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  async refund(providerRef: string): Promise<void> {
    if (!this.statuses.has(providerRef)) throw new Error('unknown payment');
  }

  /** محاكاة نتيجة الدفع (تطوير/اختبار) */
  simulate(providerRef: string, status: Exclude<ProviderPaymentStatus, 'PENDING'>): void {
    if (!this.statuses.has(providerRef)) throw new Error('unknown payment');
    this.statuses.set(providerRef, status);
  }
}
