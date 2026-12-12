'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, errorMessage } from '@/lib/api';

/**
 * صفحة البوابة الوهمية — للتطوير فقط. في الإنتاج يذهب العميل لصفحة بوابة الدفع الحقيقية،
 * والخادم يرفض مسار المحاكاة.
 */
function MockPay() {
  const params = useSearchParams();
  const router = useRouter();
  const paymentId = params.get('payment') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish(result: 'SUCCEEDED' | 'FAILED') {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ rfqId: string }>(`/payments/${paymentId}/mock-result`, {
        body: { result },
      });
      router.replace(`/requests/${res.rfqId}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="w-card mx-auto mt-12 max-w-md p-6 text-center">
      <p className="w-badge w-badge--warning mx-auto">بيئة تطوير</p>
      <h1 className="mt-3 font-display text-2xl font-bold">بوابة دفع تجريبية</h1>
      <p className="mt-2 text-ink-muted">اختر نتيجة الدفع لتجربة رحلة العميل.</p>
      {error && <p className="error-box mt-4">{error}</p>}
      <div className="mt-6 grid gap-3">
        <button
          className="w-btn w-btn--primary"
          disabled={busy}
          onClick={() => finish('SUCCEEDED')}
        >
          دفع ناجح
        </button>
        <button className="w-btn w-btn--ghost" disabled={busy} onClick={() => finish('FAILED')}>
          فشل الدفع
        </button>
      </div>
    </div>
  );
}

export default function MockPayPage() {
  return (
    <div className="px-4">
      <Suspense>
        <MockPay />
      </Suspense>
    </div>
  );
}
