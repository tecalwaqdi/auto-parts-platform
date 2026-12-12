'use client';

import {
  computeOpenFee,
  platformSettingsSchema,
  sarToHalalas,
  type PlatformSettings,
} from '@app/shared';
import { useEffect, useMemo, useState } from 'react';
import { formatSar } from '@/components/brand';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/use-auth';
import { AdminNav } from '../AdminNav';

/** مسودة النموذج: نصوص كما يكتبها المدير، وتُحوَّل لقيم الخادم عند الحفظ */
interface Draft {
  feeType: 'PERCENT' | 'FIXED';
  percent: string;
  base: 'ITEMS' | 'TOTAL';
  minSar: string;
  maxSar: string;
  fixedSar: string;
  rfqOpenHours: string;
  selectionHoldMinutes: string;
  minOfferValidityToPayMinutes: string;
  maxItemsPerRfq: string;
  askAfterHours: string;
  noReplyDays: string;
  noReplyDefault: 'COMPLETED' | 'NOT_SOLD';
}

const sar = (halalas: number) => String(halalas / 100);

function toDraft(s: PlatformSettings): Draft {
  const fee = s.openFee;
  return {
    feeType: fee.type,
    percent: fee.type === 'PERCENT' ? String(fee.basisPoints / 100) : '15',
    base: fee.type === 'PERCENT' ? fee.base : 'ITEMS',
    minSar: fee.type === 'PERCENT' && fee.min > 0 ? sar(fee.min) : '',
    maxSar: fee.type === 'PERCENT' && fee.max !== null ? sar(fee.max) : '',
    fixedSar: fee.type === 'FIXED' ? sar(fee.amount) : '15',
    rfqOpenHours: String(s.rfqOpenHours),
    selectionHoldMinutes: String(s.selectionHoldMinutes),
    minOfferValidityToPayMinutes: String(s.minOfferValidityToPayMinutes),
    maxItemsPerRfq: String(s.maxItemsPerRfq),
    askAfterHours: String(s.saleConfirmation.askAfterHours),
    noReplyDays: String(s.saleConfirmation.noReplyDays),
    noReplyDefault: s.saleConfirmation.noReplyDefault,
  };
}

function money(v: string): number {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? sarToHalalas(n) : Number.NaN;
}

function fromDraft(d: Draft, current: PlatformSettings) {
  const openFee =
    d.feeType === 'FIXED'
      ? { type: 'FIXED' as const, amount: money(d.fixedSar) }
      : {
          type: 'PERCENT' as const,
          basisPoints: Math.round(Number(d.percent.replace(',', '.')) * 100),
          base: d.base,
          min: d.minSar.trim() === '' ? 0 : money(d.minSar),
          max: d.maxSar.trim() === '' ? null : money(d.maxSar),
        };
  return platformSettingsSchema.safeParse({
    ...current,
    openFee,
    rfqOpenHours: Number(d.rfqOpenHours),
    selectionHoldMinutes: Number(d.selectionHoldMinutes),
    minOfferValidityToPayMinutes: Number(d.minOfferValidityToPayMinutes),
    maxItemsPerRfq: Number(d.maxItemsPerRfq),
    saleConfirmation: {
      askAfterHours: Number(d.askAfterHours),
      noReplyDays: Number(d.noReplyDays),
      noReplyDefault: d.noReplyDefault,
    },
  });
}

/** مثال توضيحي ثابت في الواجهة: عرض قطع بـ 600 ر.س وتوصيل 25 ر.س */
const SAMPLE = { itemsTotal: 60_000, total: 62_500 };

export default function AdminSettingsPage() {
  const me = useAuth(['SYSTEM_ADMIN', 'FINANCE', 'OPERATIONS'], '/admin/login');
  const canEdit = me?.role === 'SYSTEM_ADMIN';
  const [current, setCurrent] = useState<PlatformSettings | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!me) return;
    api<PlatformSettings>('/admin/settings')
      .then((s) => {
        setCurrent(s);
        setDraft(toDraft(s));
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [me]);

  const parsed = useMemo(
    () => (draft && current ? fromDraft(draft, current) : null),
    [draft, current],
  );
  const preview = parsed?.success ? computeOpenFee(parsed.data.openFee, SAMPLE) : null;

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setSaved(false);
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed) return;
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'تحقق من القيم');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await api<PlatformSettings>('/admin/settings', {
        method: 'PUT',
        body: { settings: parsed.data, reason },
      });
      setCurrent(next);
      setDraft(toDraft(next));
      setReason('');
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const num = (key: keyof Draft, label: string, hint?: string) => (
    <label className="field">
      <span>{label}</span>
      <input
        className="input w-num"
        inputMode="numeric"
        value={draft?.[key] ?? ''}
        onChange={(e) => set(key, e.target.value as never)}
        disabled={!canEdit}
      />
      {hint && <small className="text-ink-muted">{hint}</small>}
    </label>
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <AdminNav />
      <h1 className="font-display text-3xl font-bold">الرسوم والإعدادات</h1>
      <p className="mt-1 text-ink-muted">
        كل تعديل يُطبّق فورًا على العروض الجديدة ويُسجَّل في سجل التدقيق مع السبب.
        {!canEdit && ' التعديل متاح لمدير النظام فقط.'}
      </p>
      {error && <p className="error-box mt-4">{error}</p>}

      {draft && (
        <form onSubmit={save} className="mt-6 grid gap-6">
          <fieldset className="w-card grid gap-4 p-5" disabled={!canEdit}>
            <legend className="px-1 text-lg font-bold">رسوم فتح العرض (يدفعها العميل)</legend>
            <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="نوع الرسوم">
              {(
                [
                  ['PERCENT', 'نسبة مئوية %'],
                  ['FIXED', 'مبلغ ثابت بالريال'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="feeType"
                    checked={draft.feeType === value}
                    onChange={() => set('feeType', value)}
                  />
                  {label}
                </label>
              ))}
            </div>

            {draft.feeType === 'PERCENT' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field">
                  <span>النسبة %</span>
                  <input
                    className="input w-num"
                    inputMode="decimal"
                    value={draft.percent}
                    onChange={(e) => set('percent', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>تُحسب من</span>
                  <select
                    className="input"
                    value={draft.base}
                    onChange={(e) => set('base', e.target.value as Draft['base'])}
                  >
                    <option value="ITEMS">سعر القطع فقط</option>
                    <option value="TOTAL">إجمالي العرض مع التوصيل</option>
                  </select>
                </label>
                <label className="field">
                  <span>حد أدنى بالريال (اختياري)</span>
                  <input
                    className="input w-num"
                    inputMode="decimal"
                    value={draft.minSar}
                    onChange={(e) => set('minSar', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>حد أعلى بالريال (اختياري)</span>
                  <input
                    className="input w-num"
                    inputMode="decimal"
                    value={draft.maxSar}
                    onChange={(e) => set('maxSar', e.target.value)}
                  />
                </label>
              </div>
            ) : (
              <label className="field max-w-xs">
                <span>المبلغ بالريال</span>
                <input
                  className="input w-num"
                  inputMode="decimal"
                  value={draft.fixedSar}
                  onChange={(e) => set('fixedSar', e.target.value)}
                />
              </label>
            )}
            <p className="rounded-md bg-surface-sunken p-3 text-sm">
              مثال: عرض قطع بـ 600 ر.س وتوصيل 25 ر.س ← الرسوم{' '}
              <bdi className="w-num font-bold">{preview === null ? '—' : formatSar(preview)}</bdi>
            </p>
            <p className="text-sm text-ink-muted">لا توجد عمولة على المورد.</p>
          </fieldset>

          <fieldset className="w-card grid gap-4 p-5 sm:grid-cols-2" disabled={!canEdit}>
            <legend className="px-1 text-lg font-bold">الطلبات والعروض</legend>
            {num('rfqOpenHours', 'مدة استقبال العروض (ساعة)')}
            {num('maxItemsPerRfq', 'أقصى عدد قطع في الطلب')}
            {num('selectionHoldMinutes', 'مدة حجز العرض المختار حتى الدفع (دقيقة)')}
            {num('minOfferValidityToPayMinutes', 'أقل صلاحية متبقية للعرض للسماح بالدفع (دقيقة)')}
          </fieldset>

          <fieldset className="w-card grid gap-4 p-5 sm:grid-cols-2" disabled={!canEdit}>
            <legend className="px-1 text-lg font-bold">تأكيد البيع</legend>
            {num('askAfterHours', 'نسأل الطرفين بعد (ساعة)')}
            {num('noReplyDays', 'مهلة الرد (يوم)')}
            <label className="field">
              <span>إذا لم يرد أحد</span>
              <select
                className="input"
                value={draft.noReplyDefault}
                onChange={(e) => set('noReplyDefault', e.target.value as Draft['noReplyDefault'])}
              >
                <option value="COMPLETED">يُعتبر البيع مكتملًا</option>
                <option value="NOT_SOLD">يُعتبر لم يتم البيع</option>
              </select>
            </label>
          </fieldset>

          {canEdit && (
            <div className="w-card grid gap-3 p-5">
              <label className="field">
                <span>سبب التعديل (يُحفظ في سجل التدقيق)</span>
                <input
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  minLength={5}
                />
              </label>
              <div className="flex items-center gap-3">
                <button className="w-btn w-btn--primary" disabled={busy || !parsed?.success}>
                  {busy ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
                </button>
                {saved && <span className="text-sm text-accent-text">تم الحفظ ✓</span>}
                {parsed && !parsed.success && (
                  <span className="text-sm text-ink-muted">
                    {parsed.error.issues[0]?.message ?? 'تحقق من القيم'}
                  </span>
                )}
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
