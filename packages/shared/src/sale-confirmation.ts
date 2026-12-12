import type { SaleAnswer } from './enums.js';

export type SaleOutcome =
  | { outcome: 'COMPLETED'; reason: 'BOTH_YES' | 'NO_REPLY_DEFAULT' | 'ONE_YES_OTHER_SILENT' }
  | { outcome: 'NOT_SOLD'; reason: 'BOTH_NO' | 'NO_REPLY_DEFAULT' | 'ONE_NO_OTHER_SILENT' }
  | { outcome: 'DISPUTE'; reason: 'CONFLICT' }
  | { outcome: 'PENDING' };

export interface SaleConfirmationInput {
  customer: SaleAnswer | null;
  supplier: SaleAnswer | null;
  /** هل انتهت مهلة عدم الرد؟ */
  deadlinePassed: boolean;
  noReplyDefault: 'COMPLETED' | 'NOT_SOLD';
}

/**
 * مطابقة إجابتي العميل والمورد (الشكل 7 في ملف المواصفات):
 * - الطرفان نعم ← مكتمل (يُفتح التقييم)
 * - الطرفان لا ← لم يتم البيع (يُقيَّم أهلية العميل للاسترداد)
 * - تعارض ← نزاع تلقائي وقرار من الإدارة
 * - لا رد بعد المهلة ← القاعدة الافتراضية التي تحددها الإدارة
 */
export function resolveSaleConfirmation(input: SaleConfirmationInput): SaleOutcome {
  const { customer, supplier, deadlinePassed, noReplyDefault } = input;
  if (customer && supplier) {
    if (customer === supplier) {
      return customer === 'YES'
        ? { outcome: 'COMPLETED', reason: 'BOTH_YES' }
        : { outcome: 'NOT_SOLD', reason: 'BOTH_NO' };
    }
    return { outcome: 'DISPUTE', reason: 'CONFLICT' };
  }
  if (!deadlinePassed) return { outcome: 'PENDING' };
  const single = customer ?? supplier;
  if (single === 'YES') return { outcome: 'COMPLETED', reason: 'ONE_YES_OTHER_SILENT' };
  if (single === 'NO') return { outcome: 'NOT_SOLD', reason: 'ONE_NO_OTHER_SILENT' };
  return noReplyDefault === 'COMPLETED'
    ? { outcome: 'COMPLETED', reason: 'NO_REPLY_DEFAULT' }
    : { outcome: 'NOT_SOLD', reason: 'NO_REPLY_DEFAULT' };
}
