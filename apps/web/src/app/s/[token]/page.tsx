'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { OfferForm } from '@/components/OfferForm';
import { api, errorMessage } from '@/lib/api';
import type { InboxRfq } from '@/lib/types';

/**
 * الرابط الآمن من رسالة واتساب (لمن يستخدم واتساب على الحاسب):
 * نفس حقول نموذج «قدّم عرضك»، صالح لهذا الطلب فقط وحتى انتهاء مدته، دون تسجيل دخول.
 */
export default function SupplierLinkPage() {
  const { token } = useParams<{ token: string }>();
  const [rfq, setRfq] = useState<InboxRfq | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api<InboxRfq>(`/supplier-link/${encodeURIComponent(token)}`, { auth: false })
      .then(setRfq)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [token]);

  const base = `/supplier-link/${encodeURIComponent(token)}`;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold">قدّم عرضك</h1>
      <p className="mt-1 text-ink-muted">
        بيانات العميل تظهر لك بعد أن يختار عرضك ويسدد رسوم المنصة.
      </p>
      {error && <p className="error-box mt-6">{error}</p>}
      {done && (
        <p className="mt-6 rounded-md bg-success-bg p-4 text-success animate-rise">
          {done}. يمكنك إغلاق هذه الصفحة، وسنبلغك عبر واتساب إن اختار العميل عرضك.
        </p>
      )}
      {!rfq && !error && <p className="w-card mt-6 p-6 text-center">جارٍ تحميل الطلب…</p>}
      {rfq && !done && (
        <div className="mt-6">
          <OfferForm
            rfq={rfq}
            offerPath={`${base}/offer`}
            declinePath={`${base}/decline`}
            auth={false}
            onDone={setDone}
          />
        </div>
      )}
    </div>
  );
}
