import { Logo, LogoMark } from './Logo';
import { QuoteCard } from './QuoteCard';

type HeroBannerProps = {
  requestHref: string; // customer RFQ flow, e.g. "/request"
  supplierHref: string; // supplier sign-up, e.g. "/suppliers"
  className?: string;
};

/** Pattern of hexagon nuts drifting slowly behind the hero (decorative). */
function HexPattern() {
  return (
    <svg className="q-hero__pat" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="q-hex" width="56" height="97" patternUnits="userSpaceOnUse">
          <polygon
            points="28.00,4.00 48.78,16.00 48.78,40.00 28.00,52.00 7.22,40.00 7.22,16.00"
            fill="none"
            stroke="#1B2F52"
            strokeWidth="1.5"
          />
          <polygon
            points="56.00,52.50 76.78,64.50 76.78,88.50 56.00,100.50 35.22,88.50 35.22,64.50"
            fill="none"
            stroke="#1B2F52"
            strokeWidth="1.5"
          />
          <polygon
            points="0.00,52.50 20.78,64.50 20.78,88.50 0.00,100.50 -20.78,88.50 -20.78,64.50"
            fill="none"
            stroke="#1B2F52"
            strokeWidth="1.5"
          />
        </pattern>
      </defs>
      <rect width="200%" height="200%" fill="url(#q-hex)" />
    </svg>
  );
}

/**
 * Home-page hero. The scene on the left is an illustration of the flow
 * (one request, three quotes, the best one picked); its numbers are sample values.
 * Animation runs once on load; prefers-reduced-motion disables it.
 */
export function HeroBanner({ requestHref, supplierHref, className }: HeroBannerProps) {
  return (
    <section className={['q-hero', className].filter(Boolean).join(' ')}>
      <div className="q-hero__glow" aria-hidden="true" />
      <HexPattern />
      <div className="q-hero__inner">
        <div className="q-hero__copy">
          <Logo tone="night" size={40} />
          <div>
            <span className="q-hero__eyebrow">منصة وساطة قطع غيار السيارات</span>
          </div>
          <h1>
            اطلب القطعة،
            <br />
            والمحلات <em>تتنافس عليك</em>
          </h1>
          <p className="q-hero__sub">
            اكتب سيارتك والقطعة اللي تحتاجها، وتوصلك عروض محلات قطع الغيار في مدينتك، تقارنها وتختار
            الأنسب.
          </p>
          <div>
            <div className="q-hero__ctas">
              <a className="w-btn w-btn--primary" href={requestHref}>
                اطلب عرض سعر
              </a>
              <a className="w-btn w-btn--ghost" href={supplierHref}>
                سجّل محلك كمورّد
              </a>
            </div>
            <ul className="q-hero__trust">
              <li>بدون اتصالات</li>
              <li>قارن قبل ما تدفع</li>
              <li>دفع آمن</li>
            </ul>
          </div>
        </div>
        <div className="q-hero__stage" aria-hidden="true">
          <div className="q-hero__req">
            <LogoMark tone="night" size={36} holeColor="#12203A" />
            <div>
              <b>كمبروسر مكيف</b>
              <small>
                تويوتا كامري 2018 · الرياض · <bdi className="q-code">R-00042</bdi>
              </small>
            </div>
            <span className="w-badge w-badge--live q-hero__count">3 عروض</span>
          </div>
          <div className="q-hero__stem" />
          <QuoteCard
            totalHalalas={64000}
            condition="USED_ORIGINAL"
            delivery="يومين"
            warranty="بدون ضمان"
          />
          <QuoteCard
            totalHalalas={67000}
            condition="NEW_ORIGINAL"
            delivery="يومين"
            warranty="ضمان 3 أشهر"
            best
          />
          <QuoteCard
            totalHalalas={71200}
            condition="AFTERMARKET"
            delivery="3 أيام"
            warranty="ضمان شهر"
          />
          <div className="q-hero__lock">
            <svg width="14" height="14" viewBox="0 0 24 24">
              <path
                d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
            بيانات المورد تظهر بعد دفع رسوم فتح العرض
          </div>
        </div>
      </div>
    </section>
  );
}
