import { normalizeDigits } from './redaction.js';

/**
 * كل المبالغ في المنصة تُخزّن بالهللات (عدد صحيح) لتجنّب أخطاء الكسور العشرية.
 * 1 ريال = 100 هللة.
 */
export type Halalas = number;

export function assertHalalas(value: number, label = 'amount'): asserts value is Halalas {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of halalas`);
  }
}

/** يحوّل الريال (قد يكون بكسور) إلى هللات مع التقريب لأقرب هللة */
export function sarToHalalas(sar: number): Halalas {
  if (!Number.isFinite(sar) || sar < 0) throw new RangeError('SAR amount must be >= 0');
  return Math.round(sar * 100);
}

/**
 * يحوّل مبلغًا يكتبه المستخدم نصًا (مثل "285" أو "285.5" أو "٢٨٥٫٥٠") إلى هللات.
 * يعيد null لأي إدخال غير صالح أو بأكثر من خانتين عشريتين.
 */
export function parseSarInput(input: string): Halalas | null {
  const text = normalizeDigits(input)
    .replace(/[\u066B,،]/g, '.')
    .replace(/[\s\u066C]/g, '')
    .replace(/(ر\.?س|ريال|SAR)$/i, '');
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export function halalasToSar(halalas: Halalas): number {
  return halalas / 100;
}

/** يضرب مبلغًا في نسبة مئوية بنقاط الأساس (100 = 1%) ويقرّب لأقرب هللة */
export function applyBasisPoints(amount: Halalas, basisPoints: number): Halalas {
  assertHalalas(amount);
  if (!Number.isInteger(basisPoints) || basisPoints < 0) {
    throw new RangeError('basisPoints must be a non-negative integer');
  }
  return Math.round((amount * basisPoints) / 10_000);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const sarFormatter = new Intl.NumberFormat('ar-SA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  numberingSystem: 'latn',
});

/** تنسيق للعرض: "670.00 ر.س" */
export function formatSar(halalas: Halalas): string {
  return `${sarFormatter.format(halalasToSar(halalas))} ر.س`;
}
