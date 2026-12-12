import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import { ENV, type Env } from '../config/env.js';
import { Errors } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MockPaymentProvider, PAYMENT_PROVIDER, type PaymentProvider } from './payment.provider.js';
import { PaymentsService } from './payments.service.js';

type RawRequest = Request & { rawBody?: Buffer };

const simulateSchema = z.object({ result: z.enum(['SUCCEEDED', 'FAILED']) });

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** إشعارات البوابة: عامة لكن محمية بالتوقيع */
  @Public()
  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: RawRequest, @Headers('x-signature') signature?: string) {
    const raw = req.rawBody?.toString('utf8') ?? '';
    const result = await this.payments.handleWebhook(raw, signature);
    return { result };
  }

  @Roles('CUSTOMER')
  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payments.statusForCustomer(id, user.id);
  }

  /** محاكاة نتيجة الدفع — متاحة فقط مع البوابة الوهمية وخارج الإنتاج */
  @Roles('CUSTOMER')
  @Post(':id/mock-result')
  @HttpCode(200)
  async mockResult(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(simulateSchema)) body: z.infer<typeof simulateSchema>,
  ) {
    if (this.env.NODE_ENV === 'production' || !(this.provider instanceof MockPaymentProvider)) {
      throw Errors.notFound('المسار');
    }
    const current = await this.payments.statusForCustomer(id, user.id);
    const ref = await this.payments.providerRefOf(current.id);
    this.provider.simulate(ref, body.result);
    return this.payments.statusForCustomer(id, user.id);
  }
}
