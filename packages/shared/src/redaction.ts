/**
 * منع تسرّب هوية المورد قبل الدفع: نحذف أرقام الجوال والروابط والبريد وحسابات التواصل
 * من أي نص حر يكتبه المورد (مثل ملاحظة العرض).
 */

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/** يحوّل الأرقام العربية الهندية والفارسية إلى أرقام لاتينية */
export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const a = ARABIC_INDIC.indexOf(ch);
    const e = EASTERN_ARABIC_INDIC.indexOf(ch);
    out += a >= 0 ? String(a) : e >= 0 ? String(e) : ch;
  }
  return out;
}

export const REDACTION_MARK = '[محذوف]';

interface Pattern {
  re: RegExp;
  /** أقل عدد أرقام حتى يُعتبر رقم هاتف (لا نحذف "قطعتين 2" أو "سنة 2018") */
  minDigits?: number;
}

const PATTERNS: readonly Pattern[] = [
  // بريد إلكتروني (قبل الروابط حتى لا يُقطع)
  { re: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi },
  // روابط
  { re: /\b(?:https?:\/\/|www\.)\S+/gi },
  { re: /\b[a-z0-9-]+\.(?:com|net|org|sa|me|io|co|link|ly)(?:\/\S*)?/gi },
  // حسابات التواصل @handle
  { re: /(?<![\w])@[a-z0-9_.]{3,}/gi },
  // أرقام هواتف مع فواصل محتملة (مسافات، شرطات، نقاط، أقواس)
  { re: /\+?\d[\d\s\-().]{5,}\d/g, minDigits: 9 },
];

export interface RedactionResult {
  text: string;
  redacted: boolean;
}

export function redactContactInfo(input: string): RedactionResult {
  let text = normalizeDigits(input);
  let redacted = false;
  for (const { re, minDigits } of PATTERNS) {
    text = text.replace(re, (match) => {
      if (minDigits && match.replace(/\D/g, '').length < minDigits) return match;
      redacted = true;
      return REDACTION_MARK;
    });
  }
  return { text, redacted };
}
