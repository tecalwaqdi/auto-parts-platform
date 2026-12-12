import { applyBasisPoints, assertHalalas, clamp, type Halalas } from './money.js';
import type { CommissionConfig, OpenFeeConfig } from './settings.js';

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

/** رسوم فتح العرض التي يدفعها العميل */
export function computeOpenFee(config: OpenFeeConfig, offerTotal: Halalas): Halalas {
  assertHalalas(offerTotal, 'offerTotal');
  switch (config.type) {
    case 'FIXED':
      return config.amount;
    case 'PERCENT':
      return clamp(applyBasisPoints(offerTotal, config.basisPoints), config.min, config.max);
  }
}

/** عمولة المورد على قيمة البيع (إجمالي القطع بدون التوصيل) */
export function computeCommission(config: CommissionConfig, saleAmount: Halalas): Halalas {
  assertHalalas(saleAmount, 'saleAmount');
  switch (config.type) {
    case 'FIXED':
      return config.amount;
    case 'PERCENT':
      return applyBasisPoints(saleAmount, config.basisPoints);
    case 'TIERED': {
      const tier =
        config.tiers.find((t) => t.upTo === null || saleAmount <= t.upTo) ??
        config.tiers[config.tiers.length - 1]!;
      return applyBasisPoints(saleAmount, tier.basisPoints);
    }
  }
}
