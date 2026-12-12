import { applyBasisPoints, assertHalalas, clamp, type Halalas } from './money.js';
import type { OpenFeeConfig } from './settings.js';

export interface OfferLineInput {
  /** الكمية المتوفرة لدى المورد */
  quantityAvailable: number;
  /** الكمية المطلوبة من العميل */
  quantityRequested: number;
  /** سعر الوحدة النهائي شامل الضريبة بالهللات */
  unitPrice: Halalas;
}

export interface OfferTotals {
  lines: { quantity: number; lineTotal: Halalas }[];
  itemsTotal: Halalas;
  deliveryFee: Halalas;
  total: Halalas;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

/**
 * يحسب الخادم إجمالي العرض — لا نثق بأي إجمالي يرسله المورد أو الواجهة.
 * الكمية المحسوبة = أقل من المتوفر والمطلوب (التوفر الجزئي مسموح).
 */
export function computeOfferTotals(lines: OfferLineInput[], deliveryFee: Halalas): OfferTotals {
  assertHalalas(deliveryFee, 'deliveryFee');
  if (lines.length === 0) throw new PricingError('offer must include at least one line');
  const computed = lines.map((l, i) => {
    assertHalalas(l.unitPrice, `lines[${i}].unitPrice`);
    if (!Number.isInteger(l.quantityAvailable) || l.quantityAvailable < 1) {
      throw new PricingError(`lines[${i}].quantityAvailable must be a positive integer`);
    }
    if (!Number.isInteger(l.quantityRequested) || l.quantityRequested < 1) {
      throw new PricingError(`lines[${i}].quantityRequested must be a positive integer`);
    }
    const quantity = Math.min(l.quantityAvailable, l.quantityRequested);
    const lineTotal = quantity * l.unitPrice;
    if (!Number.isSafeInteger(lineTotal)) throw new PricingError('amount overflow');
    return { quantity, lineTotal };
  });
  const itemsTotal = computed.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines: computed, itemsTotal, deliveryFee, total: itemsTotal + deliveryFee };
}

/** رسوم فتح العرض التي يدفعها العميل، محسوبة من العرض حسب إعداد الإدارة */
export function computeOpenFee(
  config: OpenFeeConfig,
  offer: { itemsTotal: Halalas; total: Halalas },
): Halalas {
  assertHalalas(offer.itemsTotal, 'itemsTotal');
  assertHalalas(offer.total, 'total');
  switch (config.type) {
    case 'FIXED':
      return config.amount;
    case 'PERCENT': {
      const base = config.base === 'TOTAL' ? offer.total : offer.itemsTotal;
      const fee = Math.max(applyBasisPoints(base, config.basisPoints), config.min);
      return config.max === null ? fee : clamp(fee, config.min, config.max);
    }
  }
}
