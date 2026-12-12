import { formatSarNumber } from './format';

export type QuoteCondition = 'NEW_ORIGINAL' | 'USED_ORIGINAL' | 'AFTERMARKET';
const CONDITION: Record<QuoteCondition, string> = {
  NEW_ORIGINAL: 'أصلي جديد',
  USED_ORIGINAL: 'أصلي مستعمل',
  AFTERMARKET: 'بديل',
};

export type QuoteCardProps = {
  code?: string; // e.g. Q-1042
  totalHalalas: number; // price incl. VAT, integer halalas
  condition: QuoteCondition | string;
  delivery: string; // e.g. "التوصيل يومين"
  warranty?: string; // e.g. "ضمان 3 أشهر"
  /** Supplier name; shown only after the opening fee is paid. */
  supplierName?: string;
  best?: boolean;
  expired?: boolean;
  /** Slot for the action, e.g. a <button className="w-btn w-btn--primary w-btn--sm q-quote__action">. */
  action?: React.ReactNode;
  className?: string;
};

function Lock() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

export function QuoteCard({
  code,
  totalHalalas,
  condition,
  delivery,
  warranty,
  supplierName,
  best,
  expired,
  action,
  className,
}: QuoteCardProps) {
  const cls = ['q-quote', best && 'q-quote--best', expired && 'q-quote--expired', className]
    .filter(Boolean)
    .join(' ');
  const conditionLabel = CONDITION[condition as QuoteCondition] ?? condition;
  return (
    <article className={cls} aria-label={code ? `عرض ${code}` : 'عرض'}>
      <div className="q-quote__top">
        {expired ? (
          <span>انتهت صلاحية العرض</span>
        ) : supplierName ? (
          <span>{supplierName}</span>
        ) : (
          <span className="q-quote__sup">
            <Lock /> مورّد مخفي
          </span>
        )}
        {best && !expired && <span className="q-quote__best">الأنسب</span>}
      </div>
      <div className="q-quote__price">
        {formatSarNumber(totalHalalas)} <small>ر.س</small>
      </div>
      <div className="q-quote__meta">
        <span>{conditionLabel}</span>
        <span aria-hidden="true">·</span>
        <span>{delivery}</span>
        {warranty && (
          <>
            <span aria-hidden="true">·</span>
            <span>{warranty}</span>
          </>
        )}
      </div>
      {action}
    </article>
  );
}

/** Wrap a list of QuoteCards to slide them in from the reading edge, 120ms apart. */
export function QuoteList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={['q-stagger', className].filter(Boolean).join(' ')}>{children}</div>;
}
