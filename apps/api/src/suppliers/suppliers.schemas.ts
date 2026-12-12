import { saudiMobileSchema } from '@app/shared';
import { z } from 'zod';

const id = z.string().min(1).max(64);

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().max(120).optional(),
  phone: saudiMobileSchema,
  whatsappPhone: saudiMobileSchema.optional(),
  baseCityId: id,
  /** مدن إضافية يغطيها المورد (المدينة الأساسية تُضاف تلقائيًا) */
  cityIds: z.array(id).max(50).default([]),
  /** فارغة = كل الماركات */
  makeIds: z.array(id).max(200).default([]),
  /** فارغة = كل التصنيفات */
  categoryIds: z.array(id).max(50).default([]),
  address: z.string().trim().max(300).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  vatNumber: z
    .string()
    .regex(/^3\d{13}3$/, 'الرقم الضريبي 15 رقمًا يبدأ وينتهي بـ 3')
    .optional(),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const setSupplierStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE']),
  reason: z.string().trim().min(3).max(500),
});
