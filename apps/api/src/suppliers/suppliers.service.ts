import { Injectable } from '@nestjs/common';
import {
  evaluateCredit,
  maskPhone,
  type CreditLimit,
  type CreditState,
  type SupplierCredit,
  type SupplierStatus,
} from '@app/shared';
import type { Prisma } from '@app/db';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateSupplierInput } from './suppliers.schemas.js';

type Db = Prisma.TransactionClient;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** العمولات غير المسددة (مبدئية + مؤكدة) لكل مورد */
  async creditFor(
    supplierIds: string[],
    db: Db = this.prisma.client,
  ): Promise<Map<string, SupplierCredit>> {
    const rows = await db.commission.groupBy({
      by: ['supplierId'],
      where: { supplierId: { in: supplierIds }, status: { in: ['PROVISIONAL', 'CONFIRMED'] } },
      _sum: { amount: true },
      _count: { _all: true },
    });
    const map = new Map<string, SupplierCredit>(
      supplierIds.map((id) => [id, { outstandingAmount: 0, outstandingCount: 0 }]),
    );
    for (const r of rows) {
      map.set(r.supplierId, {
        outstandingAmount: r._sum.amount ?? 0,
        outstandingCount: r._count._all,
      });
    }
    return map;
  }

  /** حد المديونية الفعلي: الخاص بالمورد إن وُجد وإلا العام */
  effectiveLimit(
    supplier: { creditLimitAmount: number | null; creditLimitCount: number | null },
    global: CreditLimit,
  ): CreditLimit {
    return {
      maxAmount: supplier.creditLimitAmount ?? global.maxAmount,
      maxUnpaidCount: supplier.creditLimitCount ?? global.maxUnpaidCount,
      warnAtBasisPoints: global.warnAtBasisPoints,
    };
  }

  async create(input: CreateSupplierInput, actorId: string) {
    const db = this.prisma.client;
    const exists = await db.supplier.findUnique({ where: { phone: input.phone } });
    if (exists) throw Errors.conflict('SUPPLIER_EXISTS', 'يوجد مورد مسجل بهذا الرقم');

    const cityIds = Array.from(new Set([input.baseCityId, ...input.cityIds]));
    return db.$transaction(async (tx) => {
      const supplier = await tx.supplier.create({
        data: {
          name: input.name,
          ownerName: input.ownerName ?? null,
          phone: input.phone,
          whatsappPhone: input.whatsappPhone ?? input.phone,
          baseCityId: input.baseCityId,
          address: input.address ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          vatNumber: input.vatNumber ?? null,
          cities: { create: cityIds.map((cityId) => ({ cityId })) },
          makes: { create: input.makeIds.map((makeId) => ({ makeId })) },
          categories: { create: input.categoryIds.map((categoryId) => ({ categoryId })) },
        },
      });
      await this.audit.log(
        { actorId, action: 'SUPPLIER_CREATED', entityType: 'Supplier', entityId: supplier.id },
        tx,
      );
      return supplier;
    });
  }

  async setStatus(id: string, status: SupplierStatus, actorId: string, reason: string) {
    const db = this.prisma.client;
    const supplier = await db.supplier.findUnique({ where: { id } });
    if (!supplier) throw Errors.notFound('المورد');
    if (supplier.status === status) return supplier;
    return db.$transaction(async (tx) => {
      const updated = await tx.supplier.update({ where: { id }, data: { status } });
      await this.audit.log(
        {
          actorId,
          action: 'SUPPLIER_STATUS_CHANGED',
          entityType: 'Supplier',
          entityId: id,
          reason,
          data: { from: supplier.status, to: status },
        },
        tx,
      );
      return updated;
    });
  }

  /** قائمة الموردين للإدارة مع حالة المديونية. الأرقام مخفية جزئيًا. */
  async list() {
    const db = this.prisma.client;
    const [suppliers, settings] = await Promise.all([
      db.supplier.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          baseCity: { select: { nameAr: true } },
          cities: { select: { cityId: true } },
          makes: { select: { makeId: true } },
          categories: { select: { categoryId: true } },
        },
      }),
      this.settings.get(),
    ]);
    const credit = await this.creditFor(suppliers.map((s) => s.id));
    return suppliers.map((s) => {
      const c = credit.get(s.id) ?? { outstandingAmount: 0, outstandingCount: 0 };
      const state: CreditState = evaluateCredit(c, this.effectiveLimit(s, settings.creditLimit));
      return {
        id: s.id,
        name: s.name,
        phone: maskPhone(s.phone),
        city: s.baseCity.nameAr,
        status: s.status,
        cityIds: s.cities.map((x) => x.cityId),
        makeIds: s.makes.map((x) => x.makeId),
        categoryIds: s.categories.map((x) => x.categoryId),
        credit: { ...c, state },
        createdAt: s.createdAt,
      };
    });
  }
}
