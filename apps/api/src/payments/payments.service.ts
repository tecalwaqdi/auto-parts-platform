import { Inject, Injectable, Logger } from '@nestjs/common';
import { computeCommission, computeOpenFee, formatOfferCode } from '@app/shared';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RfqsService } from '../rfqs/rfqs.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment.provider.js';

export type ConfirmResult = 'CONFIRMED' | 'ALREADY_PROCESSED' | 'FAILED' | 'PENDING' | 'REFUNDED';

/**
 * دفع رسوم فتح العرض (القسم 6):
 * 1) العميل يختار العرض 2) يدفع في صفحة البوابة 3) نتحقق من البوابة مباشرة 4) نكشف التفاصيل.
 * المعالجة idempotent: وصول التأكيد مرتين لا يكرر شيئًا.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger('Payments');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly rfqs: RfqsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async checkout(rfqId: string, customerId: string, now = new Date()) {
    const rfq = await this.rfqs.getOwned(rfqId, customerId);
    const settings = await this.settings.get();
    if (rfq.status !== 'OFFER_SELECTED' || !rfq.selectedOfferId || !rfq.selectedAt) {
      throw Errors.conflict('INVALID_STATE', 'اختر عرضًا أولًا');
    }
    const holdUntil = rfq.selectedAt.getTime() + settings.selectionHoldMinutes * 60_000;
    if (holdUntil <= now.getTime()) {
      throw Errors.conflict('SELECTION_EXPIRED', 'انتهت مدة حجز العرض، اختره مرة أخرى');
    }
    const offer = await this.prisma.client.offer.findUniqueOrThrow({
      where: { id: rfq.selectedOfferId },
    });
    const minValid = now.getTime() + settings.minOfferValidityToPayMinutes * 60_000;
    if (offer.validUntil.getTime() <= minValid) {
      throw Errors.conflict('OFFER_EXPIRING', 'صلاحية هذا العرض انتهت أو على وشك الانتهاء');
    }

    const amount = computeOpenFee(settings.openFee, offer.total);
    const payment = await this.prisma.client.payment.create({
      data: {
        rfqId,
        offerId: offer.id,
        customerId,
        amount,
        provider: this.provider.name,
        // مفتاح فريد لكل محاولة؛ إعادة نفس المحاولة لا تنشئ دفعة ثانية لدى البوابة
        idempotencyKey: `${rfqId}:${offer.id}:${now.getTime()}`,
      },
    });
    const { providerRef, redirectUrl } = await this.provider.createCheckout({
      paymentId: payment.id,
      amount,
      description: `رسوم فتح العرض ${formatOfferCode(offer.seq)}`,
    });
    await this.prisma.client.payment.update({ where: { id: payment.id }, data: { providerRef } });
    return { paymentId: payment.id, amount, redirectUrl };
  }

  /** إشعار البوابة: نتحقق من التوقيع ثم نسأل البوابة عن الحالة الفعلية */
  async handleWebhook(rawBody: string, signature: string | undefined): Promise<ConfirmResult> {
    if (!this.provider.verifyWebhook(rawBody, signature)) {
      throw Errors.badRequest('INVALID_SIGNATURE', 'توقيع غير صالح');
    }
    let providerRef: unknown;
    try {
      providerRef = (JSON.parse(rawBody) as { providerRef?: unknown }).providerRef;
    } catch {
      throw Errors.badRequest('INVALID_PAYLOAD', 'بيانات غير صالحة');
    }
    if (typeof providerRef !== 'string')
      throw Errors.badRequest('INVALID_PAYLOAD', 'بيانات غير صالحة');
    const payment = await this.prisma.client.payment.findUnique({ where: { providerRef } });
    if (!payment) throw Errors.notFound('الدفعة');
    return this.reconcile(payment.id);
  }

  /** حالة الدفعة للعميل بعد العودة من البوابة ("جارٍ التحقق") */
  async statusForCustomer(paymentId: string, customerId: string) {
    const payment = await this.prisma.client.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.customerId !== customerId) throw Errors.notFound('الدفعة');
    if (payment.status === 'PENDING') await this.reconcile(payment.id);
    const fresh = await this.prisma.client.payment.findUniqueOrThrow({ where: { id: paymentId } });
    return { id: fresh.id, status: fresh.status, rfqId: fresh.rfqId };
  }

  async providerRefOf(paymentId: string): Promise<string> {
    const payment = await this.prisma.client.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    if (!payment.providerRef) throw Errors.notFound('الدفعة');
    return payment.providerRef;
  }

  /** مطابقة حالة الدفعة مع البوابة وتطبيق النتيجة مرة واحدة فقط */
  async reconcile(paymentId: string, now = new Date()): Promise<ConfirmResult> {
    const db = this.prisma.client;
    const payment = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== 'PENDING') return 'ALREADY_PROCESSED';
    if (!payment.providerRef) return 'PENDING';

    const status = await this.provider.fetchStatus(payment.providerRef);
    if (status === 'PENDING') return 'PENDING';
    if (status === 'FAILED') {
      await db.payment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: 'provider_failed' },
      });
      return 'FAILED';
    }

    const settings = await this.settings.get();
    const outcome = await db.$transaction(async (tx) => {
      // القفل المنطقي: فقط أول معالجة تنقل الدفعة من PENDING
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'SUCCEEDED', confirmedAt: now },
      });
      if (claimed.count !== 1) return 'ALREADY_PROCESSED' as const;

      const paid = await tx.rfq.updateMany({
        where: { id: payment.rfqId, status: 'OFFER_SELECTED', selectedOfferId: payment.offerId },
        data: { status: 'PAID' },
      });
      if (paid.count !== 1) {
        // الطلب لم يعد بانتظار هذا الدفع (انتهى الحجز أو أُلغي): يُسترد المبلغ تلقائيًا
        return 'NEEDS_REFUND' as const;
      }

      const offer = await tx.offer.update({
        where: { id: payment.offerId },
        data: { status: 'UNLOCKED' },
      });
      await tx.offer.updateMany({
        where: {
          rfqId: payment.rfqId,
          id: { not: payment.offerId },
          status: { in: ['SUBMITTED', 'SELECTED'] },
        },
        data: { status: 'REJECTED' },
      });
      await tx.commission.create({
        data: {
          offerId: offer.id,
          supplierId: offer.supplierId,
          saleAmount: offer.itemsTotal,
          amount: computeCommission(settings.commission, offer.itemsTotal),
          status: 'PROVISIONAL',
        },
      });
      const askAt = new Date(now.getTime() + settings.saleConfirmation.askAfterHours * 3_600_000);
      await tx.saleConfirmation.create({
        data: {
          rfqId: payment.rfqId,
          askAt,
          deadlineAt: new Date(
            askAt.getTime() + settings.saleConfirmation.noReplyDays * 86_400_000,
          ),
        },
      });
      await this.audit.log(
        {
          actorId: payment.customerId,
          action: 'OFFER_UNLOCKED',
          entityType: 'Rfq',
          entityId: payment.rfqId,
          data: { paymentId, offerId: offer.id, amount: payment.amount },
        },
        tx,
      );
      return { supplierId: offer.supplierId };
    });

    if (outcome === 'ALREADY_PROCESSED') return outcome;
    if (outcome === 'NEEDS_REFUND') {
      await this.provider.refund(payment.providerRef, payment.amount);
      await db.payment.update({
        where: { id: paymentId },
        data: {
          status: 'REFUNDED',
          refundedAt: new Date(),
          failureReason: 'rfq_not_awaiting_payment',
        },
      });
      this.logger.warn(`payment ${paymentId} refunded: RFQ no longer awaiting payment`);
      return 'REFUNDED';
    }
    await this.notifications.offerUnlocked(payment.rfqId, outcome.supplierId);
    return 'CONFIRMED';
  }
}
