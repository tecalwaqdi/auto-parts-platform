import { RfqStatus } from './enums.js';

/**
 * آلة حالات طلب عرض السعر. أي انتقال غير موجود هنا مرفوض.
 * مطابق لرحلة العميل (القسم 4) وآلية تأكيد البيع (القسم 6) في ملف المواصفات.
 */
export const RFQ_TRANSITIONS: Readonly<Record<RfqStatus, readonly RfqStatus[]>> = {
  DRAFT: ['OPEN', 'CANCELLED'],
  OPEN: ['OFFERS_RECEIVED', 'EXPIRED', 'CANCELLED'],
  OFFERS_RECEIVED: ['OFFER_SELECTED', 'EXPIRED', 'CANCELLED'],
  // اختيار العرض حجز مؤقت؛ إن لم يكتمل الدفع يعود الطلب لقائمة العروض
  OFFER_SELECTED: ['PAID', 'OFFERS_RECEIVED', 'EXPIRED', 'CANCELLED'],
  PAID: ['COMPLETED', 'NOT_SOLD', 'DISPUTED'],
  DISPUTED: ['COMPLETED', 'NOT_SOLD'],
  COMPLETED: [],
  NOT_SOLD: [],
  EXPIRED: [],
  CANCELLED: [],
};

export const TERMINAL_RFQ_STATUSES: readonly RfqStatus[] = [
  RfqStatus.COMPLETED,
  RfqStatus.NOT_SOLD,
  RfqStatus.EXPIRED,
  RfqStatus.CANCELLED,
];

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: RfqStatus,
    readonly to: RfqStatus,
  ) {
    super(`Invalid RFQ transition ${from} -> ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function canTransitionRfq(from: RfqStatus, to: RfqStatus): boolean {
  return RFQ_TRANSITIONS[from].includes(to);
}

export function assertRfqTransition(from: RfqStatus, to: RfqStatus): void {
  if (!canTransitionRfq(from, to)) throw new InvalidTransitionError(from, to);
}

/** هل يقبل الطلب عروضًا جديدة من الموردين؟ */
export function acceptsOffers(status: RfqStatus): boolean {
  return status === RfqStatus.OPEN || status === RfqStatus.OFFERS_RECEIVED;
}
