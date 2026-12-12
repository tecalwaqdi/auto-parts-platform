import { LogoMark } from './Logo';
import { Badge } from './StatusBadge';

type RequestProgressProps = {
  partName: string; // كمبروسر مكيف
  carLabel: string; // تويوتا كامري 2018
  city: string; // الرياض
  offersCount: number; // real count from the API, never a placeholder
  className?: string;
};

/** Waiting state after an RFQ is sent: radar rings + live offer count. Server-safe; re-render with a new count to pop the number. */
export function RequestProgress({
  partName,
  carLabel,
  city,
  offersCount,
  className,
}: RequestProgressProps) {
  return (
    <section
      className={['w-card', 'q-progress', className].filter(Boolean).join(' ')}
      aria-live="polite"
    >
      <div className="q-progress__radar" aria-hidden="true">
        <span className="q-progress__ring" />
        <span className="q-progress__ring" />
        <span className="q-progress__ring" />
        <LogoMark size={64} />
      </div>
      <div>
        <Badge tone="warning" live>
          بانتظار العروض
        </Badge>
        <h3>نرسل طلبك لمحلات قطع الغيار في مدينتك</h3>
        <p>
          {partName} · {carLabel} · {city}
        </p>
        <div className="q-progress__count">
          <span key={offersCount} className="q-progress__n w-num">
            {offersCount}
          </span>
          <span>{offersCount === 1 ? 'عرض وصل حتى الآن' : 'عروض وصلت حتى الآن'}</span>
        </div>
      </div>
    </section>
  );
}
