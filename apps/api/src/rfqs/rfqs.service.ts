import { Injectable } from '@nestjs/common';
import {
  checkSupplierEligibility,
  computeOpenFee,
  formatOfferCode,
  formatRfqCode,
  type CreateRfqInput,
  type RfqStatus,
} from '@app/shared';
import { Errors } from '../common/errors.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';

const CANCELLABLE: RfqStatus[] = ['DRAFT', 'OPEN', 'OFFERS_RECEIVED', 'OFFER_SELECTED'];
/** الحالات التي يُكشف فيها المورد المختار للعميل */
const UNLOCKED_STATES: RfqStatus[] = ['PAID', 'COMPLETED', 'NOT_SOLD', 'DISPUTED'];

/** طلبات العميل: الإنشاء والتوزيع والعرض والاختيار والإلغاء */
@Injectable()
export class RfqsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly suppliers: SuppliersService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(customerId: string, input: CreateRfqInput, now = new Date()) {
    const db = this.prisma.client;
    const settings = await this.settings.get();
    if (input.items.length > settings.maxItemsPerRfq) {
      throw Errors.badRequest(
        'TOO_MANY_ITEMS',
        `الحد الأقصى ${settings.maxItemsPerRfq} قطع في الطلب`,
      );
    }

    // التحقق من اتساق البيانات المرجعية قبل الحفظ
    const [city, model, trim, categories, partNames] = await Promise.all([
      db.city.findFirst({ where: { id: input.cityId, isActive: true } }),
      db.carModel.findFirst({ where: { id: input.modelId, makeId: input.makeId, isActive: true } }),
      input.trimId
        ? db.trim.findFirst({ where: { id: input.trimId, modelId: input.modelId } })
        : null,
      db.partCategory.findMany({
        where: { id: { in: input.items.map((i) => i.categoryId) }, isActive: true },
        select: { id: true },
      }),
      db.partName.findMany({
        where: { id: { in: input.items.flatMap((i) => (i.partNameId ? [i.partNameId] : [])) } },
        select: { id: true, categoryId: true },
      }),
    ]);
    if (!city) throw Errors.badRequest('INVALID_CITY', 'المدينة غير متاحة');
    if (!model) throw Errors.badRequest('INVALID_MODEL', 'الموديل لا يتبع الشركة المختارة');
    if (input.year < model.yearFrom || (model.yearTo !== null && input.year > model.yearTo)) {
      throw Errors.badRequest('INVALID_YEAR', 'سنة الصنع خارج نطاق هذا الموديل');
    }
    if (input.trimId && !trim) throw Errors.badRequest('INVALID_TRIM', 'الفئة لا تتبع الموديل');
    const categoryIds = new Set(categories.map((c) => c.id));
    const partCategory = new Map(partNames.map((p) => [p.id, p.categoryId]));
    for (const item of input.items) {
      if (!categoryIds.has(item.categoryId)) {
        throw Errors.badRequest('INVALID_CATEGORY', 'تصنيف القطعة غير صحيح');
      }
      if (item.partNameId && partCategory.get(item.partNameId) !== item.categoryId) {
        throw Errors.badRequest('INVALID_PART', 'اسم القطعة لا يتبع التصنيف المختار');
      }
    }

    const expiresAt = new Date(now.getTime() + settings.rfqOpenHours * 3_600_000);

    const { rfq, supplierIds } = await db.$transaction(async (tx) => {
      const rfq = await tx.rfq.create({
        data: {
          customerId,
          cityId: input.cityId,
          makeId: input.makeId,
          modelId: input.modelId,
          year: input.year,
          trimId: input.trimId ?? null,
          vin: input.vin ?? null,
          notes: input.notes ?? null,
          status: 'OPEN',
          expiresAt,
          items: {
            create: input.items.map((i) => ({
              categoryId: i.categoryId,
              partNameId: i.partNameId ?? null,
              description: i.description,
              quantity: i.quantity,
              partNumber: i.partNumber ?? null,
              imageKeys: i.imageKeys,
            })),
          },
        },
      });

      // التوزيع: الموردون النشطون في المدينة، المطابقون للماركة والتصنيف، وضمن حد المديونية
      const candidates = await tx.supplier.findMany({
        where: { status: 'ACTIVE', cities: { some: { cityId: input.cityId } } },
        include: {
          cities: { select: { cityId: true } },
          makes: { select: { makeId: true } },
          categories: { select: { categoryId: true } },
        },
      });
      const credit = await this.suppliers.creditFor(
        candidates.map((s) => s.id),
        tx,
      );
      const target = {
        cityId: input.cityId,
        makeId: input.makeId,
        categoryIds: [...categoryIds],
      };
      const eligible = candidates.filter(
        (s) =>
          checkSupplierEligibility(
            {
              status: s.status,
              cityIds: s.cities.map((c) => c.cityId),
              makeIds: s.makes.map((m) => m.makeId),
              categoryIds: s.categories.map((c) => c.categoryId),
            },
            credit.get(s.id) ?? { outstandingAmount: 0, outstandingCount: 0 },
            this.suppliers.effectiveLimit(s, settings.creditLimit),
            target,
          ).eligible,
      );
      if (eligible.length > 0) {
        await tx.rfqDispatch.createMany({
          data: eligible.map((s) => ({ rfqId: rfq.id, supplierId: s.id, sentAt: now })),
        });
      }
      return { rfq, supplierIds: eligible.map((s) => s.id) };
    });

    if (supplierIds.length > 0) {
      await this.notifications.newRfqForSuppliers(rfq.id, supplierIds);
    } else {
      await this.notifications.noSuppliersAvailable(rfq.id);
    }

    return {
      id: rfq.id,
      code: formatRfqCode(rfq.seq),
      status: rfq.status,
      expiresAt: rfq.expiresAt,
      dispatchedTo: supplierIds.length,
    };
  }

  async listMine(customerId: string) {
    const rfqs = await this.prisma.client.rfq.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        make: { select: { nameAr: true } },
        model: { select: { nameAr: true } },
        city: { select: { nameAr: true } },
        _count: { select: { offers: true, items: true } },
      },
    });
    return rfqs.map((r) => ({
      id: r.id,
      code: formatRfqCode(r.seq),
      status: r.status,
      car: `${r.make.nameAr} ${r.model.nameAr} ${r.year}`,
      city: r.city.nameAr,
      itemsCount: r._count.items,
      offersCount: r._count.offers,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }));
  }

  /** يحمّل الطلب ويتأكد أنه للعميل نفسه (لا نكشف وجود طلبات الآخرين) */
  async getOwned(rfqId: string, customerId: string) {
    const rfq = await this.prisma.client.rfq.findUnique({ where: { id: rfqId } });
    if (!rfq || rfq.customerId !== customerId) throw Errors.notFound('الطلب');
    return rfq;
  }

  /**
   * تفاصيل الطلب للعميل مع العروض مجهولة الهوية.
   * بيانات المورد لا تُقرأ من قاعدة البيانات أصلًا إلا للعرض المدفوع.
   */
  async getForCustomer(rfqId: string, customerId: string, now = new Date()) {
    await this.getOwned(rfqId, customerId);
    const settings = await this.settings.get();
    const rfq = await this.prisma.client.rfq.findUniqueOrThrow({
      where: { id: rfqId },
      include: {
        make: { select: { nameAr: true } },
        model: { select: { nameAr: true } },
        city: { select: { nameAr: true } },
        items: {
          select: {
            id: true,
            description: true,
            quantity: true,
            partNumber: true,
            category: { select: { nameAr: true } },
          },
        },
        offers: {
          where: { status: { in: ['SUBMITTED', 'SELECTED', 'UNLOCKED'] } },
          orderBy: { total: 'asc' },
          select: {
            id: true,
            seq: true,
            status: true,
            itemsTotal: true,
            deliveryAvailable: true,
            deliveryFee: true,
            deliveryDays: true,
            total: true,
            warrantyMonths: true,
            vatRegistered: true,
            validUntil: true,
            note: true,
            lines: {
              select: {
                rfqItemId: true,
                condition: true,
                quantity: true,
                unitPrice: true,
                lineTotal: true,
                note: true,
              },
            },
          },
        },
      },
    });

    const unlocked = UNLOCKED_STATES.includes(rfq.status) && rfq.selectedOfferId;
    const supplier = unlocked
      ? await this.prisma.client.offer.findUniqueOrThrow({
          where: { id: rfq.selectedOfferId! },
          select: {
            supplier: {
              select: {
                name: true,
                whatsappPhone: true,
                address: true,
                latitude: true,
                longitude: true,
                baseCity: { select: { nameAr: true } },
              },
            },
          },
        })
      : null;

    return {
      id: rfq.id,
      code: formatRfqCode(rfq.seq),
      status: rfq.status,
      car: { make: rfq.make.nameAr, model: rfq.model.nameAr, year: rfq.year, vin: rfq.vin },
      city: rfq.city.nameAr,
      notes: rfq.notes,
      expiresAt: rfq.expiresAt,
      items: rfq.items.map((i) => ({
        id: i.id,
        category: i.category.nameAr,
        description: i.description,
        quantity: i.quantity,
        partNumber: i.partNumber,
      })),
      selectedOfferId: rfq.selectedOfferId,
      offers: rfq.offers.map((o) => ({
        id: o.id,
        code: formatOfferCode(o.seq),
        status: o.status,
        itemsTotal: o.itemsTotal,
        deliveryAvailable: o.deliveryAvailable,
        deliveryFee: o.deliveryFee,
        deliveryDays: o.deliveryDays,
        total: o.total,
        warrantyMonths: o.warrantyMonths,
        vatRegistered: o.vatRegistered,
        validUntil: o.validUntil,
        expired: o.validUntil <= now,
        note: o.note,
        lines: o.lines,
        openFee: computeOpenFee(settings.openFee, o.total),
      })),
      supplier: supplier
        ? {
            name: supplier.supplier.name,
            phone: supplier.supplier.whatsappPhone,
            city: supplier.supplier.baseCity.nameAr,
            address: supplier.supplier.address,
            location:
              supplier.supplier.latitude !== null && supplier.supplier.longitude !== null
                ? { lat: supplier.supplier.latitude, lng: supplier.supplier.longitude }
                : null,
          }
        : null,
    };
  }

  /** اختيار عرض = حجز مؤقت حتى يكتمل الدفع (القسم 6) */
  async selectOffer(rfqId: string, customerId: string, offerId: string, now = new Date()) {
    const rfq = await this.getOwned(rfqId, customerId);
    const settings = await this.settings.get();
    if (rfq.status !== 'OFFERS_RECEIVED' && rfq.status !== 'OFFER_SELECTED') {
      throw Errors.conflict('INVALID_STATE', 'لا يمكن اختيار عرض في حالة الطلب الحالية');
    }
    if (rfq.expiresAt <= now) throw Errors.conflict('RFQ_EXPIRED', 'انتهت مدة الطلب');

    const offer = await this.prisma.client.offer.findFirst({
      where: { id: offerId, rfqId, status: { in: ['SUBMITTED', 'SELECTED'] } },
    });
    if (!offer) throw Errors.notFound('العرض');
    const minValidUntil = new Date(now.getTime() + settings.minOfferValidityToPayMinutes * 60_000);
    if (offer.validUntil <= minValidUntil) {
      throw Errors.conflict('OFFER_EXPIRING', 'صلاحية هذا العرض انتهت أو على وشك الانتهاء');
    }
    if (rfq.selectedOfferId === offerId && rfq.status === 'OFFER_SELECTED') {
      return {
        selectedOfferId: offerId,
        holdUntil: this.holdUntil(rfq.selectedAt!, settings.selectionHoldMinutes),
      };
    }

    await this.prisma.client.$transaction(async (tx) => {
      // تحديث مشروط: يفشل إن تغيرت حالة الطلب بالتوازي
      const updated = await tx.rfq.updateMany({
        where: { id: rfqId, status: rfq.status, selectedOfferId: rfq.selectedOfferId },
        data: { status: 'OFFER_SELECTED', selectedOfferId: offerId, selectedAt: now },
      });
      if (updated.count !== 1) throw Errors.conflict('CONCURRENT_UPDATE', 'تغيّر الطلب، حدّث الصفحة');
      if (rfq.selectedOfferId) {
        await tx.offer.updateMany({
          where: { id: rfq.selectedOfferId, status: 'SELECTED' },
          data: { status: 'SUBMITTED' },
        });
      }
      await tx.offer.update({ where: { id: offerId }, data: { status: 'SELECTED' } });
    });
    return {
      selectedOfferId: offerId,
      holdUntil: this.holdUntil(now, settings.selectionHoldMinutes),
    };
  }

  private holdUntil(selectedAt: Date, minutes: number): Date {
    return new Date(selectedAt.getTime() + minutes * 60_000);
  }

  async cancel(rfqId: string, customerId: string) {
    const rfq = await this.getOwned(rfqId, customerId);
    if (!CANCELLABLE.includes(rfq.status)) {
      throw Errors.conflict('INVALID_STATE', 'لا يمكن إلغاء الطلب بعد الدفع');
    }
    const updated = await this.prisma.client.rfq.updateMany({
      where: { id: rfqId, status: { in: CANCELLABLE } },
      data: { status: 'CANCELLED' },
    });
    if (updated.count !== 1) throw Errors.conflict('CONCURRENT_UPDATE', 'تغيّر الطلب، حدّث الصفحة');
    return { status: 'CANCELLED' as const };
  }
}
