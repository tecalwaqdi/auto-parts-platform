'use client';

import type { IntegrationField, IntegrationView } from '@app/shared';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/use-auth';
import { AdminNav } from '../AdminNav';

/** ربط المزودين الخارجيين من لوحة الإدارة. الأسرار تُكتب فقط ولا تُعرض بعد الحفظ. */
export default function AdminIntegrationsPage() {
  const me = useAuth(['SYSTEM_ADMIN'], '/admin/login');
  const [items, setItems] = useState<IntegrationView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api<IntegrationView[]>('/admin/integrations')
      .then(setItems)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [me]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <AdminNav />
      <h1 className="font-display text-3xl font-bold">ربط المزودين الخارجيين</h1>
      <p className="mt-1 text-ink-muted">
        المفاتيح السرية تُحفظ مشفرة ولا تظهر بعد الحفظ، ويسري أي تغيير خلال ثوانٍ دون إعادة تشغيل.
      </p>
      {error && <p className="error-box mt-4">{error}</p>}
      <div className="mt-6 grid gap-6">
        {items?.map((item) => (
          <IntegrationCard
            key={item.key}
            item={item}
            onSaved={(next) =>
              setItems((list) => list?.map((i) => (i.key === next.key ? next : i)) ?? null)
            }
          />
        ))}
      </div>
    </div>
  );
}

function IntegrationCard({
  item,
  onSaved,
}: {
  item: IntegrationView;
  onSaved: (next: IntegrationView) => void;
}) {
  const [enabled, setEnabled] = useState(item.enabled);
  const [config, setConfig] = useState<Record<string, string>>(item.config);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const secretPatch: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(secrets)) if (v.trim()) secretPatch[k] = v.trim();
    for (const k of cleared) if (!(k in secretPatch)) secretPatch[k] = null;
    try {
      const next = await api<IntegrationView>(`/admin/integrations/${item.key}`, {
        method: 'PUT',
        body: { enabled, config, secrets: secretPatch, reason },
      });
      onSaved(next);
      setConfig(next.config);
      setSecrets({});
      setCleared(new Set());
      setReason('');
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const status = item.enabled
    ? { text: 'مفعّل', cls: 'bg-accent text-white' }
    : { text: 'غير مفعّل', cls: 'bg-surface-sunken text-ink-muted' };

  return (
    <form onSubmit={save} className="w-card grid gap-4 p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{item.label}</h2>
          <p className="text-sm text-ink-muted">{item.description}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.cls}`}>
          {status.text}
        </span>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {item.fields.map((f) =>
          f.secret ? (
            <SecretInput
              key={f.key}
              field={f}
              state={item.secrets[f.key]}
              value={secrets[f.key] ?? ''}
              cleared={cleared.has(f.key)}
              onChange={(v) => setSecrets((s) => ({ ...s, [f.key]: v }))}
              onClear={() => setCleared((c) => new Set(c).add(f.key))}
            />
          ) : (
            <PublicInput
              key={f.key}
              field={f}
              value={config[f.key] ?? ''}
              onChange={(v) => setConfig((c) => ({ ...c, [f.key]: v }))}
            />
          ),
        )}
      </div>

      {item.missingRequired.length > 0 && (
        <p className="text-sm text-ink-muted">
          حقول مطلوبة قبل التفعيل:{' '}
          {item.missingRequired
            .map((k) => item.fields.find((f) => f.key === k)?.label ?? k)
            .join('، ')}
        </p>
      )}

      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        تفعيل هذا المزود
      </label>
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
      {error && <p className="error-box">{error}</p>}
      <div className="flex items-center gap-3">
        <button className="w-btn w-btn--primary" disabled={busy}>
          {busy ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
        {saved && <span className="text-sm text-accent-text">تم الحفظ ✓</span>}
      </div>
    </form>
  );
}

function PublicInput({
  field,
  value,
  onChange,
}: {
  field: IntegrationField;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="field">
      <span>
        {field.label}
        {field.required && ' *'}
      </span>
      {field.options ? (
        <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">— اختر —</option>
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="input"
          dir="ltr"
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

function SecretInput({
  field,
  state,
  value,
  cleared,
  onChange,
  onClear,
}: {
  field: IntegrationField;
  state: { set: boolean; hint: string | null } | undefined;
  value: string;
  cleared: boolean;
  onChange: (v: string) => void;
  onClear: () => void;
}) {
  const saved = state?.set && !cleared;
  const placeholder = saved ? `محفوظ ${state?.hint ?? ''} — اكتب لاستبداله` : 'غير محفوظ';
  return (
    <label className={`field ${field.help === 'multiline' ? 'sm:col-span-2' : ''}`}>
      <span className="flex items-center justify-between gap-2">
        <span>
          {field.label}
          {field.required && ' *'} 🔒
        </span>
        {saved && (
          <button type="button" className="text-xs underline" onClick={onClear}>
            حذف القيمة
          </button>
        )}
      </span>
      {field.help === 'multiline' ? (
        <textarea
          className="input font-mono text-xs"
          dir="ltr"
          rows={4}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className="input"
          dir="ltr"
          type="password"
          value={value}
          placeholder={placeholder}
          autoComplete="new-password"
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {cleared && <small className="text-ink-muted">ستُحذف القيمة عند الحفظ</small>}
    </label>
  );
}
