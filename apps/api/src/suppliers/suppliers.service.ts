import { Injectable } from '@nestjs/common';
import { maskPhone, type SupplierStatus } from '@app/shared';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateSupplierInput } from './suppliers.schemas.js';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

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

  /** قائمة الموردين للإدارة. الأرقام مخفية جزئيًا. */
  async list() {
    const suppliers = await this.prisma.client.supplier.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        baseCity: { select: { nameAr: true } },
        cities: { select: { cityId: true } },
        makes: { select: { makeId: true } },
        categories: { select: { categoryId: true } },
      },
    });
    return suppliers.map((s) => {
      return {
        id: s.id,
        name: s.name,
        phone: maskPhone(s.phone),
        city: s.baseCity.nameAr,
        status: s.status,
        cityIds: s.cities.map((x) => x.cityId),
        makeIds: s.makes.map((x) => x.makeId),
        categoryIds: s.categories.map((x) => x.categoryId),
        createdAt: s.createdAt,
      };
    });
  }
}
