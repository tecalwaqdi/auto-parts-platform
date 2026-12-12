import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { verifyPassword } from '@app/db';
import {
  ADMIN_ROLES,
  adminLoginSchema,
  requestOtpSchema,
  verifyOtpSchema,
  type AdminLoginInput,
  type RequestOtpInput,
  type VerifyOtpInput,
} from '@app/shared';
import { Errors } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AuthUser, CurrentUser, Public } from './auth.decorators.js';
import { OtpService } from './otp.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('otp/request')
  @HttpCode(200)
  async requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput) {
    const { expiresAt } = await this.otp.request(body.phone);
    return { sent: true, expiresAt };
  }

  /**
   * التحقق من الرمز. إن كان الرقم لمورد مسجل يدخل كمورد، وإلا يُنشأ له حساب عميل.
   * الموردون لا يسجلون أنفسهم — الإدارة وحدها تضيفهم.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput) {
    await this.otp.verify(body.phone, body.code);
    const db = this.prisma.client;

    const supplier = await db.supplier.findUnique({ where: { phone: body.phone } });
    let user = await db.user.findUnique({ where: { phone: body.phone } });

    if (supplier) {
      if (supplier.status !== 'ACTIVE') {
        throw Errors.forbidden();
      }
      if (!user) {
        user = await db.user.create({ data: { phone: body.phone, role: 'SUPPLIER' } });
      }
      if (!supplier.userId) {
        await db.supplier.update({ where: { id: supplier.id }, data: { userId: user.id } });
      }
    } else if (!user) {
      user = await db.user.create({ data: { phone: body.phone, role: 'CUSTOMER' } });
    }

    if (!user.isActive) throw Errors.forbidden();
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const token = await this.jwt.signAsync({ sub: user.id });
    return { token, user: { id: user.id, role: user.role, phone: user.phone } };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('admin/login')
  @HttpCode(200)
  async adminLogin(@Body(new ZodPipe(adminLoginSchema)) body: AdminLoginInput) {
    const user = await this.prisma.client.user.findUnique({ where: { email: body.email } });
    const valid =
      !!user?.passwordHash &&
      user.isActive &&
      ADMIN_ROLES.includes(user.role) &&
      (await verifyPassword(body.password, user.passwordHash));
    // رسالة واحدة لكل حالات الفشل حتى لا نكشف وجود الحساب
    if (!valid || !user) {
      throw Errors.badRequest('INVALID_CREDENTIALS', 'البريد أو كلمة المرور غير صحيحة');
    }
    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    const token = await this.jwt.signAsync({ sub: user.id });
    return { token, user: { id: user.id, role: user.role, email: user.email, name: user.name } };
  }

  @Get('me')
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: auth.id },
      select: { id: true, role: true, phone: true, email: true, name: true },
    });
    return { ...user, supplierId: auth.supplierId ?? null };
  }
}
