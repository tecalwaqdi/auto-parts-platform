import { Injectable } from '@nestjs/common';
import {
  acceptsOffers,
  computeOfferTotals,
  formatOfferCode,
  formatRfqCode,
  redactContactInfo,
  type SubmitOfferInput,
} from '@app/shared';
import { Prisma } from '@app/db';
import { Errors } from '../common/errors.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** جهة المورد: صندوق الطلبات، تقديم العرض، الاعتذار */
@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** الطلبات المفتوحة الموجهة لهذا المورد. لا تتضمن أي بيانات عن العميل. */
  async inbox(supplierId: string, now = new Date(), rfqId?: string) {
    const dispatches = await this.prisma.client.rfqDispatch.findMany({
      where: {
        supplierId,
        ...(rfqId ? { rfqId } : {}),
        declinedAt: null,
        supplier: { status: 'ACTIVE' },
        rfq: {
          status: { in: ['OPEN', 'OFFERS_RECEIVED'] },
          expiresAt: { gt: now },
          offers: { none: { supplierId } },
        },
      },
      orderBy: { sentAt: 'desc' },
      take: 100,
      include: {
        rfq: {
          include: {
            city: { select: { nameAr: true } },
            make: { select: { nameAr: true } },
            model: { select: { nameAr: true } },
            trim: { select: { nameAr: true, engine: true } },
            items: {
              select: {
                id: true,
                description: true,
                quantity: true,
                partNumber: true,
                category: { select: { nameAr: true } },
              },
            },
          },
        },
      },
    });
    return dispatches.map(({ rfq }) => ({
      rfqId: rfq.id,
      code: formatRfqCode(rfq.seq),
      city: rfq.city.nameAr,
      car: `${rfq.make.nameAr} ${rfq.model.nameAr} ${rfq.year}`,
      trim: rfq.trim ? `${rfq.trim.nameAr}${rfq.trim.engine ? ` ${rfq.trim.engine}` : ''}` : null,
      vin: rfq.vin,
      expiresAt: rfq.expiresAt,
      items: rfq.items.map((i) => ({
        id: i.id,
        category: i.category.nameAr,
        description: i.description,
        quantity: i.quantity,
        partNumber: i.partNumber,
      })),
    }));
  }

  /** طلب مفتوح واحد لهذا المورد (لنموذج واتساب والرابط البديل)، أو null إن لم يعد متاحًا */
  async openRequest(supplierId: string, rfqId: string, now = new Date()) {
    const [rfq] = await this.inbox(supplierId, now, rfqId);
    return rfq ?? null;
  }

  async submit(supplierId: string, rfqId: string, input: SubmitOfferInput, now = new Date()) {
    const db = this.prisma.client;
    const dispatch = await db.rfqDispatch.findUnique({
      where: { rfqId_supplierId: { rfqId, supplierId } },
      include: { rfq: { include: { items: true } }, supplier: { select: { status: true } } },
    });
    // فقط الموردون الذين وصلهم الطلب يمكنهم تقديم عرض عليه
    if (!dispatch) throw Errors.notFound('الطلب');
    // المورد الموقوف لا يقدّم عروضًا حتى من رابط أو نموذج واتساب قديم
    if (dispatch.supplier.status !== 'ACTIVE') throw Errors.forbidden();
    if (dispatch.declinedAt)
      throw Errors.conflict('ALREADY_DECLINED', 'سبق أن اعتذرت عن هذا الطلب');
    const { rfq } = dispatch;
    if (!acceptsOffers(rfq.status) || rfq.expiresAt <= now) {
      throw Errors.conflict('RFQ_CLOSED', 'الطلب لم يعد يستقبل عروضًا');
    }

    const items = new Map(rfq.items.map((i) => [i.id, i]));
    const seen = new Set<string>();
    for (const line of input.lines) {
      if (!items.has(line.rfqItemId)) {
        throw Errors.badRequest('INVALID_ITEM', 'صنف غير موجود في هذا الطلب');
      }
      if (seen.has(line.rfqItemId)) {
        throw Errors.badRequest('DUPLICATE_ITEM', 'لا يمكن تسعير الصنف نفسه مرتين');
      }
      seen.add(line.rfqItemId);
    }

    const deliveryFee = input.deliveryAvailable ? input.deliveryFee : 0;
    // الإجمالي يحسبه الخادم دائمًا
    const totals = computeOfferTotals(
      input.lines.map((l) => ({
        quantityAvailable: l.quantityAvailable,
        quantityRequested: items.get(l.rfqItemId)!.quantity,
        unitPrice: l.unitPrice,
      })),
      deliveryFee,
    );

    const offerNote = input.note ? redactContactInfo(input.note) : null;
    const lineNotes = input.lines.map((l) => (l.note ? redactContactInfo(l.note) : null));
    const validUntil = new Date(
      Math.min(now.getTime() + input.validityHours * 3_600_000, rfq.expiresAt.getTime()),
    );

    try {
      const offer = await db.$transaction(async (tx) => {
        const offer = await tx.offer.create({
          data: {
            rfqId,
            supplierId,
            itemsTotal: totals.itemsTotal,
            deliveryAvailable: input.deliveryAvailable,
            deliveryFee,
            deliveryDays: input.deliveryAvailable ? (input.deliveryDays ?? null) : null,
            total: totals.total,
            warrantyMonths: input.warrantyMonths,
            vatRegistered: input.vatRegistered,
            validUntil,
            note: offerNote?.text ?? null,
            noteRedacted: !!offerNote?.redacted || lineNotes.some((n) => n?.redacted),
            lines: {
              create: input.lines.map((l, i) => ({
                rfqItemId: l.rfqItemId,
                condition: l.condition,
                quantity: totals.lines[i]!.quantity,
                unitPrice: l.unitPrice,
                lineTotal: totals.lines[i]!.lineTotal,
                note: lineNotes[i]?.text ?? null,
              })),
            },
          },
        });
        await tx.rfq.updateMany({
          where: { id: rfqId, status: 'OPEN' },
          data: { status: 'OFFERS_RECEIVED' },
        });
        return offer;
      });
      await this.notifications.newOfferForCustomer(rfqId);
      return {
        id: offer.id,
        code: formatOfferCode(offer.seq),
        itemsTotal: offer.itemsTotal,
        deliveryFee: offer.deliveryFee,
        total: offer.total,
        validUntil: offer.validUntil,
        noteRedacted: offer.noteRedacted,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict('OFFER_EXISTS', 'سبق أن قدمت عرضًا على هذا الطلب');
      }
      throw err;
    }
  }

  async decline(supplierId: string, rfqId: string, reason: string | undefined, now = new Date()) {
    const updated = await this.prisma.client.rfqDispatch.updateMany({
      where: { rfqId, supplierId, declinedAt: null, rfq: { offers: { none: { supplierId } } } },
      data: { declinedAt: now, declineReason: reason ?? null },
    });
    if (updated.count !== 1) throw Errors.notFound('الطلب');
    return { declined: true };
  }
}
