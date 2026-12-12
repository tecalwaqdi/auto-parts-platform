import { Injectable } from '@nestjs/common';
import { resolveSaleConfirmation, type SaleAnswer, type SaleOutcome } from '@app/shared';
import type { Prisma } from '@app/db';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

type Party = 'customer' | 'supplier';

/** تأكيد إتمام البيع من الطرفين ومعالجة الخلاف (القسم 6، الشكل 7) */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** إجابة أحد الطرفين. الإجابة نهائية ولا تتغير بعد تسجيلها. */
  async answer(
    rfqId: string,
    party: Party,
    actor: { userId: string; supplierId?: string },
    answer: SaleAnswer,
    now = new Date(),
  ) {
    const db = this.prisma.client;
    const rfq = await db.rfq.findUnique({
      where: { id: rfqId },
      include: { saleConfirmation: true, selectedOffer: { select: { supplierId: true } } },
    });
    const owns =
      party === 'customer'
        ? rfq?.customerId === actor.userId
        : !!actor.supplierId && rfq?.selectedOffer?.supplierId === actor.supplierId;
    if (!rfq || !owns || !rfq.saleConfirmation) throw Errors.notFound('الطلب');
    if (rfq.saleConfirmation.resolvedAt) {
      throw Errors.conflict('ALREADY_RESOLVED', 'تم إغلاق هذا الطلب مسبقًا');
    }

    const field = party === 'customer' ? 'customerAnswer' : 'supplierAnswer';
    const updated = await db.saleConfirmation.updateMany({
      where: { id: rfq.saleConfirmation.id, [field]: null, resolvedAt: null },
      data: { [field]: answer },
    });
    if (updated.count !== 1) throw Errors.conflict('ALREADY_ANSWERED', 'سبق تسجيل إجابتك');

    return this.evaluate(rfqId, now);
  }

  /** يقيّم الإجابات ويطبّق النتيجة إن حُسمت */
  async evaluate(rfqId: string, now = new Date()): Promise<SaleOutcome> {
    const db = this.prisma.client;
    const settings = await this.settings.get();
    const sc = await db.saleConfirmation.findUniqueOrThrow({ where: { rfqId } });
    if (sc.resolvedAt) return { outcome: 'PENDING' };

    const result = resolveSaleConfirmation({
      customer: sc.customerAnswer,
      supplier: sc.supplierAnswer,
      deadlinePassed: sc.deadlineAt <= now,
      noReplyDefault: settings.saleConfirmation.noReplyDefault,
    });
    if (result.outcome === 'PENDING') return result;

    await db.$transaction(async (tx) => {
      const claimed = await tx.saleConfirmation.updateMany({
        where: { id: sc.id, resolvedAt: null },
        data: { resolvedAt: now },
      });
      if (claimed.count !== 1) return;
      if (result.outcome === 'DISPUTE') {
        await tx.rfq.updateMany({
          where: { id: rfqId, status: 'PAID' },
          data: { status: 'DISPUTED' },
        });
        await tx.dispute.create({ data: { rfqId } });
        await this.audit.log(
          {
            actorId: null,
            action: 'DISPUTE_OPENED',
            entityType: 'Rfq',
            entityId: rfqId,
            reason: result.reason,
          },
          tx,
        );
        return;
      }
      await this.applyOutcome(tx, rfqId, result.outcome, now);
      await this.audit.log(
        {
          actorId: null,
          action: `SALE_${result.outcome}`,
          entityType: 'Rfq',
          entityId: rfqId,
          reason: result.reason,
        },
        tx,
      );
    });
    return result;
  }

  private async applyOutcome(
    tx: Prisma.TransactionClient,
    rfqId: string,
    outcome: 'COMPLETED' | 'NOT_SOLD',
    now: Date,
  ): Promise<void> {
    const rfq = await tx.rfq.findUniqueOrThrow({ where: { id: rfqId } });
    const moved = await tx.rfq.updateMany({
      where: { id: rfqId, status: { in: ['PAID', 'DISPUTED'] } },
      data: { status: outcome },
    });
    if (moved.count !== 1 || !rfq.selectedOfferId) return;
    await tx.commission.updateMany({
      where: { offerId: rfq.selectedOfferId, status: 'PROVISIONAL' },
      data:
        outcome === 'COMPLETED'
          ? { status: 'CONFIRMED', confirmedAt: now }
          : { status: 'VOIDED', voidedAt: now },
    });
  }

  /** قرار الإدارة في النزاع، يُسجل في سجل التدقيق */
  async resolveDispute(
    rfqId: string,
    outcome: 'COMPLETED' | 'NOT_SOLD',
    actorId: string,
    resolution: string,
    now = new Date(),
  ) {
    const db = this.prisma.client;
    const dispute = await db.dispute.findUnique({ where: { rfqId } });
    if (!dispute) throw Errors.notFound('النزاع');
    if (dispute.status !== 'OPEN') throw Errors.conflict('ALREADY_RESOLVED', 'تم حل النزاع مسبقًا');
    await db.$transaction(async (tx) => {
      const claimed = await tx.dispute.updateMany({
        where: { id: dispute.id, status: 'OPEN' },
        data: { status: 'RESOLVED', resolution, resolvedById: actorId, resolvedAt: now },
      });
      if (claimed.count !== 1) throw Errors.conflict('ALREADY_RESOLVED', 'تم حل النزاع مسبقًا');
      await this.applyOutcome(tx, rfqId, outcome, now);
      await this.audit.log(
        {
          actorId,
          action: 'DISPUTE_RESOLVED',
          entityType: 'Rfq',
          entityId: rfqId,
          reason: resolution,
          data: { outcome },
        },
        tx,
      );
    });
    return { status: outcome };
  }

  /** مهمة دورية: تطبيق قاعدة عدم الرد على الطلبات التي انتهت مهلتها */
  async sweepDue(now = new Date()): Promise<number> {
    const due = await this.prisma.client.saleConfirmation.findMany({
      where: { resolvedAt: null, deadlineAt: { lte: now } },
      select: { rfqId: true },
      take: 500,
    });
    for (const { rfqId } of due) await this.evaluate(rfqId, now);
    return due.length;
  }
}
