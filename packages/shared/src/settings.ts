import { z } from 'zod';

/**
 * إعدادات المنصة المالية والتشغيلية. كلها قابلة للتعديل من لوحة الإدارة.
 *
 * نموذج الدخل المعتمد من المالك: العميل وحده يدفع رسوم فتح العرض (15% افتراضيًا، والإدارة
 * تغيّرها لنسبة أو مبلغ ثابت) ليرى بيانات المورد، ولا توجد عمولة على المورد ولا حد مديونية.
 */

const halalas = z.number().int().nonnegative();
const basisPoints = z.number().int().min(0).max(10_000);

/**
 * رسوم فتح العرض التي يدفعها العميل. تختارها الإدارة:
 * - FIXED: مبلغ ثابت بالهللات
 * - PERCENT: نسبة (نقاط أساس، 1500 = 15%) من سعر القطع فقط (ITEMS) أو من الإجمالي مع التوصيل (TOTAL)،
 *   مع حد أدنى وحد أعلى اختياريين
 */
export const openFeeConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('FIXED'), amount: halalas.min(1, 'الرسوم يجب أن تكون أكبر من صفر') }),
  z
    .object({
      type: z.literal('PERCENT'),
      basisPoints: basisPoints.min(1, 'النسبة يجب أن تكون أكبر من صفر'),
      base: z.enum(['ITEMS', 'TOTAL']).default('ITEMS'),
      min: halalas.default(0),
      max: halalas.nullable().default(null),
    })
    .refine((v) => v.max === null || v.min <= v.max, {
      message: 'الحد الأدنى يجب ألا يتجاوز الحد الأعلى',
      path: ['max'],
    }),
]);
export type OpenFeeConfig = z.output<typeof openFeeConfigSchema>;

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
  /** بعد كم ساعة من وصول الطلب نذكّر المورد الذي لم يرد عبر واتساب (مرة واحدة) */
  supplierReminderAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 7),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

/** القيم الافتراضية: رسوم فتح العرض 15% من سعر القطع (قرار المالك)، وكل شيء قابل للتعديل من الإدارة */
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  openFee: { type: 'PERCENT', basisPoints: 1_500, base: 'ITEMS', min: 0, max: null },
  saleConfirmation: { askAfterHours: 24, noReplyDays: 7, noReplyDefault: 'COMPLETED' },
  rfqOpenHours: 72,
  minOfferValidityToPayMinutes: 30,
  selectionHoldMinutes: 30,
  maxItemsPerRfq: 10,
  supplierReminderAfterHours: 6,
};
