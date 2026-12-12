import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OTP_SENDER, type OtpSender } from './otp.provider.js';

const CODE_TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_REQUESTS_PER_WINDOW = 3;
const REQUEST_WINDOW_MS = 10 * 60_000;

/**
 * رموز التحقق: 6 أرقام، صالحة 5 دقائق، 5 محاولات كحد أقصى،
 * و3 طلبات كل 10 دقائق لكل رقم. الرمز لا يُخزن نصًا بل بصمة HMAC.
 */
@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.env.JWT_SECRET).update(`${phone}:${code}`).digest('hex');
  }

  async request(phone: string, now = new Date()): Promise<{ expiresAt: Date }> {
    const recent = await this.prisma.client.otpChallenge.count({
      where: { phone, createdAt: { gte: new Date(now.getTime() - REQUEST_WINDOW_MS) } },
    });
    if (recent >= MAX_REQUESTS_PER_WINDOW) {
      throw Errors.tooMany('طلبت رموزًا كثيرة، حاول بعد عدة دقائق');
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
    await this.prisma.client.otpChallenge.create({
      data: { phone, codeHash: this.hash(phone, code), expiresAt },
    });
    await this.sender.send(phone, code);
    return { expiresAt };
  }

  /** يتحقق من آخر رمز صالح ويستهلكه. يرمي خطأ إن كان خاطئًا أو منتهيًا. */
  async verify(phone: string, code: string, now = new Date()): Promise<void> {
    const challenge = await this.prisma.client.otpChallenge.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.attempts >= MAX_ATTEMPTS) {
      throw Errors.badRequest('OTP_INVALID', 'رمز التحقق غير صحيح أو منتهي، اطلب رمزًا جديدًا');
    }

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    const ok = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!ok) {
      await this.prisma.client.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw Errors.badRequest('OTP_INVALID', 'رمز التحقق غير صحيح');
    }

    // الاستهلاك الذري: إن سبقنا طلب متزامن بنفس الرمز يفشل هذا
    const consumed = await this.prisma.client.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw Errors.badRequest('OTP_INVALID', 'رمز التحقق مستخدم مسبقًا');
    }
  }
}
