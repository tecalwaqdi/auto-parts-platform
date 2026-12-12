import { Injectable } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WhatsAppOutbox } from '../whatsapp/outbox.service.js';
import { SalesService } from '../sales/sales.service.js';
import { SettingsService } from '../settings/settings.service.js';

export interface SweepResult {
  expiredRfqs: number;
  releasedSelections: number;
  expiredOffers: number;
  resolvedSales: number;
  offerReminders: number;
  saleQuestions: number;
  messagesRetried: number;
}

/**
 * المهام الدورية (المتابعة الآلية، القسم 7). كل دالة آمنة للتشغيل المتكرر والمتوازي
 * لأنها تستخدم تحديثات مشروطة.
 */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly sales: SalesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: WhatsAppOutbox,
  ) {}

  private readonly logger = new Logger('Maintenance');

  async sweep(now = new Date()): Promise<SweepResult> {
    const db = this.prisma.client;
    const settings = await this.settings.get();

    // 1) حجز العرض انتهى دون دفع: يعود الطلب لقائمة العروض
    const holdCutoff = new Date(now.getTime() - settings.selectionHoldMinutes * 60_000);
    const stale = await db.rfq.findMany({
      where: {
        status: 'OFFER_SELECTED',
        selectedAt: { lte: holdCutoff },
        payments: { none: { status: 'PENDING' } },
      },
      select: { id: true, selectedOfferId: true, selectedAt: true },
    });
    let releasedSelections = 0;
    for (const r of stale) {
      const res = await db.$transaction(async (tx) => {
        const moved = await tx.rfq.updateMany({
          where: { id: r.id, status: 'OFFER_SELECTED', selectedAt: r.selectedAt },
          data: { status: 'OFFERS_RECEIVED', selectedOfferId: null, selectedAt: null },
        });
        if (moved.count === 1 && r.selectedOfferId) {
          await tx.offer.updateMany({
            where: { id: r.selectedOfferId, status: 'SELECTED' },
            data: { status: 'SUBMITTED' },
          });
        }
        return moved.count;
      });
      releasedSelections += res;
    }

    // 2) العروض المنتهية الصلاحية
    const expiredOffers = await db.offer.updateMany({
      where: { status: 'SUBMITTED', validUntil: { lte: now } },
      data: { status: 'EXPIRED' },
    });

    // 3) الطلبات التي انتهت مدتها دون دفع
    const expiredRfqs = await db.rfq.updateMany({
      where: { status: { in: ['OPEN', 'OFFERS_RECEIVED'] }, expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });

    // 4) قاعدة عدم الرد في تأكيد البيع
    const resolvedSales = await this.sales.sweepDue(now);

    // 5) تذكير الموردين الذين لم يردوا (مرة واحدة لكل مورد وطلب)
    const offerReminders = await this.sendOfferReminders(now, settings.supplierReminderAfterHours);

    // 6) سؤال «هل تمت عملية البيع؟» عند حلول موعده
    const saleQuestions = await this.sendSaleQuestions(now);

    // 7) إعادة محاولة رسائل واتساب التي فشل إرسالها
    const messagesRetried = await this.outbox.retryDue(now);

    return {
      expiredRfqs: expiredRfqs.count,
      releasedSelections,
      expiredOffers: expiredOffers.count,
      resolvedSales,
      offerReminders,
      saleQuestions,
      messagesRetried,
    };
  }

  private async sendOfferReminders(now: Date, afterHours: number): Promise<number> {
    const db = this.prisma.client;
    const due = await db.rfqDispatch.findMany({
      where: {
        remindedAt: null,
        declinedAt: null,
        sentAt: { lte: new Date(now.getTime() - afterHours * 3_600_000) },
        supplier: { status: 'ACTIVE' },
        rfq: { status: { in: ['OPEN', 'OFFERS_RECEIVED'] }, expiresAt: { gt: now } },
      },
      select: { id: true, rfqId: true, supplierId: true },
      take: 200,
    });
    let sent = 0;
    for (const d of due) {
      // من قدّم عرضه لا يحتاج تذكيرًا؛ نعلّمه حتى لا يُفحص مرة أخرى
      const hasOffer = await db.offer.count({
        where: { rfqId: d.rfqId, supplierId: d.supplierId },
      });
      const claimed = await db.rfqDispatch.updateMany({
        where: { id: d.id, remindedAt: null },
        data: { remindedAt: now },
      });
      if (claimed.count !== 1 || hasOffer > 0) continue;
      try {
        await this.notifications.offerReminder(d.rfqId, d.supplierId);
        sent++;
      } catch (err) {
        this.logger.error(`offer reminder ${d.id} failed: ${(err as Error).message}`);
      }
    }
    return sent;
  }

  private async sendSaleQuestions(now: Date): Promise<number> {
    const db = this.prisma.client;
    const due = await db.saleConfirmation.findMany({
      where: { notifiedAt: null, resolvedAt: null, askAt: { lte: now } },
      select: { id: true, rfqId: true },
      take: 200,
    });
    let sent = 0;
    for (const sc of due) {
      const claimed = await db.saleConfirmation.updateMany({
        where: { id: sc.id, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (claimed.count !== 1) continue;
      try {
        await this.notifications.saleQuestion(sc.rfqId, now);
        sent++;
      } catch (err) {
        this.logger.error(`sale question ${sc.rfqId} failed: ${(err as Error).message}`);
      }
    }
    return sent;
  }
}
