import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import {
  type CreateSupplierInput,
  createSupplierSchema,
  setSupplierStatusSchema,
} from './suppliers.schemas.js';
import { SuppliersService } from './suppliers.service.js';

/** إدارة الموردين: الإدارة وحدها تضيف الموردين (لا يوجد تسجيل ذاتي) */
@Controller('admin/suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Roles('SYSTEM_ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER_SERVICE')
  @Get()
  list() {
    return this.suppliers.list();
  }

  @Roles('SYSTEM_ADMIN', 'OPERATIONS')
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createSupplierSchema)) body: CreateSupplierInput,
  ) {
    return this.suppliers.create(body, user.id);
  }

  @Roles('SYSTEM_ADMIN', 'OPERATIONS')
  @Patch(':id/status')
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(setSupplierStatusSchema)) body: z.infer<typeof setSupplierStatusSchema>,
  ) {
    return this.suppliers.setStatus(id, body.status, user.id, body.reason);
  }
}
