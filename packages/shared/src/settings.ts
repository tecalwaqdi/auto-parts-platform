import { z } from 'zod';

/**
 * إعدادات المنصة المالية والتشغيلية. كلها قابلة للتعديل من لوحة الإدارة.
 *
 * نموذج الدخل المعتمد من المالك: العميل وحده يدفع رسوم فتح العرض (15 ر.س ثابتة)
 * ليرى بيانات المورد، ولا توجد عمولة على المورد ولا حد مديونية.
 */

const halalas = z.number().int().nonnegative();
const basisPoints = z.number().int().min(0).max(10_000);

export const openFeeConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('FIXED'), amount: halalas }),
  z
    .object({ type: z.literal('PERCENT'), basisPoints, min: halalas, max: halalas })
    .refine((v) => v.min <= v.max, { message: 'min must be <= max' }),
]);
export type OpenFeeConfig = z.infer<typeof openFeeConfigSchema>;

export const saleConfirmationSchema = z.object({
  /** بعد كم ساعة من كشف العرض نسأل الطرفين: هل تم البيع؟ */
  askAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** المهلة التي بعدها تُطبق القاعدة الافتراضية إن لم يرد الطرفان */
  noReplyDays: z.number().int().min(1).max(60),
  noReplyDefault: z.enum(['COMPLETED', 'NOT_SOLD']),
});

export const platformSettingsSchema = z.object({
  openFee: openFeeConfigSchema,
  saleConfirmation: saleConfirmationSchema,
  /** مدة بقاء الطلب مفتوحًا لاستقبال العروض */
  rfqOpenHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** لا يُسمح بالدفع لعرض باقي على انتهاء صلاحيته أقل من هذا */
  minOfferValidityToPayMinutes: z
    .number()
    .int()
    .min(0)
    .max(24 * 60),
  /** مدة حجز العرض المختار حتى يكتمل الدفع */
  selectionHoldMinutes: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  /** أقصى عدد قطع في الطلب الواحد */
  maxItemsPerRfq: z.number().int().min(1).max(50),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

/** القيم الافتراضية: رسوم فتح العرض 15 ر.س معتمدة من المالك، والمدد قابلة للضبط */
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  openFee: { type: 'FIXED', amount: 1_500 },
  saleConfirmation: { askAfterHours: 24, noReplyDays: 7, noReplyDefault: 'COMPLETED' },
  rfqOpenHours: 72,
  minOfferValidityToPayMinutes: 30,
  selectionHoldMinutes: 30,
  maxItemsPerRfq: 10,
};
