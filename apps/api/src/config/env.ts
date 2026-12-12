import { z } from 'zod';

/**
 * التحقق من متغيرات البيئة عند الإقلاع: الخادم يرفض العمل بإعدادات ناقصة أو خاطئة
 * بدل أن يفشل لاحقًا أثناء طلب حقيقي.
 */
export const DEV_APP_SECRET = 'dev-only-whatsapp-app-secret';
export const DEV_VERIFY_TOKEN = 'dev-only-whatsapp-verify-token';
const DEV_LINK_SECRET = 'dev-only-supplier-link-secret-change-me-please';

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

    // ===== واتساب (WhatsApp Cloud API) =====
    /** mock: يسجل الرسائل في قاعدة البيانات والسجل دون إرسال (للتطوير والاختبار) */
    WHATSAPP_PROVIDER: z.enum(['mock', 'cloud']).default('mock'),
    WHATSAPP_GRAPH_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default('v25.0'),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().optional(),
    /** سر التطبيق في Meta: للتحقق من توقيع X-Hub-Signature-256 */
    WHATSAPP_APP_SECRET: z.string().min(16).default(DEV_APP_SECRET),
    /** رمز التحقق الذي نكتبه في إعدادات Webhook عند Meta */
    WHATSAPP_VERIFY_TOKEN: z.string().min(16).default(DEV_VERIFY_TOKEN),
    /** معرف نموذج «قدّم عرضك» (WhatsApp Flow) بعد نشره */
    WHATSAPP_OFFER_FLOW_ID: z.string().optional(),
    /** المفتاح الخاص (PEM) لفك تشفير طلبات WhatsApp Flows؛ يُقبل \n مكان الأسطر */
    WHATSAPP_FLOW_PRIVATE_KEY: z
      .string()
      .optional()
      .transform((v) => v?.replace(/\\n/g, '\n')),
    WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE: z.string().optional(),
    WHATSAPP_TEMPLATE_LANG: z.string().default('ar'),
    /** رقم فريق العمليات لتنبيهات مثل «لا يوجد مورد مطابق» (اختياري) */
    OPS_ALERT_WHATSAPP: z.string().optional(),
    /** مفتاح توقيع روابط المورد ورموز النماذج والأزرار */
    SUPPLIER_LINK_SECRET: z.string().min(32).default(DEV_LINK_SECRET),
    /** عنوان الواجهة العامة: تُبنى منه الروابط داخل رسائل واتساب */
    PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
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
    // إعدادات واتساب يمكن أن تأتي من لوحة التحكم، فلا تُفرض هنا؛ وفي الإنتاج يرفض
    // WhatsAppConfig وضع المحاكاة وأسرار التطوير وقت التشغيل.
    if (env.SUPPLIER_LINK_SECRET === DEV_LINK_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['SUPPLIER_LINK_SECRET'],
        message: 'SUPPLIER_LINK_SECRET must be set in production',
      });
    }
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
  // المتغير الفارغ (KEY= في ملف .env) يعامل كغير موجود فيأخذ قيمته الافتراضية
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${details.join('\n')}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
