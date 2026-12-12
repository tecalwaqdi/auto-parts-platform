'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { QuoteCard, QuoteList, RequestProgress, StatusBadge, formatSar } from '@/components/brand';
import { DEMO_PARAM, api, errorMessage } from '@/lib/api';
import { conditionsSummary, deliveryLabel, warrantyLabel } from '@/lib/labels';
import type { RfqDetail } from '@/lib/types';
import { useAuth } from '@/lib/use-auth';

const POLL_MS = 15_000;

export default function RequestDetailPage() {
  const params = useParams<{ id: string }>();
  // في النسخة الثابتة تُخدم كل الطلبات من صفحة واحدة، فنقرأ الرقم من الرابط نفسه
  const id =
    params.id === DEMO_PARAM && typeof window !== 'undefined'
      ? (window.location.pathname.split('/').filter(Boolean)[1] ?? params.id)
      : params.id;
  const me = useAuth(['CUSTOMER']);
  const router = useRouter();
  const [rfq, setRfq] = useState<RfqDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<RfqDetail>(`/rfqs/${id}`)
      .then(setRfq)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [id]);

  useEffect(() => {
    if (!me) return;
    load();
    // تحديث دوري أثناء انتظار العروض
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [me, load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const select = (offerId: string) => run(() => api(`/rfqs/${id}/select`, { body: { offerId } }));

  const pay = () =>
    run(async () => {
      const res = await api<{ redirectUrl: string }>(`/rfqs/${id}/checkout`, { body: {} });
      // الدفع يتم في صفحة البوابة نفسها؛ بيانات البطاقة لا تمر على المنصة
      router.push(res.redirectUrl);
    });

  const answer = (value: 'YES' | 'NO') =>
    run(() => api(`/rfqs/${id}/sale-answer`, { body: { answer: value } }));

  if (!rfq) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        {error ? (
          <p className="error-box">{error}</p>
        ) : (
          <p className="text-ink-muted">جارٍ التحميل…</p>
        )}
      </div>
    );
  }

  const carLabel = `${rfq.car.make} ${rfq.car.model} ${rfq.car.year}`;
  const selected = rfq.offers.find((o) => o.id === rfq.selectedOfferId);
  const canChoose = rfq.status === 'OFFERS_RECEIVED' || rfq.status === 'OFFER_SELECTED';
  const cheapest = rfq.offers.filter((o) => !o.expired)[0]?.id;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">{carLabel}</h1>
          <p className="text-ink-muted">
            <bdi className="w-num">{rfq.code}</bdi> · {rfq.city}
          </p>
        </div>
        <StatusBadge status={rfq.status} />
      </header>

      {error && <p className="error-box">{error}</p>}

      <section className="w-card p-5">
        <h2 className="font-bold">القطع المطلوبة</h2>
        <ul className="mt-3 grid gap-2">
          {rfq.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 text-sm">
              <span>
                {i.description} <span className="text-ink-muted">({i.category})</span>
              </span>
              <span className="w-num text-ink-muted">×{i.quantity}</span>
            </li>
          ))}
        </ul>
      </section>

      {rfq.status === 'OPEN' && (
        <RequestProgress
          partName={rfq.items[0]?.description ?? ''}
          carLabel={carLabel}
          city={rfq.city}
          offersCount={rfq.offers.length}
        />
      )}

      {rfq.supplier && (
        <section className="w-card animate-pop border-2 border-accent p-5">
          <h2 className="text-lg font-bold">بيانات المحل</h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-ink-muted">المحل</dt>
              <dd className="font-bold">{rfq.supplier.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">الجوال</dt>
              <dd className="w-num font-bold" dir="ltr">
                <a href={`tel:${rfq.supplier.phone}`}>{rfq.supplier.phone}</a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">المدينة</dt>
              <dd>{rfq.supplier.city}</dd>
            </div>
            {rfq.supplier.address && (
              <div>
                <dt className="text-sm text-ink-muted">العنوان</dt>
                <dd>{rfq.supplier.address}</dd>
              </div>
            )}
          </dl>
          {rfq.supplier.location && (
            <a
              className="w-btn w-btn--ghost mt-4"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://www.google.com/maps?q=${rfq.supplier.location.lat},${rfq.supplier.location.lng}`}
            >
              الموقع على الخريطة
            </a>
          )}
          {rfq.status === 'PAID' && (
            <div className="mt-6 rounded-lg bg-surface-sunken p-4">
              <p className="font-semibold">هل اشتريت القطعة من المحل؟</p>
              <div className="mt-3 flex gap-2">
                <button
                  className="w-btn w-btn--primary w-btn--sm"
                  disabled={busy}
                  onClick={() => answer('YES')}
                >
                  نعم، اشتريت
                </button>
                <button
                  className="w-btn w-btn--ghost w-btn--sm"
                  disabled={busy}
                  onClick={() => answer('NO')}
                >
                  لا، لم أشترِ
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {rfq.offers.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold">العروض ({rfq.offers.length})</h2>
          <QuoteList className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rfq.offers.map((o) => {
              const isSelected = o.id === rfq.selectedOfferId;
              return (
                <QuoteCard
                  key={o.id}
                  code={o.code}
                  totalHalalas={o.total}
                  condition={conditionsSummary(o.lines.map((l) => l.condition))}
                  delivery={deliveryLabel(o.deliveryAvailable, o.deliveryDays)}
                  warranty={warrantyLabel(o.warrantyMonths)}
                  best={o.id === cheapest}
                  expired={o.expired}
                  supplierName={o.status === 'UNLOCKED' ? rfq.supplier?.name : undefined}
                  action={
                    canChoose && !o.expired ? (
                      isSelected ? (
                        <button
                          className="w-btn w-btn--primary w-btn--sm q-quote__action"
                          disabled={busy}
                          onClick={pay}
                        >
                          ادفع {formatSar(o.openFee)} وافتح العرض
                        </button>
                      ) : (
                        <button
                          className="w-btn w-btn--ghost w-btn--sm q-quote__action"
                          disabled={busy}
                          onClick={() => select(o.id)}
                        >
                          اختر هذا العرض
                        </button>
                      )
                    ) : undefined
                  }
                />
              );
            })}
          </QuoteList>
          {selected && canChoose && (
            <p className="mt-4 text-sm text-ink-muted">
              رسوم فتح العرض {formatSar(selected.openFee)}. بعد الدفع تظهر لك بيانات المحل وموقعه.
              السعر المعروض شامل الضريبة.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
