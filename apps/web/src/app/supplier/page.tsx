'use client';

import { useCallback, useEffect, useState } from 'react';
import { OfferForm } from '@/components/OfferForm';
import { api, errorMessage } from '@/lib/api';
import type { InboxRfq } from '@/lib/types';
import { useAuth } from '@/lib/use-auth';

/**
 * بوابة المورد المبسطة (الرابط البديل لنموذج واتساب): نفس الحقول ونفس منطق الخادم.
 */
export default function SupplierInboxPage() {
  const me = useAuth(['SUPPLIER']);
  const [inbox, setInbox] = useState<InboxRfq[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    api<InboxRfq[]>('/supplier/rfqs')
      .then(setInbox)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  useEffect(() => {
    if (me) load();
  }, [me, load]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold">طلبات جديدة</h1>
      <p className="mt-1 text-ink-muted">
        بيانات العميل تُكشف لك بعد أن يختار عرضك ويسدد رسوم المنصة.
      </p>
      {error && <p className="error-box mt-4">{error}</p>}
      {notice && <p className="mt-4 rounded-md bg-success-bg p-3 text-success">{notice}</p>}
      {inbox?.length === 0 && (
        <p className="w-card mt-6 p-6 text-center">لا توجد طلبات جديدة حاليًا.</p>
      )}
      <div className="mt-6 grid gap-4">
        {inbox?.map((rfq) => (
          <OfferForm
            key={rfq.rfqId}
            rfq={rfq}
            offerPath={`/supplier/rfqs/${rfq.rfqId}/offers`}
            declinePath={`/supplier/rfqs/${rfq.rfqId}/decline`}
            onDone={(msg) => {
              setNotice(msg);
              load();
            }}
          />
        ))}
      </div>
    </div>
  );
}
