import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { submitOfferSchema, type SubmitOfferInput } from '@app/shared';
import { z } from 'zod';
import { Public } from '../auth/auth.decorators.js';
import { Errors } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { OffersService } from '../rfqs/offers.service.js';
import { SignedTokens } from './signed-token.js';

const declineSchema = z.object({ reason: z.string().trim().max(200).optional() });

/**
 * الرابط الآمن البديل لنموذج واتساب (لمن يستخدم واتساب على الحاسب):
 * صفحة بنفس الحقول، صالحة لهذا الطلب ولهذا المورد فقط وحتى انتهاء مدة الطلب.
 * الرمز موقّع؛ لا يمكن تعديله للوصول لطلب أو مورد آخر.
 */
@Public()
@Controller('supplier-link')
export class SupplierLinkController {
  constructor(
    private readonly tokens: SignedTokens,
    private readonly offers: OffersService,
  ) {}

  private claims(token: string) {
    const claims = this.tokens.verifyOffer(token);
    if (!claims) {
      throw Errors.badRequest('LINK_EXPIRED', 'انتهت صلاحية هذا الرابط أو أنه غير صحيح');
    }
    return claims;
  }

  @Get(':token')
  async show(@Param('token') token: string) {
    const { supplierId, rfqId } = this.claims(token);
    const rfq = await this.offers.openRequest(supplierId, rfqId);
    if (!rfq) {
      throw Errors.conflict(
        'RFQ_UNAVAILABLE',
        'هذا الطلب لم يعد متاحًا: ربما انتهت مدته، أو سبق أن قدّمت عرضك أو اعتذرت عنه',
      );
    }
    return rfq;
  }

  @Post(':token/offer')
  submit(
    @Param('token') token: string,
    @Body(new ZodPipe(submitOfferSchema)) body: SubmitOfferInput,
  ) {
    const { supplierId, rfqId } = this.claims(token);
    return this.offers.submit(supplierId, rfqId, body);
  }

  @Post(':token/decline')
  @HttpCode(200)
  decline(
    @Param('token') token: string,
    @Body(new ZodPipe(declineSchema)) body: z.infer<typeof declineSchema>,
  ) {
    const { supplierId, rfqId } = this.claims(token);
    return this.offers.decline(supplierId, rfqId, body.reason);
  }
}
