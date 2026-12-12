import { z } from 'zod';

/**
 * إعدادات المنصة المالية والتشغيلية. كلها قابلة للتعديل من لوحة الإدارة.
 * القيم الافتراضية هنا مؤقتة للتطوير فقط، لأن المالك لم يعتمد المبالغ والنسب بعد
 * (القسم 15 من ملف المواصفات).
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

export const commissionTierSchema = z.object({
  /** الحد الأعلى لقيمة البيع في هذه الشريحة بالهللات؛ null = بلا حد */
  upTo: halalas.nullable(),
  basisPoints,
});

export const commissionConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('FIXED'), amount: halalas }),
  z.object({ type: z.literal('PERCENT'), basisPoints }),
  z.object({
    type: z.literal('TIERED'),
    tiers: z
      .array(commissionTierSchema)
      .min(1)
      .refine((tiers) => tiers[tiers.length - 1]?.upTo === null, {
        message: 'last tier must be open-ended (upTo = null)',
      })
      .refine(
        (tiers) =>
          tiers.every((t, i) => {
            if (i === 0) return true;
            const prev = tiers[i - 1]!.upTo;
            return prev !== null && (t.upTo === null || t.upTo > prev);
          }),
        { message: 'tiers must be sorted ascending by upTo' },
      ),
  }),
]);
export type CommissionConfig = z.infer<typeof commissionConfigSchema>;

export const creditLimitSchema = z
  .object({
    /** أقصى مبلغ عمولات غير مسددة بالهللات؛ null = لا يطبق */
    maxAmount: halalas.nullable(),
    /** أقصى عدد عمليات غير مسددة؛ null = لا يطبق */
    maxUnpaidCount: z.number().int().positive().nullable(),
    /** نسبة الاقتراب من الحد التي يُرسل عندها تنبيه (8000 = 80%) */
    warnAtBasisPoints: basisPoints,
  })
  .refine((v) => v.maxAmount !== null || v.maxUnpaidCount !== null, {
    message: 'at least one limit must be set',
  });
export type CreditLimit = z.infer<typeof creditLimitSchema>;

export const saleConfirmationSchema = z.object({
  /** بعد كم ساعة من كشف العرض نسأل الطرفين: هل تم البيع؟ */
  askAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** المهلة التي إن لم يعترض فيها المورد يُعتبر البيع مكتملًا */
  noReplyDays: z.number().int().min(1).max(60),
  noReplyDefault: z.enum(['COMPLETED', 'NOT_SOLD']),
});

export const platformSettingsSchema = z.object({
  openFee: openFeeConfigSchema,
  commission: commissionConfigSchema,
  creditLimit: creditLimitSchema,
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
  /** بعد كم ساعة من وصول الطلب نذكّر المورد الذي لم يرد عبر واتساب (مرة واحدة) */
  supplierReminderAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 7),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

/** قيم مؤقتة للتطوير — غير معتمدة من المالك */
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  openFee: { type: 'FIXED', amount: 2_500 },
  commission: { type: 'PERCENT', basisPoints: 500 },
  creditLimit: { maxAmount: 50_000, maxUnpaidCount: 10, warnAtBasisPoints: 8_000 },
  saleConfirmation: { askAfterHours: 24, noReplyDays: 7, noReplyDefault: 'COMPLETED' },
  rfqOpenHours: 72,
  minOfferValidityToPayMinutes: 30,
  selectionHoldMinutes: 30,
  maxItemsPerRfq: 10,
  supplierReminderAfterHours: 6,
};
