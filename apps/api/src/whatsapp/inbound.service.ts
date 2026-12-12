import { HttpException, Injectable, Logger } from '@nestjs/common';
import { normalizeSaudiMobile } from '@app/shared';
import { Prisma } from '@app/db';
import { PrismaService } from '../prisma/prisma.service.js';
import { SalesService } from '../sales/sales.service.js';
import { WhatsAppOutbox } from './outbox.service.js';
import { SignedTokens } from './signed-token.js';
import { SALE_ANSWER_SEPARATOR, textMessage } from './templates.js';

interface WebhookStatus {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string }[];
}

interface WebhookMessage {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  button?: { payload?: string; text?: string };
  interactive?: { type?: string; nfm_reply?: { response_json?: string } };
}

export interface WebhookPayload {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: { statuses?: WebhookStatus[]; messages?: WebhookMessage[] };
    }[];
  }[];
}

/**
 * معالجة إشعارات Webhook من Meta:
 * - حالات التسليم (مرسلة، مُسلّمة، مقروءة، فاشلة) لرسائلنا.
 * - ضغط زري «نعم / لا» في سؤال إتمام البيع.
 * - إكمال نموذج «قدّم عرضك» (nfm_reply) — للتسجيل فقط، فالعرض حُفظ مسبقًا عبر نقطة النموذج.
 * كل رسالة واردة تُعالج مرة واحدة حتى لو أعادت Meta إرسالها.
 */
@Injectable()
export class WhatsAppInbound {
  private readonly logger = new Logger('WhatsAppInbound');

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: WhatsAppOutbox,
    private readonly tokens: SignedTokens,
    private readonly sales: SalesService,
  ) {}

  async handle(payload: WebhookPayload, now = new Date()): Promise<void> {
    if (payload.object !== 'whatsapp_business_account') return;
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;
        for (const st of value.statuses ?? []) {
          const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : now;
          const error = st.errors
            ?.map((e) => `${e.code ?? ''} ${e.title ?? e.message ?? ''}`.trim())
            .join('; ');
          await this.outbox.applyStatus(st.id, st.status, at, error);
        }
        for (const msg of value.messages ?? []) {
          await this.onMessage(msg, now).catch((err: unknown) =>
            this.logger.error(`message ${msg.id} failed: ${(err as Error).message}`),
          );
        }
      }
    }
  }

  private async onMessage(msg: WebhookMessage, now: Date): Promise<void> {
    if (!msg?.id || !msg.from) return;
    const kind =
      msg.type === 'interactive' ? `interactive:${msg.interactive?.type ?? '?'}` : msg.type;
    try {
      await this.prisma.client.whatsAppInboundEvent.create({
        data: {
          eventKey: `msg:${msg.id}`,
          kind,
          fromPhone: msg.from,
          payload: msg as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
      throw err;
    }
    const from = normalizeSaudiMobile(`+${msg.from}`) ?? `+${msg.from}`;

    if (msg.type === 'button' && msg.button?.payload) {
      await this.onSaleAnswer(msg.id, from, msg.button.payload, now);
    } else if (kind === 'interactive:nfm_reply') {
      this.logger.log(`flow completed by ${from}`);
    }
  }

  private async onSaleAnswer(messageId: string, from: string, payload: string, now: Date) {
    const cut = payload.lastIndexOf(SALE_ANSWER_SEPARATOR);
    const answer = payload.slice(cut + 1);
    const claims = cut > 0 ? this.tokens.verifySale(payload.slice(0, cut), now) : null;
    if (!claims || (answer !== 'YES' && answer !== 'NO')) {
      this.logger.warn(`ignored invalid sale-answer payload from ${from}`);
      return;
    }
    const rfq = await this.prisma.client.rfq.findUnique({
      where: { id: claims.rfqId },
      select: {
        customerId: true,
        customer: { select: { phone: true } },
        selectedOffer: {
          select: { supplierId: true, supplier: { select: { phone: true, whatsappPhone: true } } },
        },
      },
    });
    if (!rfq) return;
    // الزر يُقبل فقط من رقم الطرف نفسه
    const allowed =
      claims.party === 'customer'
        ? [rfq.customer.phone]
        : [rfq.selectedOffer?.supplier.whatsappPhone, rfq.selectedOffer?.supplier.phone];
    if (!allowed.includes(from)) {
      this.logger.warn(`sale answer for ${claims.rfqId} from unexpected number ${from}`);
      return;
    }

    let reply: string;
    try {
      await this.sales.answer(
        claims.rfqId,
        claims.party,
        { userId: rfq.customerId, supplierId: rfq.selectedOffer?.supplierId },
        answer,
        now,
      );
      reply = 'شكرًا لك، تم تسجيل إجابتك.';
    } catch (err) {
      if (!(err instanceof HttpException)) throw err;
      const body = err.getResponse() as { message?: string };
      reply = typeof body.message === 'string' ? body.message : 'تعذر تسجيل إجابتك';
    }
    // رد نصي حر: مسموح لأن المستخدم راسلنا للتو (نافذة 24 ساعة)
    await this.outbox.enqueue({
      dedupeKey: `sale-ack:${messageId}`,
      to: from,
      rfqId: claims.rfqId,
      body: textMessage(reply),
    });
  }
}
