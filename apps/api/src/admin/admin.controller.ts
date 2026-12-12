import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ADMIN_ROLES, formatRfqCode } from '@app/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SalesService } from '../sales/sales.service.js';

const resolveDisputeSchema = z.object({
  outcome: z.enum(['COMPLETED', 'NOT_SOLD']),
  resolution: z.string().trim().min(5).max(1000),
});

/** لوحة الإدارة: مؤشرات الصفحة الرئيسية والطلبات التي تحتاج تدخلًا (القسم 8) */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
  ) {}

  @Roles(...ADMIN_ROLES)
  @Get('overview')
  async overview() {
    const db = this.prisma.client;
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [newRfqs, withOffers, openOffers, feesCollected, unpaidCommissions, needsAttention] =
      await Promise.all([
        db.rfq.count({ where: { createdAt: { gte: since } } }),
        db.rfq.count({ where: { createdAt: { gte: since }, offers: { some: {} } } }),
        db.offer.count({ where: { createdAt: { gte: since }, status: 'UNLOCKED' } }),
        db.payment.aggregate({
          where: { status: 'SUCCEEDED', confirmedAt: { gte: since } },
          _sum: { amount: true },
        }),
        db.commission.aggregate({
          where: { status: { in: ['PROVISIONAL', 'CONFIRMED'] } },
          _sum: { amount: true },
        }),
        db.rfq.findMany({
          where: {
            OR: [
              { status: 'DISPUTED' },
              // طلبات مفتوحة منذ أكثر من 6 ساعات بلا عروض
              {
                status: 'OPEN',
                createdAt: { lte: new Date(Date.now() - 6 * 3_600_000) },
              },
            ],
          },
          orderBy: { createdAt: 'asc' },
          take: 20,
          include: {
            city: { select: { nameAr: true } },
            make: { select: { nameAr: true } },
            model: { select: { nameAr: true } },
            _count: { select: { offers: true, items: true } },
          },
        }),
      ]);
    return {
      periodDays: 30,
      newRfqs,
      offerRate: newRfqs === 0 ? 0 : withOffers / newRfqs,
      unlockedOffers: openOffers,
      feesCollected: feesCollected._sum.amount ?? 0,
      unpaidCommissions: unpaidCommissions._sum.amount ?? 0,
      needsAttention: needsAttention.map((r) => ({
        id: r.id,
        code: formatRfqCode(r.seq),
        status: r.status,
        city: r.city.nameAr,
        car: `${r.make.nameAr} ${r.model.nameAr} ${r.year}`,
        items: r._count.items,
        offers: r._count.offers,
        createdAt: r.createdAt,
      })),
    };
  }

  @Roles('SYSTEM_ADMIN', 'OPERATIONS')
  @Post('rfqs/:id/dispute/resolve')
  @HttpCode(200)
  resolveDispute(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(resolveDisputeSchema)) body: z.infer<typeof resolveDisputeSchema>,
  ) {
    return this.sales.resolveDispute(id, body.outcome, user.id, body.resolution);
  }
}
