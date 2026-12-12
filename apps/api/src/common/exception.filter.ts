import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { InvalidTransitionError, PricingError } from '@app/shared';
import type { Response } from 'express';

/**
 * يحوّل كل الأخطاء إلى شكل JSON موحّد { code, message } ولا يسرّب تفاصيل داخلية
 * (مثل أخطاء قاعدة البيانات) للمستخدم.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null && 'code' in body) {
        res.status(status).json(body);
        return;
      }
      const message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ?? exception.message);
      res.status(status).json({
        code: HttpStatus[status] ?? 'ERROR',
        message: Array.isArray(message) ? message.join(', ') : message,
      });
      return;
    }

    if (exception instanceof InvalidTransitionError) {
      res.status(HttpStatus.CONFLICT).json({
        code: 'INVALID_STATE',
        message: 'لا يمكن تنفيذ هذا الإجراء في حالة الطلب الحالية',
      });
      return;
    }

    if (exception instanceof PricingError) {
      res
        .status(HttpStatus.BAD_REQUEST)
        .json({ code: 'PRICING_ERROR', message: exception.message });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ code: 'INTERNAL_ERROR', message: 'حدث خطأ غير متوقع، حاول مرة أخرى' });
  }
}
