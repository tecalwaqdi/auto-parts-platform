import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@app/db';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type WhatsAppBody,
  WhatsAppSendError,
  WHATSAPP_TRANSPORT,
  type WhatsAppTransport,
} from './whatsapp.transport.js';

export interface OutboundMessage {
  /** مفتاح فريد يمنع التكرار، مثل new-rfq:{rfqId}:{supplierId} */
  dedupeKey: string;
  to: string;
  body: WhatsAppBody;
  rfqId?: string;
}

const MAX_ATTEMPTS = 5;
/** التأخير قبل المحاولة رقم n (بالدقائق) */
const BACKOFF_MINUTES = [1, 5, 15, 60];

/**
 * صندوق الصادر: الرسالة تُحفظ أولًا ثم تُرسل فورًا. إن فشل الإرسال تبقى في القاعدة
 * وتعيد المهمة الدورية المحاولة بتأخير متزايد. لا يفشل أي إجراء في المنصة بسبب واتساب.
 */
@Injectable()
export class WhatsAppOutbox {
  private readonly logger = new Logger('WhatsApp');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WHATSAPP_TRANSPORT) private readonly transport: WhatsAppTransport,
  ) {}

  /** يضيف رسالة ويحاول إرسالها. تكرار dedupeKey يُتجاهل بهدوء. */
  async enqueue(msg: OutboundMessage): Promise<void> {
    let id: string;
    try {
      const row = await this.prisma.client.whatsAppMessage.create({
        data: {
          dedupeKey: msg.dedupeKey,
          toPhone: msg.to,
          template: templateNameOf(msg.body),
          body: msg.body as Prisma.InputJsonValue,
          rfqId: msg.rfqId ?? null,
        },
        select: { id: true },
      });
      id = row.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
      throw err;
    }
    await this.deliver(id);
  }

  async enqueueMany(msgs: OutboundMessage[]): Promise<void> {
    for (const m of msgs) {
      try {
        await this.enqueue(m);
      } catch (err) {
        this.logger.error(`enqueue ${m.dedupeKey} failed: ${(err as Error).message}`);
      }
    }
  }

  /** يرسل رسالة واحدة إن كانت مستحقة. آمن مع عدة نسخ من الخادم (حجز مشروط). */
  async deliver(id: string, now = new Date()): Promise<boolean> {
    const db = this.prisma.client;
    const msg = await db.whatsAppMessage.findUnique({ where: { id } });
    if (!msg || msg.status !== 'QUEUED' || msg.attempts >= MAX_ATTEMPTS) return false;
    // حجز المحاولة: نؤجل الموعد التالي حتى لا تلتقطها نسخة أخرى في الوقت نفسه
    const claimed = await db.whatsAppMessage.updateMany({
      where: { id, status: 'QUEUED', attempts: msg.attempts },
      data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + 10 * 60_000) },
    });
    if (claimed.count !== 1) return false;

    try {
      const { wamid } = await this.transport.send(msg.toPhone, msg.body as WhatsAppBody);
      await db.whatsAppMessage.update({
        where: { id },
        data: { status: 'SENT', wamid, sentAt: new Date(), lastError: null },
      });
      return true;
    } catch (err) {
      const attempt = msg.attempts + 1;
      const retryable = !(err instanceof WhatsAppSendError) || err.retryable;
      const giveUp = !retryable || attempt >= MAX_ATTEMPTS;
      const delay = BACKOFF_MINUTES[Math.min(attempt - 1, BACKOFF_MINUTES.length - 1)]!;
      await db.whatsAppMessage.update({
        where: { id },
        data: {
          status: giveUp ? 'FAILED' : 'QUEUED',
          lastError: (err as Error).message.slice(0, 500),
          nextAttemptAt: new Date(now.getTime() + delay * 60_000),
        },
      });
      this.logger.warn(
        `send ${msg.template} to ${msg.toPhone} failed (attempt ${attempt}${giveUp ? ', giving up' : ''}): ${(err as Error).message}`,
      );
      return false;
    }
  }

  /** مهمة دورية: إعادة محاولة الرسائل المستحقة */
  async retryDue(now = new Date()): Promise<number> {
    const due = await this.prisma.client.whatsAppMessage.findMany({
      where: { status: 'QUEUED', nextAttemptAt: { lte: now }, attempts: { lt: MAX_ATTEMPTS } },
      orderBy: { nextAttemptAt: 'asc' },
      select: { id: true },
      take: 200,
    });
    let sent = 0;
    for (const { id } of due) if (await this.deliver(id, now)) sent++;
    return sent;
  }

  /** تحديث حالة التسليم من Webhook. الحالات لا ترجع للخلف (مقروءة لا تعود «مُسلّمة»). */
  async applyStatus(
    wamid: string,
    status: 'sent' | 'delivered' | 'read' | 'failed',
    at: Date,
    error?: string,
  ): Promise<void> {
    const db = this.prisma.client.whatsAppMessage;
    switch (status) {
      case 'sent':
        return void (await db.updateMany({
          where: { wamid, status: 'QUEUED' },
          data: { status: 'SENT' },
        }));
      case 'delivered':
        return void (await db.updateMany({
          where: { wamid, status: { in: ['QUEUED', 'SENT'] } },
          data: { status: 'DELIVERED', deliveredAt: at },
        }));
      case 'read':
        return void (await db.updateMany({
          where: { wamid, status: { in: ['QUEUED', 'SENT', 'DELIVERED'] } },
          data: { status: 'READ', readAt: at },
        }));
      case 'failed':
        return void (await db.updateMany({
          where: { wamid, status: { not: 'READ' } },
          data: { status: 'FAILED', lastError: error?.slice(0, 500) ?? 'failed' },
        }));
    }
  }
}

function templateNameOf(body: WhatsAppBody): string {
  if (body.type === 'template') return (body.template as { name: string }).name;
  return body.type;
}
