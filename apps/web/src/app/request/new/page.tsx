'use client';

import { createRfqSchema } from '@app/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { CarModelOption, CategoryOption, Option } from '@/lib/types';
import { useAuth } from '@/lib/use-auth';

interface ItemDraft {
  key: number;
  categoryId: string;
  partNameId: string;
  description: string;
  quantity: number;
  partNumber: string;
}

const emptyItem = (key: number): ItemDraft => ({
  key,
  categoryId: '',
  partNameId: '',
  description: '',
  quantity: 1,
  partNumber: '',
});

export default function NewRequestPage() {
  const me = useAuth(['CUSTOMER']);
  const router = useRouter();

  const [cities, setCities] = useState<Option[]>([]);
  const [makes, setMakes] = useState<Option[]>([]);
  const [models, setModels] = useState<CarModelOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);

  const [cityId, setCityId] = useState('');
  const [makeId, setMakeId] = useState('');
  const [modelId, setModelId] = useState('');
  const [year, setYear] = useState('');
  const [vin, setVin] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ItemDraft[]>([emptyItem(1)]);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<Option[]>('/catalog/cities', { auth: false }),
      api<Option[]>('/catalog/makes', { auth: false }),
      api<CategoryOption[]>('/catalog/categories', { auth: false }),
    ])
      .then(([c, m, cat]) => {
        setCities(c);
        setMakes(m);
        setCategories(cat);
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  useEffect(() => {
    setModelId('');
    setYear('');
    setModels([]);
    if (!makeId) return;
    api<CarModelOption[]>(`/catalog/makes/${makeId}/models`, { auth: false })
      .then(setModels)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [makeId]);

  const years = useMemo(() => {
    const model = models.find((m) => m.id === modelId);
    if (!model) return [];
    const to = model.yearTo ?? new Date().getFullYear() + 1;
    return Array.from({ length: to - model.yearFrom + 1 }, (_, i) => to - i);
  }, [models, modelId]);

  function updateItem(key: number, patch: Partial<ItemDraft>) {
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      cityId,
      makeId,
      modelId,
      year: Number(year),
      ...(vin.trim() ? { vin: vin.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items: items.map((it) => ({
        categoryId: it.categoryId,
        ...(it.partNameId ? { partNameId: it.partNameId } : {}),
        description: it.description.trim(),
        quantity: it.quantity,
        ...(it.partNumber.trim() ? { partNumber: it.partNumber.trim() } : {}),
      })),
      acceptTerms,
    };
    // نفس مخطط التحقق الذي يستخدمه الخادم
    const parsed = createRfqSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'تحقق من البيانات');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ id: string }>('/rfqs', { body: payload });
      router.push(`/requests/${res.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (!me) return <p className="p-8 text-center text-ink-muted">جارٍ التحميل…</p>;

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
      <header>
        <h1 className="font-display text-3xl font-bold">طلب عرض سعر</h1>
        <p className="mt-1 text-ink-muted">
          طلبك يصل لمحلات قطع الغيار المناسبة في مدينتك، وتصلك عروضهم لتقارن بينها.
        </p>
      </header>

      <section className="w-card grid gap-4 p-5 animate-rise">
        <h2 className="text-lg font-bold">1. المدينة والسيارة</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>المدينة</span>
            <select
              className="input"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              required
            >
              <option value="">اختر المدينة</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameAr}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>الشركة المصنعة</span>
            <select
              className="input"
              value={makeId}
              onChange={(e) => setMakeId(e.target.value)}
              required
            >
              <option value="">اختر الشركة</option>
              {makes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nameAr}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>الموديل</span>
            <select
              className="input"
              value={modelId}
              onChange={(e) => {
                setModelId(e.target.value);
                setYear('');
              }}
              disabled={!makeId}
              required
            >
              <option value="">اختر الموديل</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nameAr}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>سنة الصنع</span>
            <select
              className="input w-num"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              disabled={!modelId}
              required
            >
              <option value="">اختر السنة</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>رقم الهيكل VIN (اختياري، يساعد على مطابقة القطعة)</span>
          <input
            className="input w-num"
            dir="ltr"
            maxLength={17}
            value={vin}
            onChange={(e) => setVin(e.target.value.toUpperCase())}
            placeholder="JTDBR32E720123456"
          />
        </label>
      </section>

      <section className="w-card grid gap-4 p-5 animate-rise">
        <h2 className="text-lg font-bold">2. القطع المطلوبة</h2>
        {items.map((it, idx) => {
          const category = categories.find((c) => c.id === it.categoryId);
          return (
            <fieldset key={it.key} className="grid gap-3 rounded-lg border border-line p-4">
              <legend className="px-1 text-sm font-semibold text-ink-muted">
                القطعة {idx + 1}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field">
                  <span>التصنيف</span>
                  <select
                    className="input"
                    value={it.categoryId}
                    onChange={(e) =>
                      updateItem(it.key, { categoryId: e.target.value, partNameId: '' })
                    }
                    required
                  >
                    <option value="">اختر التصنيف</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>القطعة</span>
                  <select
                    className="input"
                    value={it.partNameId}
                    disabled={!category}
                    onChange={(e) => {
                      const part = category?.partNames.find((p) => p.id === e.target.value);
                      updateItem(it.key, {
                        partNameId: e.target.value,
                        description: part ? part.nameAr : it.description,
                      });
                    }}
                  >
                    <option value="">أخرى (اكتبها بالأسفل)</option>
                    {category?.partNames.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameAr}
                        {p.synonyms.length ? ` (${p.synonyms.join('، ')})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <label className="field">
                  <span>الوصف</span>
                  <input
                    className="input"
                    value={it.description}
                    onChange={(e) => updateItem(it.key, { description: e.target.value })}
                    placeholder="مثال: فحمات أمامي"
                    required
                  />
                </label>
                <label className="field">
                  <span>الكمية</span>
                  <input
                    className="input w-num"
                    type="number"
                    min={1}
                    max={100}
                    value={it.quantity}
                    onChange={(e) =>
                      updateItem(it.key, { quantity: Math.max(1, Number(e.target.value) || 1) })
                    }
                  />
                </label>
              </div>
              <label className="field">
                <span>رقم القطعة (اختياري)</span>
                <input
                  className="input w-num"
                  dir="ltr"
                  value={it.partNumber}
                  onChange={(e) => updateItem(it.key, { partNumber: e.target.value })}
                />
              </label>
              {items.length > 1 && (
                <button
                  type="button"
                  className="justify-self-start text-sm text-danger underline"
                  onClick={() => setItems((list) => list.filter((x) => x.key !== it.key))}
                >
                  حذف القطعة
                </button>
              )}
            </fieldset>
          );
        })}
        <button
          type="button"
          className="w-btn w-btn--ghost justify-self-start"
          onClick={() =>
            setItems((list) => [...list, emptyItem(Math.max(...list.map((x) => x.key)) + 1)])
          }
        >
          + أضف قطعة أخرى
        </button>
      </section>

      <section className="w-card grid gap-4 p-5 animate-rise">
        <h2 className="text-lg font-bold">3. ملاحظات وإرسال</h2>
        <label className="field">
          <span>ملاحظات (اختياري)</span>
          <textarea
            className="input"
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <p className="rounded-md bg-warning-bg p-3 text-sm text-warning">
          معرفة الموديل والسنة لا تضمن مطابقة القطعة تمامًا. إدخال رقم الهيكل يساعد المحل على التأكد،
          والتأكد من المطابقة مسؤولية العميل والمورد.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
          />
          <span>أوافق على الشروط وعلى استقبال إشعارات الطلب على واتساب.</span>
        </label>
        {error && <p className="error-box">{error}</p>}
        <button className="w-btn w-btn--primary" disabled={busy}>
          {busy ? 'جارٍ الإرسال…' : 'أرسل الطلب'}
        </button>
      </section>
    </form>
  );
}
