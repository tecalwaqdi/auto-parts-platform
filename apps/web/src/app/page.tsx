import { HeroBanner, SupplierBanner } from '@/components/brand';

const STEPS = [
  {
    n: '01',
    title: 'اكتب طلبك',
    body: 'اختر مدينتك وسيارتك والقطع المطلوبة، وأرفق رقم الهيكل أو صورة إن وجدت.',
  },
  {
    n: '02',
    title: 'تصلك العروض',
    body: 'محلات قطع الغيار المناسبة في مدينتك ترسل أسعارها، وتصلك على واتساب.',
  },
  {
    n: '03',
    title: 'قارن واختر',
    body: 'ترى السعر الإجمالي والحالة والضمان لكل عرض قبل أن تدفع أي شيء.',
  },
  {
    n: '04',
    title: 'افتح العرض واشترِ',
    body: 'تدفع رسوم فتح العرض فقط، فتظهر لك بيانات المحل وموقعه وتتفق معه مباشرة.',
  },
];

export default function HomePage() {
  return (
    <>
      <HeroBanner requestHref="/request/new" supplierHref="/suppliers" />

      <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="how">
        <h2 id="how" className="font-display text-3xl font-bold">
          كيف تعمل قطعة؟
        </h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li
              key={s.n}
              className="w-card animate-rise p-5"
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <span className="w-num text-2xl font-bold text-accent-text">{s.n}</span>
              <h3 className="mt-2 text-lg font-bold">{s.title}</h3>
              <p className="mt-1 text-ink-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <SupplierBanner signUpHref="/suppliers" />
    </>
  );
}
