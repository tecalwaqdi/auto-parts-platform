import { describe, expect, it } from 'vitest';
import {
  parseSarInput,
  DEFAULT_PLATFORM_SETTINGS,
  InvalidTransitionError,
  PricingError,
  acceptsOffers,
  applyBasisPoints,
  assertRfqTransition,
  canTransitionRfq,
  checkSupplierEligibility,
  commissionConfigSchema,
  computeCommission,
  computeOfferTotals,
  computeOpenFee,
  createRfqSchema,
  evaluateCredit,
  formatOfferCode,
  formatRfqCode,
  formatSar,
  maskPhone,
  normalizeSaudiMobile,
  platformSettingsSchema,
  redactContactInfo,
  resolveSaleConfirmation,
  sarToHalalas,
  submitOfferSchema,
  type CreditLimit,
} from '../src/index.js';

describe('money', () => {
  it('converts SAR to halalas without float drift', () => {
    expect(sarToHalalas(0.1 + 0.2)).toBe(30);
    expect(sarToHalalas(285)).toBe(28_500);
  });
  it('applies basis points with rounding', () => {
    expect(applyBasisPoints(67_000, 500)).toBe(3_350);
    expect(applyBasisPoints(333, 3_333)).toBe(111);
  });
  it('rejects fractional halalas', () => {
    expect(() => applyBasisPoints(1.5, 100)).toThrow(RangeError);
  });
  it('formats SAR', () => {
    expect(formatSar(67_000)).toBe('670.00 ر.س');
  });
});

describe('codes', () => {
  it('pads RFQ and offer codes', () => {
    expect(formatRfqCode(42)).toBe('R-00042');
    expect(formatRfqCode(24060)).toBe('R-24060');
    expect(formatOfferCode(1042)).toBe('Q-1042');
  });
});

describe('phone', () => {
  it.each([
    ['0501234567', '+966501234567'],
    ['501234567', '+966501234567'],
    ['+966 50 123 4567', '+966501234567'],
    ['00966501234567', '+966501234567'],
    ['٠٥٠١٢٣٤٥٦٧', '+966501234567'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeSaudiMobile(input)).toBe(expected);
  });
  it.each(['0112345678', '05012345', '+971501234567', 'abc'])('rejects %s', (input) => {
    expect(normalizeSaudiMobile(input)).toBeNull();
  });
  it('masks phone', () => {
    expect(maskPhone('+966501234567')).toBe('+9665•••••567');
  });
});

describe('redactContactInfo', () => {
  it('removes phone numbers in any digit system', () => {
    const r = redactContactInfo('تواصل معي ٠٥٠ ١٢٣ ٤٥٦٧ لو تبي');
    expect(r.redacted).toBe(true);
    expect(r.text).not.toMatch(/\d{3}/);
  });
  it('removes links, emails and handles', () => {
    const r = redactContactInfo('www.shop.com و shop@mail.com و @myshop و wa.me/966501234567');
    expect(r.text).not.toMatch(/shop|966/);
  });
  it('keeps years, quantities and prices', () => {
    const text = 'أصلي ياباني موديل 2018 - 2021 الكمية 2 السعر 285.00';
    expect(redactContactInfo(text)).toEqual({ text, redacted: false });
  });
});

describe('RFQ state machine', () => {
  it('allows the happy path', () => {
    const path = [
      'DRAFT',
      'OPEN',
      'OFFERS_RECEIVED',
      'OFFER_SELECTED',
      'PAID',
      'COMPLETED',
    ] as const;
    for (let i = 1; i < path.length; i++) {
      expect(canTransitionRfq(path[i - 1]!, path[i]!)).toBe(true);
    }
  });
  it('rejects skipping payment and leaving terminal states', () => {
    expect(() => assertRfqTransition('OFFER_SELECTED', 'COMPLETED')).toThrow(
      InvalidTransitionError,
    );
    expect(canTransitionRfq('COMPLETED', 'DISPUTED')).toBe(false);
    expect(canTransitionRfq('CANCELLED', 'OPEN')).toBe(false);
  });
  it('lets an unpaid selection return to offers', () => {
    expect(canTransitionRfq('OFFER_SELECTED', 'OFFERS_RECEIVED')).toBe(true);
  });
  it('accepts offers only while open', () => {
    expect(acceptsOffers('OPEN')).toBe(true);
    expect(acceptsOffers('OFFERS_RECEIVED')).toBe(true);
    expect(acceptsOffers('OFFER_SELECTED')).toBe(false);
  });
});

describe('pricing', () => {
  it('computes the offer from the spec example (670.00)', () => {
    const totals = computeOfferTotals(
      [
        { quantityAvailable: 1, quantityRequested: 1, unitPrice: 28_500 },
        { quantityAvailable: 2, quantityRequested: 2, unitPrice: 18_000 },
      ],
      2_500,
    );
    expect(totals.itemsTotal).toBe(64_500);
    expect(totals.total).toBe(67_000);
  });
  it('caps quantity at what was requested (partial availability allowed)', () => {
    const totals = computeOfferTotals(
      [{ quantityAvailable: 5, quantityRequested: 2, unitPrice: 1_000 }],
      0,
    );
    expect(totals.lines[0]).toEqual({ quantity: 2, lineTotal: 2_000 });
  });
  it('rejects empty offers and invalid quantities', () => {
    expect(() => computeOfferTotals([], 0)).toThrow(PricingError);
    expect(() =>
      computeOfferTotals([{ quantityAvailable: 0, quantityRequested: 1, unitPrice: 1 }], 0),
    ).toThrow(PricingError);
  });
  it('computes open fee fixed and percent with min/max', () => {
    expect(computeOpenFee({ type: 'FIXED', amount: 2_500 }, 999_999)).toBe(2_500);
    const pct = { type: 'PERCENT', basisPoints: 300, min: 1_000, max: 5_000 } as const;
    expect(computeOpenFee(pct, 10_000)).toBe(1_000);
    expect(computeOpenFee(pct, 100_000)).toBe(3_000);
    expect(computeOpenFee(pct, 1_000_000)).toBe(5_000);
  });
  it('computes tiered commission', () => {
    const cfg = commissionConfigSchema.parse({
      type: 'TIERED',
      tiers: [
        { upTo: 50_000, basisPoints: 800 },
        { upTo: 200_000, basisPoints: 500 },
        { upTo: null, basisPoints: 300 },
      ],
    });
    expect(computeCommission(cfg, 50_000)).toBe(4_000);
    expect(computeCommission(cfg, 100_000)).toBe(5_000);
    expect(computeCommission(cfg, 1_000_000)).toBe(30_000);
  });
  it('rejects unsorted or closed tiers', () => {
    expect(
      commissionConfigSchema.safeParse({
        type: 'TIERED',
        tiers: [{ upTo: 100, basisPoints: 1 }],
      }).success,
    ).toBe(false);
    expect(
      commissionConfigSchema.safeParse({
        type: 'TIERED',
        tiers: [
          { upTo: 500, basisPoints: 1 },
          { upTo: 100, basisPoints: 1 },
          { upTo: null, basisPoints: 1 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('routing and credit', () => {
  const limit: CreditLimit = { maxAmount: 10_000, maxUnpaidCount: 5, warnAtBasisPoints: 8_000 };
  const supplier = {
    status: 'ACTIVE' as const,
    cityIds: ['riyadh'],
    makeIds: ['toyota'],
    categoryIds: ['brakes'],
  };
  const rfq = { cityId: 'riyadh', makeId: 'toyota', categoryIds: ['brakes', 'engine'] };
  const noDebt = { outstandingAmount: 0, outstandingCount: 0 };

  it('evaluates credit state', () => {
    expect(evaluateCredit(noDebt, limit)).toBe('OK');
    expect(evaluateCredit({ outstandingAmount: 8_000, outstandingCount: 1 }, limit)).toBe(
      'NEAR_LIMIT',
    );
    expect(evaluateCredit({ outstandingAmount: 10_000, outstandingCount: 1 }, limit)).toBe(
      'BLOCKED',
    );
    expect(evaluateCredit({ outstandingAmount: 0, outstandingCount: 5 }, limit)).toBe('BLOCKED');
  });
  it('routes only to matching active suppliers within credit', () => {
    expect(checkSupplierEligibility(supplier, noDebt, limit, rfq)).toEqual({ eligible: true });
    expect(
      checkSupplierEligibility({ ...supplier, status: 'SUSPENDED' }, noDebt, limit, rfq),
    ).toEqual({ eligible: false, reason: 'INACTIVE' });
    expect(checkSupplierEligibility(supplier, noDebt, limit, { ...rfq, cityId: 'jeddah' })).toEqual(
      { eligible: false, reason: 'CITY_NOT_COVERED' },
    );
    expect(checkSupplierEligibility(supplier, noDebt, limit, { ...rfq, makeId: 'kia' })).toEqual({
      eligible: false,
      reason: 'MAKE_NOT_COVERED',
    });
    expect(
      checkSupplierEligibility(supplier, noDebt, limit, { ...rfq, categoryIds: ['engine'] }),
    ).toEqual({ eligible: false, reason: 'CATEGORY_NOT_COVERED' });
    expect(
      checkSupplierEligibility(
        supplier,
        { outstandingAmount: 20_000, outstandingCount: 1 },
        limit,
        rfq,
      ),
    ).toEqual({ eligible: false, reason: 'CREDIT_LIMIT_REACHED' });
  });
  it('treats empty make/category lists as "all"', () => {
    expect(
      checkSupplierEligibility({ ...supplier, makeIds: [], categoryIds: [] }, noDebt, limit, {
        ...rfq,
        makeId: 'kia',
      }),
    ).toEqual({ eligible: true });
  });
});

describe('sale confirmation', () => {
  const base = { deadlinePassed: false, noReplyDefault: 'COMPLETED' as const };
  it('resolves agreement, conflict and pending', () => {
    expect(resolveSaleConfirmation({ ...base, customer: 'YES', supplier: 'YES' }).outcome).toBe(
      'COMPLETED',
    );
    expect(resolveSaleConfirmation({ ...base, customer: 'NO', supplier: 'NO' }).outcome).toBe(
      'NOT_SOLD',
    );
    expect(resolveSaleConfirmation({ ...base, customer: 'YES', supplier: 'NO' }).outcome).toBe(
      'DISPUTE',
    );
    expect(resolveSaleConfirmation({ ...base, customer: 'YES', supplier: null }).outcome).toBe(
      'PENDING',
    );
  });
  it('applies the no-reply rule after the deadline', () => {
    expect(
      resolveSaleConfirmation({ ...base, deadlinePassed: true, customer: null, supplier: null }),
    ).toEqual({ outcome: 'COMPLETED', reason: 'NO_REPLY_DEFAULT' });
    expect(
      resolveSaleConfirmation({
        deadlinePassed: true,
        noReplyDefault: 'NOT_SOLD',
        customer: null,
        supplier: null,
      }).outcome,
    ).toBe('NOT_SOLD');
  });
});

describe('schemas', () => {
  it('accepts the default settings', () => {
    expect(platformSettingsSchema.parse(DEFAULT_PLATFORM_SETTINGS)).toEqual(
      DEFAULT_PLATFORM_SETTINGS,
    );
  });
  it('validates an RFQ and normalizes VIN', () => {
    const parsed = createRfqSchema.parse({
      cityId: 'c',
      makeId: 'm',
      modelId: 'md',
      year: 2018,
      vin: 'jtdbr32e720123456',
      items: [{ categoryId: 'brakes', description: 'فحمات أمامي', quantity: 1 }],
      acceptTerms: true,
    });
    expect(parsed.vin).toBe('JTDBR32E720123456');
    expect(parsed.items[0]?.imageKeys).toEqual([]);
  });
  it('rejects RFQ without terms or with bad VIN', () => {
    const base = {
      cityId: 'c',
      makeId: 'm',
      modelId: 'md',
      year: 2018,
      items: [{ categoryId: 'b', description: 'xx', quantity: 1 }],
    };
    expect(createRfqSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(createRfqSchema.safeParse({ ...base, acceptTerms: true, vin: 'IOQ' }).success).toBe(
      false,
    );
  });
  it('rejects offers with non-integer prices', () => {
    const r = submitOfferSchema.safeParse({
      lines: [{ rfqItemId: 'i', condition: 'ORIGINAL', quantityAvailable: 1, unitPrice: 10.5 }],
      deliveryAvailable: false,
      vatRegistered: true,
      validityHours: 48,
    });
    expect(r.success).toBe(false);
  });
});

describe('parseSarInput', () => {
  it('accepts Latin and Arabic digits with up to two decimals', () => {
    expect(parseSarInput('285')).toBe(28_500);
    expect(parseSarInput('285.5')).toBe(28_550);
    expect(parseSarInput('٢٨٥٫٥٠')).toBe(28_550);
    expect(parseSarInput(' 1 200 ')).toBe(120_000);
    expect(parseSarInput('99 ر.س')).toBe(9_900);
    expect(parseSarInput('0')).toBe(0);
  });

  it('rejects anything else', () => {
    for (const bad of ['', 'مية', '1.234', '-5', '1e3', '12.3.4', '9999999999']) {
      expect(parseSarInput(bad)).toBeNull();
    }
  });
});
