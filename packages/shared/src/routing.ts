import { SupplierStatus } from './enums.js';
import type { Halalas } from './money.js';
import type { CreditLimit } from './settings.js';

export interface SupplierCoverage {
  status: SupplierStatus;
  cityIds: readonly string[];
  /** قائمة فارغة = كل الماركات */
  makeIds: readonly string[];
  /** قائمة فارغة = كل التصنيفات */
  categoryIds: readonly string[];
}

export interface SupplierCredit {
  /** مجموع العمولات المستحقة وغير المسددة (مبدئية + مؤكدة) */
  outstandingAmount: Halalas;
  outstandingCount: number;
}

export interface RfqRoutingTarget {
  cityId: string;
  makeId: string;
  categoryIds: readonly string[];
}

export type CreditState = 'OK' | 'NEAR_LIMIT' | 'BLOCKED';

/** حالة المورد مقابل حد المديونية: عادي، قريب من الحد، موقوف عن استقبال طلبات جديدة */
export function evaluateCredit(credit: SupplierCredit, limit: CreditLimit): CreditState {
  const ratios: number[] = [];
  if (limit.maxAmount !== null) {
    if (credit.outstandingAmount >= limit.maxAmount) return 'BLOCKED';
    ratios.push(limit.maxAmount === 0 ? 1 : credit.outstandingAmount / limit.maxAmount);
  }
  if (limit.maxUnpaidCount !== null) {
    if (credit.outstandingCount >= limit.maxUnpaidCount) return 'BLOCKED';
    ratios.push(credit.outstandingCount / limit.maxUnpaidCount);
  }
  const warnAt = limit.warnAtBasisPoints / 10_000;
  return ratios.some((r) => r >= warnAt) ? 'NEAR_LIMIT' : 'OK';
}

export type IneligibleReason =
  | 'INACTIVE'
  | 'CITY_NOT_COVERED'
  | 'MAKE_NOT_COVERED'
  | 'CATEGORY_NOT_COVERED'
  | 'CREDIT_LIMIT_REACHED';

/** هل يصل هذا الطلب لهذا المورد؟ (القسم 5: نشط وضمن حد المديونية ومطابق للمدينة والماركة والتصنيف) */
export function checkSupplierEligibility(
  supplier: SupplierCoverage,
  credit: SupplierCredit,
  limit: CreditLimit,
  rfq: RfqRoutingTarget,
): { eligible: true } | { eligible: false; reason: IneligibleReason } {
  if (supplier.status !== SupplierStatus.ACTIVE) return { eligible: false, reason: 'INACTIVE' };
  if (!supplier.cityIds.includes(rfq.cityId))
    return { eligible: false, reason: 'CITY_NOT_COVERED' };
  if (supplier.makeIds.length > 0 && !supplier.makeIds.includes(rfq.makeId)) {
    return { eligible: false, reason: 'MAKE_NOT_COVERED' };
  }
  if (
    supplier.categoryIds.length > 0 &&
    !rfq.categoryIds.some((c) => supplier.categoryIds.includes(c))
  ) {
    return { eligible: false, reason: 'CATEGORY_NOT_COVERED' };
  }
  if (evaluateCredit(credit, limit) === 'BLOCKED') {
    return { eligible: false, reason: 'CREDIT_LIMIT_REACHED' };
  }
  return { eligible: true };
}
