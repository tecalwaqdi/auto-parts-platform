import type { PartCondition } from '@app/shared';

export const CONDITION_LABEL: Record<PartCondition, string> = {
  ORIGINAL: 'أصلي',
  AFTERMARKET: 'بديل',
  USED: 'مستعمل',
};

/** وصف موجز لحالة قطع العرض: "أصلي" أو "أصلي + بديل" */
export function conditionsSummary(conditions: PartCondition[]): string {
  const unique = Array.from(new Set(conditions));
  return unique.map((c) => CONDITION_LABEL[c]).join(' + ');
}

export function deliveryLabel(available: boolean, days: number | null): string {
  if (!available) return 'استلام من المحل';
  if (days === null) return 'يوجد توصيل';
  if (days === 0) return 'توصيل اليوم';
  if (days === 1) return 'التوصيل يوم';
  if (days === 2) return 'التوصيل يومين';
  return `التوصيل ${days} أيام`;
}

export function warrantyLabel(months: number): string {
  if (months === 0) return 'بدون ضمان';
  if (months === 1) return 'ضمان شهر';
  if (months === 2) return 'ضمان شهرين';
  return `ضمان ${months} ${months <= 10 ? 'أشهر' : 'شهرًا'}`;
}
