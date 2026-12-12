import { normalizeDigits } from './redaction.js';

/**
 * يوحّد رقم الجوال السعودي إلى صيغة E.164: ‎+9665XXXXXXXX
 * يقبل: 05XXXXXXXX، 5XXXXXXXX، 9665XXXXXXXX، ‎+9665XXXXXXXX، 009665XXXXXXXX
 * ويعيد null إن لم يكن رقمًا سعوديًا صحيحًا.
 */
export function normalizeSaudiMobile(input: string): string | null {
  const digits = normalizeDigits(input).replace(/[\s\-().]/g, '');
  const m = /^(?:\+966|00966|966|0)?(5\d{8})$/.exec(digits);
  return m ? `+966${m[1]}` : null;
}

/** إخفاء جزئي للرقم في لوحة الإدارة: ‎+9665•••••123 */
export function maskPhone(e164: string): string {
  if (e164.length < 8) return '•••';
  return `${e164.slice(0, 5)}${'•'.repeat(e164.length - 8)}${e164.slice(-3)}`;
}
