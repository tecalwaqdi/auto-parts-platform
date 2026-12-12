'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorMessage, session } from '@/lib/api';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ token: string }>('/auth/admin/login', {
        body: { email, password },
        auth: false,
      });
      session.set(res.token);
      router.replace('/admin');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="px-4">
      <form className="w-card mx-auto mt-12 grid max-w-md gap-4 p-6" onSubmit={submit}>
        <h1 className="font-display text-2xl font-bold">دخول فريق الإدارة</h1>
        <label className="field">
          <span>البريد الإلكتروني</span>
          <input
            className="input"
            dir="ltr"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>كلمة المرور</span>
          <input
            className="input"
            dir="ltr"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <p className="error-box">{error}</p>}
        <button className="w-btn w-btn--primary" disabled={busy}>
          دخول
        </button>
      </form>
    </div>
  );
}
