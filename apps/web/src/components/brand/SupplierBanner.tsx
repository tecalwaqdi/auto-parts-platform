import { LogoMark } from './Logo';

type SupplierBannerProps = { signUpHref: string; className?: string };

/**
 * Supplier recruitment banner: a generic chat (no WhatsApp/Meta marks) shows a
 * request arriving, the offer form, and the customer choosing the offer.
 */
export function SupplierBanner({ signUpHref, className }: SupplierBannerProps) {
  return (
    <section className={['q-sup', className].filter(Boolean).join(' ')}>
      <svg className="q-sup__nut" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <polygon
          points="50.00,10.00 84.64,30.00 84.64,70.00 50.00,90.00 15.36,70.00 15.36,30.00"
          strokeWidth="12"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="49" r="20" />
      </svg>
      <div className="q-sup__inner">
        <div className="q-sup__copy">
          <div className="q-sup__k">للمورّدين ومحلات قطع الغيار</div>
          <h2>
            طلبات جديدة
            <br />
            توصلك على واتساب
          </h2>
          <p>
            بدون تطبيق جديد ولا كلمات مرور. يوصلك الطلب، تكتب سعرك وحالة القطعة، ويروح عرضك للعميل
            من نفس المحادثة.
          </p>
          <div>
            <a className="w-btn w-btn--brand" href={signUpHref}>
              سجّل محلك
            </a>
          </div>
          <ol className="q-sup__steps">
            <li>
              <b>01</b>يوصلك الطلب
            </li>
            <li>
              <b>02</b>تقدّم عرضك
            </li>
            <li>
              <b>03</b>تبيع وتتابع
            </li>
          </ol>
        </div>
        <div className="q-sup__phone" aria-hidden="true">
          <div className="q-sup__ph">
            <LogoMark tone="night" size={34} holeColor="#1B2F52" />
            <div>
              قطعة<small>حساب أعمال موثّق</small>
            </div>
          </div>
          <div className="q-sup__chat">
            <div className="q-sup__m q-sup__s2">
              <b>
                طلب جديد <bdi className="q-code">R-00042</bdi>
              </b>
              <br />
              كمبروسر مكيف · تويوتا كامري 2018
              <br />
              الرياض · الكمية 1<span className="act">قدّم عرضك</span>
            </div>
            <div className="q-sup__form q-sup__s3">
              <div>
                <span>الحالة</span>
                <span>أصلي جديد</span>
              </div>
              <div>
                <span>السعر شامل الضريبة</span>
                <span>670 ر.س</span>
              </div>
              <div>
                <span>التوصيل</span>
                <span>يومين</span>
              </div>
              <div>
                <span>الضمان</span>
                <span>3 أشهر</span>
              </div>
            </div>
            <div className="q-sup__m q-sup__m--me q-sup__s4">
              تم إرسال عرضك ✓<span className="t">10:42</span>
            </div>
            <div className="q-sup__m q-sup__s5">
              <b>العميل اختار عرضك</b>
              <br />
              جهّز القطعة، وبنرسل لك بيانات التواصل.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
