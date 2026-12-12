/** حالات دورة حياة طلب عرض السعر */
export const RfqStatus = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  OFFERS_RECEIVED: 'OFFERS_RECEIVED',
  OFFER_SELECTED: 'OFFER_SELECTED',
  PAID: 'PAID',
  COMPLETED: 'COMPLETED',
  NOT_SOLD: 'NOT_SOLD',
  DISPUTED: 'DISPUTED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type RfqStatus = (typeof RfqStatus)[keyof typeof RfqStatus];

export const OfferStatus = {
  SUBMITTED: 'SUBMITTED',
  SELECTED: 'SELECTED',
  UNLOCKED: 'UNLOCKED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
  EXPIRED: 'EXPIRED',
} as const;
export type OfferStatus = (typeof OfferStatus)[keyof typeof OfferStatus];

/** نوع القطعة: أصلي، بديل، مستعمل */
export const PartCondition = {
  ORIGINAL: 'ORIGINAL',
  AFTERMARKET: 'AFTERMARKET',
  USED: 'USED',
} as const;
export type PartCondition = (typeof PartCondition)[keyof typeof PartCondition];

export const PaymentStatus = {
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

/** العمولة: مستحقة مبدئيًا بعد دفع العميل، مؤكدة بعد تأكيد البيع، ملغاة إن لم يتم البيع */
export const CommissionStatus = {
  PROVISIONAL: 'PROVISIONAL',
  CONFIRMED: 'CONFIRMED',
  VOIDED: 'VOIDED',
  PAID: 'PAID',
} as const;
export type CommissionStatus = (typeof CommissionStatus)[keyof typeof CommissionStatus];

export const SupplierStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  INACTIVE: 'INACTIVE',
} as const;
export type SupplierStatus = (typeof SupplierStatus)[keyof typeof SupplierStatus];

export const UserRole = {
  CUSTOMER: 'CUSTOMER',
  SUPPLIER: 'SUPPLIER',
  SYSTEM_ADMIN: 'SYSTEM_ADMIN',
  OPERATIONS: 'OPERATIONS',
  FINANCE: 'FINANCE',
  CUSTOMER_SERVICE: 'CUSTOMER_SERVICE',
  CONTENT_EDITOR: 'CONTENT_EDITOR',
  ANALYST: 'ANALYST',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const ADMIN_ROLES: readonly UserRole[] = [
  UserRole.SYSTEM_ADMIN,
  UserRole.OPERATIONS,
  UserRole.FINANCE,
  UserRole.CUSTOMER_SERVICE,
  UserRole.CONTENT_EDITOR,
  UserRole.ANALYST,
];

/** جواب سؤال "هل تم البيع؟" */
export const SaleAnswer = { YES: 'YES', NO: 'NO' } as const;
export type SaleAnswer = (typeof SaleAnswer)[keyof typeof SaleAnswer];
