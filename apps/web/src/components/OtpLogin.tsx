'use client';

import { normalizeSaudiMobile } from '@app/shared';
import { useState } from 'react';
import { DEMO_LOGINS } from '@/demo/logins';
import { DEMO_MODE, api, errorMessage, session } from '@/lib/api';

interface Props {
  title: string;
  subtitle: string;
  onSuccess: (role: string) => void;
}

/** الدخول برقم الجوال ورمز تحقق يصل على واتساب */
export function OtpLogin({ title, subtitle, onSuccess }: Props) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!normalizeSaudiMobile(phone)) {
      setError('رقم الجوال غير صحيح، مثال: 05xxxxxxxx');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/otp/request', { body: { phone }, auth: false });
      setStep('code');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ token: string; user: { role: string } }>('/auth/otp/verify', {
        body: { phone, code },
        auth: false,
      });
      session.set(res.token);
      onSuccess(res.user.role);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-card mx-auto mt-12 max-w-md animate-rise p-6">
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      <p className="mt-1 text-ink-muted">{subtitle}</p>
      {step === 'phone' ? (
        <form className="mt-6 grid gap-4" onSubmit={requestCode}>
          <label className="field">
            <span>رقم الجوال</span>
            <input
              className="input w-num"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="05xxxxxxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>
          {error && <p className="error-box">{error}</p>}
          <button className="w-btn w-btn--primary" disabled={busy}>
            {busy ? 'جارٍ الإرسال…' : 'أرسل رمز التحقق'}
          </button>
        </form>
      ) : (
        <form className="mt-6 grid gap-4" onSubmit={verify}>
          <label className="field">
            <span>رمز التحقق المرسل على واتساب</span>
            <input
              className="input w-num text-center tracking-[0.5em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={6}
              pattern="\d{6}"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          {DEMO_MODE && (
            <p className="text-sm text-ink-muted">
              نسخة تجريبية: الرمز <bdi className="w-num">{DEMO_LOGINS.otp}</bdi>
            </p>
          )}
          {error && <p className="error-box">{error}</p>}
          <button className="w-btn w-btn--primary" disabled={busy || code.length !== 6}>
            {busy ? 'جارٍ التحقق…' : 'تحقق وادخل'}
          </button>
          <button
            type="button"
            className="text-sm text-ink-muted underline"
            onClick={() => {
              setStep('phone');
              setCode('');
            }}
          >
            تغيير الرقم
          </button>
        </form>
      )}
    </div>
  );
}
