'use client';

import { ADMIN_ROLES, type RfqStatus } from '@app/shared';
import { useEffect, useState } from 'react';
import { StatusBadge, formatSar } from '@/components/brand';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/use-auth';
import { AdminNav } from './AdminNav';

interface Overview {
  periodDays: number;
  newRfqs: number;
  offerRate: number;
  unlockedOffers: number;
  feesCollected: number;
  completedSales: number;
  needsAttention: {
    id: string;
    code: string;
    status: RfqStatus;
    city: string;
    car: string;
    items: number;
    offers: number;
  }[];
}

/** الصفحة الرئيسية للوحة الإدارة: ما يحتاج تدخلًا الآن قبل الأرقام العامة (القسم 8) */
export default function AdminHomePage() {
  const me = useAuth([...ADMIN_ROLES], '/admin/login');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api<Overview>('/admin/overview')
      .then(setData)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [me]);

  const kpis = data
    ? [
        { label: 'طلبات جديدة', value: String(data.newRfqs) },
        { label: 'نسبة الطلبات التي تلقت عروضًا', value: `${Math.round(data.offerRate * 100)}%` },
        { label: 'عروض مفتوحة (مدفوعة)', value: String(data.unlockedOffers) },
        { label: 'رسوم محصلة', value: formatSar(data.feesCollected) },
        { label: 'بيوع مكتملة', value: data.completedSales.toLocaleString('ar-SA') },
      ]
    : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AdminNav />
      <h1 className="font-display text-3xl font-bold">لوحة المعلومات التنفيذية</h1>
      {data && <p className="text-ink-muted">آخر {data.periodDays} يومًا</p>}
      {error && <p className="error-box mt-4">{error}</p>}

      <section className="mt-6">
        <h2 className="text-lg font-bold">طلبات تحتاج تدخلًا</h2>
        {data?.needsAttention.length === 0 && (
          <p className="w-card mt-3 p-4 text-ink-muted">لا شيء يحتاج تدخلًا الآن.</p>
        )}
        <ul className="mt-3 grid gap-2">
          {data?.needsAttention.map((r) => (
            <li key={r.id} className="w-card flex flex-wrap items-center justify-between gap-3 p-3">
              <span>
                <bdi className="w-num font-bold">{r.code}</bdi> · {r.car} · {r.city}
              </span>
              <span className="flex items-center gap-3 text-sm text-ink-muted">
                {r.offers} عروض
                <StatusBadge status={r.status} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="w-card p-4">
            <p className="text-sm text-ink-muted">{k.label}</p>
            <p className="w-num mt-1 text-2xl font-bold">{k.value}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
