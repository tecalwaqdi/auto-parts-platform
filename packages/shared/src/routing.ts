import { SupplierStatus } from './enums.js';

export interface SupplierCoverage {
  status: SupplierStatus;
  cityIds: readonly string[];
  /** قائمة فارغة = كل الماركات */
  makeIds: readonly string[];
  /** قائمة فارغة = كل التصنيفات */
  categoryIds: readonly string[];
}

export interface RfqRoutingTarget {
  cityId: string;
  makeId: string;
  categoryIds: readonly string[];
}

export type IneligibleReason =
  'INACTIVE' | 'CITY_NOT_COVERED' | 'MAKE_NOT_COVERED' | 'CATEGORY_NOT_COVERED';

/** هل يصل هذا الطلب لهذا المورد؟ (نشط ومطابق للمدينة والماركة والتصنيف) */
export function checkSupplierEligibility(
  supplier: SupplierCoverage,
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
  return { eligible: true };
}
