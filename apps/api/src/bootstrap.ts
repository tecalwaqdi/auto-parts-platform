import 'reflect-metadata';
import { type INestApplication, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';

/** إنشاء التطبيق بإعدادات موحّدة للتشغيل والاختبارات */
export async function createApp(env: Env): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    // الجسم الخام مطلوب للتحقق من توقيع إشعارات بوابة الدفع
    rawBody: true,
    logger: env.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  app.use(helmet());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: false });
  app.setGlobalPrefix('api/v1');
  app.useBodyParser('json', { limit: '256kb' });
  app.enableShutdownHooks();
  return app;
}

export const logger = new Logger('Bootstrap');
