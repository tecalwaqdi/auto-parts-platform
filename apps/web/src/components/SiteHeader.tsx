import Link from 'next/link';
import { Logo } from '@/components/brand';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="قطعة، الصفحة الرئيسية">
          <Logo size={32} />
        </Link>
        <nav className="flex items-center gap-2 text-sm font-semibold">
          <Link className="rounded-md px-3 py-2 hover:bg-surface-sunken" href="/requests">
            طلباتي
          </Link>
          <Link className="w-btn w-btn--primary w-btn--sm" href="/request/new">
            اطلب عرض سعر
          </Link>
        </nav>
      </div>
    </header>
  );
}
