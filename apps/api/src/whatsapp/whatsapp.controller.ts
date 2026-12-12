import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../auth/auth.decorators.js';
import { Errors } from '../common/errors.js';
import {
  decryptFlowRequest,
  type EncryptedFlowRequest,
  encryptFlowResponse,
  FlowDecryptError,
  loadFlowPrivateKey,
} from './flow-crypto.js';
import { WhatsAppInbound, type WebhookPayload } from './inbound.service.js';
import { verifyMetaSignature } from './meta-signature.js';
import { type FlowRequest, FlowTokenError, OfferFlowService } from './offer-flow.service.js';
import { WhatsAppConfig } from './whatsapp.config.js';

type RawRequest = Request & { rawBody?: Buffer };

/**
 * نقاط Meta العامة. كلها محمية بتوقيع X-Hub-Signature-256 (سر التطبيق)،
 * ونقطة النماذج مشفّرة أيضًا بمفتاحنا الخاص.
 */
@Public()
@Controller('whatsapp')
export class WhatsAppController {
  private readonly logger = new Logger('WhatsAppWebhook');

  constructor(
    private readonly config: WhatsAppConfig,
    private readonly inbound: WhatsAppInbound,
    private readonly flow: OfferFlowService,
  ) {}

  /** تحقق Meta عند تسجيل Webhook: نعيد hub.challenge إن طابق رمز التحقق */
  @Get('webhook')
  async verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    const cfg = await this.config.get();
    if (mode === 'subscribe' && cfg.verifyToken && token === cfg.verifyToken) {
      res
        .status(200)
        .type('text/plain')
        .send(String(challenge ?? ''));
      return;
    }
    res.sendStatus(403);
  }

  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: RawRequest,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: WebhookPayload,
  ) {
    const cfg = await this.config.get();
    if (!verifyMetaSignature(req.rawBody, signature, cfg.appSecret)) throw Errors.unauthorized();
    // نرد 200 دائمًا بعد التحقق حتى لا تعيد Meta الإرسال بسبب خطأ داخلي؛ الأخطاء تُسجل
    await this.inbound
      .handle(body)
      .catch((err: unknown) =>
        this.logger.error(`webhook handling failed: ${(err as Error).message}`),
      );
    return { ok: true };
  }

  /** WhatsApp Flows Data Endpoint لنموذج «قدّم عرضك» */
  @Post('flows/offer')
  async offerFlow(
    @Req() req: RawRequest,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: EncryptedFlowRequest,
    @Res() res: Response,
  ) {
    const cfg = await this.config.get();
    if (!verifyMetaSignature(req.rawBody, signature, cfg.appSecret)) {
      res.sendStatus(432);
      return;
    }
    if (!cfg.flowPrivateKey) {
      this.logger.error('WHATSAPP_FLOW_PRIVATE_KEY is not configured');
      res.sendStatus(500);
      return;
    }
    let decrypted;
    try {
      const key = loadFlowPrivateKey(cfg.flowPrivateKey, cfg.flowPrivateKeyPassphrase);
      decrypted = decryptFlowRequest<FlowRequest>(body, key);
    } catch (err) {
      // 421 يجعل واتساب يعيد جلب المفتاح العام ويحاول مرة أخرى
      if (err instanceof FlowDecryptError) {
        res.sendStatus(421);
        return;
      }
      throw err;
    }
    try {
      const response = await this.flow.handle(decrypted.body);
      res
        .status(200)
        .type('text/plain')
        .send(encryptFlowResponse(response, decrypted.aesKey, decrypted.iv));
    } catch (err) {
      if (err instanceof FlowTokenError) {
        res.sendStatus(427);
        return;
      }
      this.logger.error(`flow endpoint failed: ${(err as Error).message}`);
      res.sendStatus(500);
    }
  }
}
