import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="w-num text-6xl font-bold text-accent-text">404</p>
      <h1 className="mt-3 font-display text-2xl font-bold">الصفحة غير موجودة</h1>
      <Link className="w-btn w-btn--primary mt-6" href="/">
        العودة للرئيسية
      </Link>
    </div>
  );
}
