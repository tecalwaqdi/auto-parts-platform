'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { StatusBadge } from '@/components/brand';
import { api, errorMessage } from '@/lib/api';
import type { RfqSummary } from '@/lib/types';
import { useAuth } from '@/lib/use-auth';

export default function MyRequestsPage() {
  const me = useAuth(['CUSTOMER']);
  const [rfqs, setRfqs] = useState<RfqSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api<RfqSummary[]>('/rfqs')
      .then(setRfqs)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [me]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">طلباتي</h1>
        <Link className="w-btn w-btn--primary w-btn--sm" href="/request/new">
          طلب جديد
        </Link>
      </div>
      {error && <p className="error-box mt-6">{error}</p>}
      {!rfqs && !error && <p className="mt-8 text-ink-muted">جارٍ التحميل…</p>}
      {rfqs?.length === 0 && (
        <div className="w-card mt-8 p-8 text-center">
          <p className="text-lg font-semibold">لا توجد طلبات بعد</p>
          <p className="mt-1 text-ink-muted">اطلب أول قطعة وستصلك عروض المحلات في مدينتك.</p>
        </div>
      )}
      <ul className="q-stagger mt-6 grid gap-3">
        {rfqs?.map((r) => (
          <li key={r.id}>
            <Link
              href={`/requests/${r.id}`}
              className="w-card flex flex-wrap items-center justify-between gap-3 p-4 transition hover:shadow-card"
            >
              <div>
                <p className="font-bold">{r.car}</p>
                <p className="text-sm text-ink-muted">
                  <bdi className="w-num">{r.code}</bdi> · {r.city} · {r.itemsCount} قطع
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-ink-muted">
                  <span className="w-num font-bold text-ink">{r.offersCount}</span> عروض
                </span>
                <StatusBadge status={r.status} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
