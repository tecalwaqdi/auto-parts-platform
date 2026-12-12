'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatSar } from '@/components/brand';
import { api, errorMessage } from '@/lib/api';
import { CONDITION_LABEL } from '@/lib/labels';
import type { InboxRfq } from '@/lib/types';
import { useAuth } from '@/lib/use-auth';
import type { PartCondition } from '@app/shared';

interface LineDraft {
  available: boolean;
  condition: PartCondition;
  quantity: number;
  priceSar: string;
}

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

function OfferForm({ rfq, onDone }: { rfq: InboxRfq; onDone: (msg: string) => void }) {
  const [lines, setLines] = useState<LineDraft[]>(
    rfq.items.map((i) => ({
      available: true,
      condition: 'ORIGINAL',
      quantity: i.quantity,
      priceSar: '',
    })),
  );
  const [delivery, setDelivery] = useState(false);
  const [deliverySar, setDeliverySar] = useState('0');
  const [deliveryDays, setDeliveryDays] = useState('1');
  const [warranty, setWarranty] = useState('0');
  const [vat, setVat] = useState(true);
  const [validity, setValidity] = useState('48');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toHalalas = (sar: string) => Math.round(Number(sar) * 100);
  // معاينة فقط؛ الإجمالي المعتمد يحسبه الخادم
  const preview =
    lines.reduce(
      (sum, l, i) =>
        l.available
          ? sum + Math.min(l.quantity, rfq.items[i]!.quantity) * (toHalalas(l.priceSar) || 0)
          : sum,
      0,
    ) + (delivery ? toHalalas(deliverySar) || 0 : 0);

  const update = (idx: number, patch: Partial<LineDraft>) =>
    setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const offered = lines
      .map((l, i) => ({ l, item: rfq.items[i]! }))
      .filter(({ l }) => l.available)
      .map(({ l, item }) => ({
        rfqItemId: item.id,
        condition: l.condition,
        quantityAvailable: l.quantity,
        unitPrice: toHalalas(l.priceSar),
      }));
    if (offered.length === 0) {
      setError('حدد صنفًا متوفرًا واحدًا على الأقل، أو اعتذر عن الطلب');
      return;
    }
    if (offered.some((o) => !Number.isFinite(o.unitPrice) || o.unitPrice <= 0)) {
      setError('أدخل سعرًا صحيحًا لكل صنف متوفر');
      return;
    }
    setBusy(true);
    try {
      await api(`/supplier/rfqs/${rfq.rfqId}/offers`, {
        body: {
          lines: offered,
          deliveryAvailable: delivery,
          deliveryFee: delivery ? toHalalas(deliverySar) || 0 : 0,
          ...(delivery ? { deliveryDays: Number(deliveryDays) } : {}),
          warrantyMonths: Number(warranty),
          vatRegistered: vat,
          validityHours: Number(validity),
        },
      });
      onDone(`تم إرسال عرضك على الطلب ${rfq.code}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    try {
      await api(`/supplier/rfqs/${rfq.rfqId}/decline`, { body: { reason: 'غير متوفر' } });
      onDone(`تم الاعتذار عن الطلب ${rfq.code}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form className="w-card grid gap-4 p-5 animate-rise" onSubmit={submit}>
      <header>
        <p className="font-bold">
          {rfq.car} · {rfq.city}
        </p>
        <p className="text-sm text-ink-muted">
          <bdi className="w-num">{rfq.code}</bdi>
        </p>
      </header>
      {rfq.items.map((item, i) => {
        const l = lines[i]!;
        return (
          <fieldset key={item.id} className="grid gap-3 rounded-lg border border-line p-3">
            <legend className="px-1 text-sm font-semibold">
              {item.description} ({item.category}) ×{item.quantity}
            </legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={l.available}
                onChange={(e) => update(i, { available: e.target.checked })}
              />
              متوفرة
            </label>
            {l.available && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="field">
                  <span>نوع القطعة</span>
                  <select
                    className="input"
                    value={l.condition}
                    onChange={(e) => update(i, { condition: e.target.value as PartCondition })}
                  >
                    {(Object.keys(CONDITION_LABEL) as PartCondition[]).map((c) => (
                      <option key={c} value={c}>
                        {CONDITION_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>الكمية المتوفرة</span>
                  <input
                    className="input w-num"
                    type="number"
                    min={1}
                    max={item.quantity}
                    value={l.quantity}
                    onChange={(e) =>
                      update(i, { quantity: Math.max(1, Number(e.target.value) || 1) })
                    }
                  />
                </label>
                <label className="field">
                  <span>سعر الوحدة شامل الضريبة (ر.س)</span>
                  <input
                    className="input w-num"
                    inputMode="decimal"
                    value={l.priceSar}
                    onChange={(e) => update(i, { priceSar: e.target.value })}
                    required
                  />
                </label>
              </div>
            )}
          </fieldset>
        );
      })}
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={delivery}
            onChange={(e) => setDelivery(e.target.checked)}
          />
          يوجد توصيل
        </label>
        {delivery && (
          <>
            <label className="field">
              <span>تكلفة التوصيل (ر.س)</span>
              <input
                className="input w-num"
                inputMode="decimal"
                value={deliverySar}
                onChange={(e) => setDeliverySar(e.target.value)}
              />
            </label>
            <label className="field">
              <span>مدة التوصيل (أيام)</span>
              <input
                className="input w-num"
                type="number"
                min={0}
                max={60}
                value={deliveryDays}
                onChange={(e) => setDeliveryDays(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">
          <span>الضمان</span>
          <select className="input" value={warranty} onChange={(e) => setWarranty(e.target.value)}>
            <option value="0">بدون</option>
            <option value="1">شهر</option>
            <option value="3">3 أشهر</option>
            <option value="6">6 أشهر</option>
            <option value="12">سنة</option>
          </select>
        </label>
        <label className="field">
          <span>صلاحية العرض</span>
          <select className="input" value={validity} onChange={(e) => setValidity(e.target.value)}>
            <option value="24">24 ساعة</option>
            <option value="48">48 ساعة</option>
            <option value="72">72 ساعة</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={vat} onChange={(e) => setVat(e.target.checked)} />
          مسجل في ضريبة القيمة المضافة
        </label>
      </div>
      <p className="font-bold">
        الإجمالي التقريبي: <span className="w-num">{formatSar(preview)}</span>
      </p>
      {error && <p className="error-box">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="w-btn w-btn--primary" disabled={busy}>
          إرسال العرض
        </button>
        <button type="button" className="w-btn w-btn--ghost" disabled={busy} onClick={decline}>
          غير متوفر (اعتذار)
        </button>
      </div>
    </form>
  );
}
