export type RfqStatus =
  | 'DRAFT'
  | 'OPEN'
  | 'OFFERS_RECEIVED'
  | 'OFFER_SELECTED'
  | 'PAID'
  | 'COMPLETED'
  | 'NOT_SOLD'
  | 'DISPUTED'
  | 'EXPIRED'
  | 'CANCELLED';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** Spec colours: green = done, orange = waiting, red = late/problem, blue = transitional. */
export const RFQ_STATUS: Record<RfqStatus, { label: string; tone: Tone; live?: boolean }> = {
  DRAFT: { label: 'مسودة', tone: 'neutral' },
  OPEN: { label: 'بانتظار العروض', tone: 'warning', live: true },
  OFFERS_RECEIVED: { label: 'وصلت عروض', tone: 'info' },
  OFFER_SELECTED: { label: 'تم اختيار عرض', tone: 'info' },
  PAID: { label: 'مدفوع', tone: 'info' },
  COMPLETED: { label: 'مكتمل', tone: 'success' },
  NOT_SOLD: { label: 'لم يتم البيع', tone: 'danger' },
  DISPUTED: { label: 'نزاع', tone: 'danger' },
  EXPIRED: { label: 'منتهي', tone: 'neutral' },
  CANCELLED: { label: 'ملغي', tone: 'neutral' },
};

type BadgeProps = { tone: Tone; live?: boolean; children: React.ReactNode; className?: string };

export function Badge({ tone, live, children, className }: BadgeProps) {
  const cls = [
    'w-badge',
    tone !== 'neutral' && `w-badge--${tone}`,
    tone === 'neutral' && 'w-badge--neutral',
    live && 'w-badge--live',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return <span className={cls}>{children}</span>;
}

export function StatusBadge({ status, className }: { status: RfqStatus; className?: string }) {
  const s = RFQ_STATUS[status];
  return (
    <Badge tone={s.tone} live={s.live} className={className}>
      {s.label}
    </Badge>
  );
}
