'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { OtpLogin } from '@/components/OtpLogin';

/** يقبل فقط مسارات داخلية لمنع التحويل لمواقع خارجية */
function safeNext(next: string | null, fallback: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <OtpLogin
      title="تسجيل الدخول"
      subtitle="أدخل رقم جوالك وسيصلك رمز تحقق على واتساب."
      onSuccess={(role) =>
        router.replace(
          safeNext(params.get('next'), role === 'SUPPLIER' ? '/supplier' : '/requests'),
        )
      }
    />
  );
}

export default function LoginPage() {
  return (
    <div className="px-4">
      <Suspense>
        <LoginInner />
      </Suspense>
    </div>
  );
}
