import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * أخطاء موحّدة برسائل عربية للمستخدم ورمز ثابت للواجهة.
 * الواجهة تعتمد على `code` وليس على نص الرسالة.
 */
export class AppError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, details?: unknown) {
    super({ code, message, ...(details === undefined ? {} : { details }) }, status);
  }
}

export const Errors = {
  validation: (details: unknown) =>
    new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'البيانات المدخلة غير صحيحة', details),
  unauthorized: () => new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'يلزم تسجيل الدخول'),
  forbidden: () => new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'ليست لديك صلاحية لهذا الإجراء'),
  notFound: (what = 'العنصر') =>
    new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} غير موجود`),
  conflict: (code: string, message: string) => new AppError(HttpStatus.CONFLICT, code, message),
  badRequest: (code: string, message: string) =>
    new AppError(HttpStatus.BAD_REQUEST, code, message),
  tooMany: (message: string) =>
    new AppError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS', message),
};
