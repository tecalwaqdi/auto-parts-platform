'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/admin', label: 'نظرة عامة' },
  { href: '/admin/settings', label: 'الرسوم والإعدادات' },
  { href: '/admin/integrations', label: 'ربط المزودين' },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="أقسام لوحة الإدارة" className="mb-6 flex flex-wrap gap-2">
      {LINKS.map((l) => {
        const active = pathname === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? 'page' : undefined}
            className={`w-btn w-btn--sm ${active ? 'w-btn--primary' : 'w-btn--ghost'}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
