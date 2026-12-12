import { Body, Controller, Get, Put } from '@nestjs/common';
import { platformSettingsSchema } from '@app/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SettingsService } from './settings.service.js';

const updateSettingsSchema = z.object({
  settings: platformSettingsSchema.partial(),
  reason: z.string().trim().min(5, 'اذكر سبب التعديل').max(500),
});

@Controller('admin/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Roles('SYSTEM_ADMIN', 'FINANCE', 'OPERATIONS')
  @Get()
  get() {
    return this.settings.get();
  }

  /** رسوم فتح العرض وكل إعدادات المنصة: مدير النظام فقط (القسم 3) */
  @Roles('SYSTEM_ADMIN')
  @Put()
  update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(updateSettingsSchema)) body: z.infer<typeof updateSettingsSchema>,
  ) {
    return this.settings.update(body.settings, user.id, body.reason);
  }
}
