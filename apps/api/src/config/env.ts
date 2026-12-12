import { z } from 'zod';

/**
 * التحقق من متغيرات البيئة عند الإقلاع: الخادم يرفض العمل بإعدادات ناقصة أو خاطئة
 * بدل أن يفشل لاحقًا أثناء طلب حقيقي.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().optional(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_EXPIRES_IN: z.string().default('7d'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    OTP_PROVIDER: z.enum(['console', 'whatsapp']).default('console'),
    PAYMENT_PROVIDER: z.enum(['mock']).default('mock'),
    /** سر توقيع إشعارات بوابة الدفع الوهمية (للتطوير) */
    PAYMENT_WEBHOOK_SECRET: z.string().min(16).default('dev-only-webhook-secret-change-me'),
    /**
     * مفتاح تشفير أسرار المزودين الخارجيين المحفوظة من لوحة الإدارة: 32 بايت بصيغة base64.
     * توليده: openssl rand -base64 32. تغييره يُبطل الأسرار المحفوظة (يلزم إدخالها من جديد).
     */
    INTEGRATIONS_MASTER_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes encoded as base64')
      .optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.OTP_PROVIDER === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_PROVIDER'],
        message: 'console OTP provider is not allowed in production',
      });
    }
    if (!env.INTEGRATIONS_MASTER_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['INTEGRATIONS_MASTER_KEY'],
        message: 'INTEGRATIONS_MASTER_KEY is required in production',
      });
    }
    if (env.PAYMENT_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'mock payment provider is not allowed in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${details.join('\n')}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
