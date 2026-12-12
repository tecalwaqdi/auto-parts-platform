import type { Metadata } from 'next';
import Link from 'next/link';
import { SupplierBanner } from '@/components/brand';

export const metadata: Metadata = { title: 'للمورّدين' };

/** الموردون لا يسجلون أنفسهم: فريق المنصة يضيفهم بعد التحقق (قرار معتمد في ملف المواصفات) */
export default function SuppliersPage() {
  return (
    <>
      <SupplierBanner signUpHref="#join" />
      <section id="join" className="mx-auto max-w-3xl px-4 py-12">
        <div className="w-card p-6">
          <h2 className="font-display text-2xl font-bold">كيف تنضم كمورّد؟</h2>
          <ol className="mt-4 grid list-decimal gap-2 ps-5 text-ink-muted">
            <li>
              تواصل مع فريق قطعة وأرسل اسم المحل والسجل التجاري والمدينة والماركات التي تغطيها.
            </li>
            <li>يتحقق الفريق من بياناتك ويضيف محلك ونطاق تغطيته.</li>
            <li>تبدأ الطلبات المناسبة بالوصول إلى واتساب، وتقدّم عرضك من نفس المحادثة.</li>
          </ol>
          <p className="mt-6 text-sm text-ink-muted">
            مسجل مسبقًا؟{' '}
            <Link className="font-semibold text-accent-text underline" href="/login?next=/supplier">
              ادخل لبوابة المورد
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
