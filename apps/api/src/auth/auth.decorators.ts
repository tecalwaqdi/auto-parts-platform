import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@app/shared';
import type { Request } from 'express';

export interface AuthUser {
  id: string;
  role: UserRole;
  /** معرف المورد إن كان المستخدم موردًا */
  supplierId?: string;
}

export type AuthedRequest = Request & { user?: AuthUser };

export const IS_PUBLIC = 'isPublic';
/** مسار متاح بدون تسجيل دخول */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
/** يقصر المسار على أدوار محددة */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new Error('CurrentUser used on a public route');
  return req.user;
});
