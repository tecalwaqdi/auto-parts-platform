import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { saleAnswerSchema, submitOfferSchema, type SubmitOfferInput } from '@app/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Errors } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SalesService } from '../sales/sales.service.js';
import { OffersService } from './offers.service.js';

const declineSchema = z.object({ reason: z.string().trim().max(200).optional() });

function supplierIdOf(user: AuthUser): string {
  if (!user.supplierId) throw Errors.forbidden();
  return user.supplierId;
}

/**
 * بوابة المورد المبسطة. نفس المنطق سيخدم WhatsApp Flows Endpoint في المرحلة 5،
 * لذلك لا يوجد منطق أعمال في هذا الملف.
 */
@Roles('SUPPLIER')
@Controller('supplier')
export class SupplierController {
  constructor(
    private readonly offers: OffersService,
    private readonly sales: SalesService,
  ) {}

  @Get('rfqs')
  inbox(@CurrentUser() user: AuthUser) {
    return this.offers.inbox(supplierIdOf(user));
  }

  @Post('rfqs/:id/offers')
  submit(
    @CurrentUser() user: AuthUser,
    @Param('id') rfqId: string,
    @Body(new ZodPipe(submitOfferSchema)) body: SubmitOfferInput,
  ) {
    return this.offers.submit(supplierIdOf(user), rfqId, body);
  }

  @Post('rfqs/:id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id') rfqId: string,
    @Body(new ZodPipe(declineSchema)) body: z.infer<typeof declineSchema>,
  ) {
    return this.offers.decline(supplierIdOf(user), rfqId, body.reason);
  }

  @Post('rfqs/:id/sale-answer')
  @HttpCode(200)
  saleAnswer(
    @CurrentUser() user: AuthUser,
    @Param('id') rfqId: string,
    @Body(new ZodPipe(saleAnswerSchema)) body: z.infer<typeof saleAnswerSchema>,
  ) {
    return this.sales.answer(
      rfqId,
      'supplier',
      { userId: user.id, supplierId: supplierIdOf(user) },
      body.answer,
    );
  }
}
