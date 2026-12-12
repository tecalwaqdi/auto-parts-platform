import { z } from 'zod';
import { PartCondition, SaleAnswer } from './enums.js';
import { normalizeSaudiMobile } from './phone.js';

/** رقم جوال سعودي يُحوّل تلقائيًا إلى ‎+9665XXXXXXXX */
export const saudiMobileSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const phone = normalizeSaudiMobile(v);
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'رقم الجوال غير صحيح، مثال: 05xxxxxxxx' });
      return z.NEVER;
    }
    return phone;
  });

export const requestOtpSchema = z.object({ phone: saudiMobileSchema });
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: saudiMobileSchema,
  code: z.string().regex(/^\d{6}$/, 'رمز التحقق 6 أرقام'),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const adminLoginSchema = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(8).max(200),
});
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

const id = z.string().min(1).max(64);
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;

export const rfqItemInputSchema = z.object({
  categoryId: id,
  partNameId: id.optional(),
  /** وصف حر إن لم يجد العميل القطعة في القائمة */
  description: z.string().trim().min(2).max(300),
  quantity: z.number().int().min(1).max(100),
  partNumber: z.string().trim().max(60).optional(),
  imageKeys: z.array(z.string().max(200)).max(5).default([]),
});

export const createRfqSchema = z.object({
  cityId: id,
  makeId: id,
  modelId: id,
  year: z
    .number()
    .int()
    .min(1970)
    .max(new Date().getFullYear() + 1),
  trimId: id.optional(),
  vin: z.string().trim().toUpperCase().regex(VIN, 'رقم الهيكل (VIN) يتكون من 17 خانة').optional(),
  notes: z.string().trim().max(500).optional(),
  items: z.array(rfqItemInputSchema).min(1).max(50),
  acceptTerms: z.literal(true, { error: 'يجب الموافقة على الشروط' }),
});
export type CreateRfqInput = z.infer<typeof createRfqSchema>;

export const offerLineInputSchema = z.object({
  rfqItemId: id,
  condition: z.enum([PartCondition.ORIGINAL, PartCondition.AFTERMARKET, PartCondition.USED]),
  quantityAvailable: z.number().int().min(1).max(100),
  /** سعر الوحدة شامل الضريبة بالهللات */
  unitPrice: z.number().int().min(1).max(100_000_000),
  note: z.string().trim().max(200).optional(),
});

export const submitOfferSchema = z.object({
  lines: z.array(offerLineInputSchema).min(1).max(50),
  deliveryAvailable: z.boolean(),
  deliveryFee: z.number().int().min(0).max(10_000_000).default(0),
  deliveryDays: z.number().int().min(0).max(60).optional(),
  warrantyMonths: z.number().int().min(0).max(60).default(0),
  vatRegistered: z.boolean(),
  /** صلاحية العرض بالساعات */
  validityHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  note: z.string().trim().max(500).optional(),
});
export type SubmitOfferInput = z.infer<typeof submitOfferSchema>;

export const saleAnswerSchema = z.object({
  answer: z.enum([SaleAnswer.YES, SaleAnswer.NO]),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
