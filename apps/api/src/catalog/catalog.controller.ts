import { Controller, Get, Param, Query } from '@nestjs/common';
import { normalizeDigits } from '@app/shared';
import { Public } from '../auth/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** البيانات المرجعية العامة: المدن، الماركات، الموديلات، تصنيفات القطع */
@Public()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  /** تظهر فقط المدن التي بها موردون فعّالون، حتى لا ينتظر العميل بلا فائدة (القسم 4) */
  @Get('cities')
  cities() {
    return this.prisma.client.city.findMany({
      where: { isActive: true, supplierCities: { some: { supplier: { status: 'ACTIVE' } } } },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, slug: true, nameAr: true, nameEn: true },
    });
  }

  @Get('makes')
  makes() {
    return this.prisma.client.make.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, slug: true, nameAr: true, nameEn: true },
    });
  }

  @Get('makes/:makeId/models')
  models(@Param('makeId') makeId: string) {
    return this.prisma.client.carModel.findMany({
      where: { makeId, isActive: true },
      orderBy: { nameAr: 'asc' },
      select: {
        id: true,
        slug: true,
        nameAr: true,
        nameEn: true,
        yearFrom: true,
        yearTo: true,
        trims: { select: { id: true, nameAr: true, engine: true, yearFrom: true, yearTo: true } },
      },
    });
  }

  @Get('categories')
  categories() {
    return this.prisma.client.partCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        slug: true,
        nameAr: true,
        nameEn: true,
        icon: true,
        partNames: {
          select: { id: true, nameAr: true, synonyms: true },
          orderBy: { nameAr: 'asc' },
        },
      },
    });
  }

  /** بحث بالاسم أو المرادف: "تيل" يجد "فحمات" */
  @Get('parts/search')
  async searchParts(@Query('q') q?: string) {
    const term = normalizeDigits(q ?? '').trim();
    if (term.length < 2) return [];
    return this.prisma.client.partName.findMany({
      where: {
        OR: [
          { nameAr: { contains: term, mode: 'insensitive' } },
          { nameEn: { contains: term, mode: 'insensitive' } },
          { synonyms: { has: term } },
        ],
      },
      take: 20,
      select: {
        id: true,
        nameAr: true,
        synonyms: true,
        category: { select: { id: true, nameAr: true } },
      },
    });
  }
}
