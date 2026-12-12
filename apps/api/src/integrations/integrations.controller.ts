import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { updateIntegrationSchema, type UpdateIntegrationInput } from '@app/shared';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { IntegrationsService } from './integrations.service.js';

/** ربط المزودين الخارجيين: مدير النظام فقط. الأسرار لا تُعاد للواجهة أبدًا. */
@Controller('admin/integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Roles('SYSTEM_ADMIN')
  @Get()
  list() {
    return this.integrations.list();
  }

  @Roles('SYSTEM_ADMIN')
  @Put(':provider')
  update(
    @CurrentUser() user: AuthUser,
    @Param('provider') provider: string,
    @Body(new ZodPipe(updateIntegrationSchema)) body: UpdateIntegrationInput,
  ) {
    return this.integrations.update(provider, body, user.id);
  }
}
