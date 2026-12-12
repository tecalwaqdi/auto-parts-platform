import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { UserRole } from '@app/shared';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AuthedRequest, IS_PUBLIC, ROLES } from './auth.decorators.js';

interface JwtPayload {
  sub: string;
}

/**
 * حارس عام: كل المسارات تتطلب تسجيل دخول ما لم تُعلَّم بـ @Public().
 * نقرأ المستخدم من قاعدة البيانات في كل طلب حتى يسري إيقاف الحساب أو تغيير دوره فورًا.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw Errors.unauthorized();

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw Errors.unauthorized();
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        isActive: true,
        supplier: { select: { id: true, status: true } },
      },
    });
    if (!user || !user.isActive) throw Errors.unauthorized();

    req.user = {
      id: user.id,
      role: user.role,
      ...(user.supplier ? { supplierId: user.supplier.id } : {}),
    };

    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
    if (roles && !roles.includes(user.role)) throw Errors.forbidden();
    return true;
  }
}
