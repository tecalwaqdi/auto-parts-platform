'use client';

import { useState } from 'react';
import { DEMO_MODE } from '@/lib/api';
import { DEMO_LOGINS, resetDemo } from '@/demo/logins';

/** شريط يظهر فقط في النسخة التجريبية: بيانات الدخول وزر إعادة البيانات */
export function DemoBanner() {
  const [open, setOpen] = useState(false);
  if (!DEMO_MODE) return null;
  return (
    <div className="border-b border-line bg-accent/15 text-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
        <p>
          <strong>نسخة تجريبية</strong> ببيانات وهمية: لا رسائل حقيقية ولا دفع حقيقي.
        </p>
        <button className="font-semibold underline" onClick={() => setOpen((v) => !v)}>
          {open ? 'إخفاء بيانات الدخول' : 'بيانات الدخول التجريبية'}
        </button>
      </div>
      {open && (
        <div className="mx-auto grid max-w-6xl gap-1 px-4 pb-3 sm:grid-cols-3">
          <p>
            العميل: <bdi className="w-num">{DEMO_LOGINS.customerPhone}</bdi> · الرمز{' '}
            <bdi className="w-num">{DEMO_LOGINS.otp}</bdi> ·{' '}
            <a className="underline" href="/login">
              دخول
            </a>
          </p>
          <p>
            المحل: <bdi className="w-num">{DEMO_LOGINS.supplierPhone}</bdi> · الرمز{' '}
            <bdi className="w-num">{DEMO_LOGINS.otp}</bdi> ·{' '}
            <a className="underline" href="/login?next=/supplier">
              دخول
            </a>
          </p>
          <p>
            الإدارة: <bdi dir="ltr">{DEMO_LOGINS.adminEmail}</bdi> /{' '}
            <bdi dir="ltr">{DEMO_LOGINS.adminPassword}</bdi> ·{' '}
            <a className="underline" href="/admin/login">
              دخول
            </a>
          </p>
          <p className="sm:col-span-3">
            <button
              className="underline"
              onClick={() => {
                resetDemo();
                window.location.href = '/';
              }}
            >
              إعادة البيانات التجريبية لحالتها الأولى
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
