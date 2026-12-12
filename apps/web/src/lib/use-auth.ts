'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, session } from './api';
import type { Me } from './types';

/**
 * يتأكد من تسجيل الدخول وبالدور الصحيح، وإلا يحوّل لصفحة الدخول المناسبة.
 * يعيد null أثناء التحقق.
 */
export function useAuth(roles: string[], loginPath = '/login'): Me | null {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const rolesKey = roles.join(',');

  useEffect(() => {
    let cancelled = false;
    const toLogin = () => router.replace(`${loginPath}?next=${encodeURIComponent(pathname)}`);
    if (!session.get()) {
      toLogin();
      return;
    }
    api<Me>('/auth/me')
      .then((user) => {
        if (cancelled) return;
        if (!rolesKey.split(',').includes(user.role)) {
          session.clear();
          toLogin();
          return;
        }
        setMe(user);
      })
      .catch(() => {
        if (!cancelled) toLogin();
      });
    return () => {
      cancelled = true;
    };
  }, [router, pathname, loginPath, rolesKey]);

  return me;
}
