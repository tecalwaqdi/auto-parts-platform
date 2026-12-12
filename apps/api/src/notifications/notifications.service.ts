import { Injectable, Logger } from '@nestjs/common';
import { formatOfferCode, formatRfqCode } from '@app/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { WhatsAppOutbox, type OutboundMessage } from '../whatsapp/outbox.service.js';
import { SignedTokens } from '../whatsapp/signed-token.js';
import {
  newOfferMessage,
  newRfqMessage,
  offerReminderMessage,
  offerSelectedMessage,
  opsNoSuppliersMessage,
  saleQuestionMessage,
  supplierDetailsMessage,
  type TemplateContext,
} from '../whatsapp/templates.js';
import { WhatsAppConfig } from '../whatsapp/whatsapp.config.js';

/** مدة صلاحية أزرار سؤال إتمام البيع */
const SALE_TOKEN_DAYS = 60;

/**
 * نقطة واحدة لكل الرسائل الصادرة عبر واتساب (قوالب Utility + نموذج WhatsApp Flow).
 * كل رسالة تمر بصندوق الصادر: تُحفظ، تُرسل، وتُعاد محاولتها عند الفشل، ولا تُرسل مرتين.
 * فشل واتساب لا يُفشل أي عملية في المنصة.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: WhatsAppOutbox,
    private readonly tokens: SignedTokens,
    private readonly config: WhatsAppConfig,
  ) {}

  private async ctx(): Promise<TemplateContext & { opsAlertPhone?: string }> {
    const c = await this.config.get();
    return {
      lang: c.templateLang,
      webUrl: c.webUrl,
      offerFlowId: c.offerFlowId ?? '',
      opsAlertPhone: c.opsAlertPhone,
    };
  }

  private async safely(label: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.error(`${label} failed: ${(err as Error).message}`);
    }
  }

  private rfqSummary(rfqId: string) {
    return this.prisma.client.rfq.findUniqueOrThrow({
      where: { id: rfqId },
      include: {
        city: { select: { nameAr: true } },
        make: { select: { nameAr: true } },
        model: { select: { nameAr: true } },
        items: { select: { description: true, quantity: true } },
        customer: { select: { phone: true, name: true } },
      },
    });
  }

  /** طلب جديد لكل مورد مطابق: رسالة بزر «قدّم عرضك» ورابط بديل */
  async newRfqForSuppliers(rfqId: string, supplierIds: string[]): Promise<void> {
    await this.safely('newRfqForSuppliers', async () => {
      const ctx = await this.ctx();
      const rfq = await this.rfqSummary(rfqId);
      const suppliers = await this.prisma.client.supplier.findMany({
        where: { id: { in: supplierIds }, status: 'ACTIVE' },
        select: { id: true, whatsappPhone: true },
      });
      const summary = {
        code: formatRfqCode(rfq.seq),
        city: rfq.city.nameAr,
        car: carOf(rfq),
        items: rfq.items.map((i) => `${i.description} ×${i.quantity}`).join('، '),
        expiresAt: rfq.expiresAt,
      };
      const msgs: OutboundMessage[] = suppliers.map((s) => ({
        dedupeKey: `new-rfq:${rfqId}:${s.id}`,
        to: s.whatsappPhone,
        rfqId,
        body: newRfqMessage(
          ctx,
          summary,
          this.tokens.offer({ rfqId, supplierId: s.id }, rfq.expiresAt),
        ),
      }));
      await this.outbox.enqueueMany(msgs);
    });
  }

  async noSuppliersAvailable(rfqId: string): Promise<void> {
    this.logger.warn(`RFQ ${rfqId} has no eligible suppliers (admin alert)`);
    await this.safely('noSuppliersAvailable', async () => {
      const ctx = await this.ctx();
      if (!ctx.opsAlertPhone) return;
      const rfq = await this.rfqSummary(rfqId);
      await this.outbox.enqueue({
        dedupeKey: `ops-no-suppliers:${rfqId}`,
        to: ctx.opsAlertPhone,
        rfqId,
        body: opsNoSuppliersMessage(ctx, {
          rfqCode: formatRfqCode(rfq.seq),
          city: rfq.city.nameAr,
          car: carOf(rfq),
        }),
      });
    });
  }

  /** للعميل: وصل عرض جديد (مع عدد العروض حتى الآن) */
  async newOfferForCustomer(rfqId: string): Promise<void> {
    await this.safely('newOfferForCustomer', async () => {
      const ctx = await this.ctx();
      const rfq = await this.rfqSummary(rfqId);
      if (!rfq.customer.phone) return;
      const offersCount = await this.prisma.client.offer.count({ where: { rfqId } });
      await this.outbox.enqueue({
        dedupeKey: `new-offer:${rfqId}:${offersCount}`,
        to: rfq.customer.phone,
        rfqId,
        body: newOfferMessage(ctx, { rfqCode: formatRfqCode(rfq.seq), offersCount, rfqId }),
      });
    });
  }

  /**
   * بعد دفع العميل لرسوم فتح العرض:
   * - المورد: تم اختيار عرضك + بيانات العميل.
   * - العميل: بيانات المحل للتواصل معه.
   */
  async offerUnlocked(rfqId: string, supplierId: string): Promise<void> {
    await this.safely('offerUnlocked', async () => {
      const ctx = await this.ctx();
      const rfq = await this.rfqSummary(rfqId);
      const offer = await this.prisma.client.offer.findUnique({
        where: { rfqId_supplierId: { rfqId, supplierId } },
        include: {
          supplier: { select: { name: true, phone: true, whatsappPhone: true, address: true } },
        },
      });
      if (!offer || offer.status !== 'UNLOCKED' || !rfq.customer.phone) return;
      const rfqCode = formatRfqCode(rfq.seq);
      const offerCode = formatOfferCode(offer.seq);
      await this.outbox.enqueueMany([
        {
          dedupeKey: `offer-selected:${offer.id}`,
          to: offer.supplier.whatsappPhone,
          rfqId,
          body: offerSelectedMessage(ctx, {
            offerCode,
            rfqCode,
            customerName: rfq.customer.name,
            customerPhone: rfq.customer.phone,
            car: carOf(rfq),
          }),
        },
        {
          dedupeKey: `supplier-details:${offer.id}`,
          to: rfq.customer.phone,
          rfqId,
          body: supplierDetailsMessage(ctx, {
            offerCode,
            rfqCode,
            supplierName: offer.supplier.name,
            supplierPhone: offer.supplier.phone,
            address: offer.supplier.address,
            rfqId,
          }),
        },
      ]);
    });
  }

  /** تذكير المورد الذي لم يرد على الطلب (مرة واحدة) */
  async offerReminder(rfqId: string, supplierId: string): Promise<void> {
    const ctx = await this.ctx();
    const rfq = await this.rfqSummary(rfqId);
    const supplier = await this.prisma.client.supplier.findUniqueOrThrow({
      where: { id: supplierId },
      select: { whatsappPhone: true },
    });
    await this.outbox.enqueue({
      dedupeKey: `offer-reminder:${rfqId}:${supplierId}`,
      to: supplier.whatsappPhone,
      rfqId,
      body: offerReminderMessage(
        ctx,
        { code: formatRfqCode(rfq.seq), car: carOf(rfq), expiresAt: rfq.expiresAt },
        this.tokens.offer({ rfqId, supplierId }, rfq.expiresAt),
      ),
    });
  }

  /** «هل تمت عملية البيع؟» للطرفين بزري نعم / لا */
  async saleQuestion(rfqId: string, now = new Date()): Promise<void> {
    const ctx = await this.ctx();
    const rfq = await this.rfqSummary(rfqId);
    const offer = rfq.selectedOfferId
      ? await this.prisma.client.offer.findUnique({
          where: { id: rfq.selectedOfferId },
          select: { supplier: { select: { whatsappPhone: true } } },
        })
      : null;
    const expires = new Date(now.getTime() + SALE_TOKEN_DAYS * 86_400_000);
    const v = { rfqCode: formatRfqCode(rfq.seq), car: carOf(rfq) };
    const msgs: OutboundMessage[] = [];
    if (rfq.customer.phone) {
      msgs.push({
        dedupeKey: `sale-question:${rfqId}:customer`,
        to: rfq.customer.phone,
        rfqId,
        body: saleQuestionMessage(ctx, v, this.tokens.sale({ rfqId, party: 'customer' }, expires)),
      });
    }
    if (offer) {
      msgs.push({
        dedupeKey: `sale-question:${rfqId}:supplier`,
        to: offer.supplier.whatsappPhone,
        rfqId,
        body: saleQuestionMessage(ctx, v, this.tokens.sale({ rfqId, party: 'supplier' }, expires)),
      });
    }
    await this.outbox.enqueueMany(msgs);
  }
}

function carOf(rfq: { make: { nameAr: string }; model: { nameAr: string }; year: number }) {
  return `${rfq.make.nameAr} ${rfq.model.nameAr} ${rfq.year}`;
}
