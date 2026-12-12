import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { createRfqSchema, saleAnswerSchema, type CreateRfqInput } from '@app/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SalesService } from '../sales/sales.service.js';
import { RfqsService } from './rfqs.service.js';

const selectOfferSchema = z.object({ offerId: z.string().min(1).max(64) });

/** مسارات العميل (صاحب السيارة) */
@Roles('CUSTOMER')
@Controller('rfqs')
export class RfqsController {
  constructor(
    private readonly rfqs: RfqsService,
    private readonly payments: PaymentsService,
    private readonly sales: SalesService,
  ) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createRfqSchema)) body: CreateRfqInput) {
    return this.rfqs.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.rfqs.listMine(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rfqs.getForCustomer(id, user.id);
  }

  @Post(':id/select')
  @HttpCode(200)
  select(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(selectOfferSchema)) body: z.infer<typeof selectOfferSchema>,
  ) {
    return this.rfqs.selectOffer(id, user.id, body.offerId);
  }

  @Post(':id/checkout')
  @HttpCode(200)
  checkout(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payments.checkout(id, user.id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rfqs.cancel(id, user.id);
  }

  @Post(':id/sale-answer')
  @HttpCode(200)
  saleAnswer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(saleAnswerSchema)) body: z.infer<typeof saleAnswerSchema>,
  ) {
    return this.sales.answer(id, 'customer', { userId: user.id }, body.answer);
  }
}
