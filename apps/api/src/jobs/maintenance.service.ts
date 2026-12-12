import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SalesService } from '../sales/sales.service.js';
import { SettingsService } from '../settings/settings.service.js';

export interface SweepResult {
  expiredRfqs: number;
  releasedSelections: number;
  expiredOffers: number;
  resolvedSales: number;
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
  ) {}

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

    return {
      expiredRfqs: expiredRfqs.count,
      releasedSelections,
      expiredOffers: expiredOffers.count,
      resolvedSales,
    };
  }
}
