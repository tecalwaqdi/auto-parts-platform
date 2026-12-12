/**
 * عميل الواجهة للخادم. كل الطلبات تمر من هنا حتى تكون معالجة الأخطاء والتوكن في مكان واحد.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/** نسخة العرض التجريبية: خادم وهمي داخل المتصفح بدل الخادم الحقيقي */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO === '1';
/** المعرّف الذي تُبنى به صفحة تفاصيل الطلب في النسخة الثابتة */
export const DEMO_PARAM = '_';

const TOKEN_KEY = 'qitaa.token';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const session = {
  get(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(TOKEN_KEY);
  },
  set(token: string): void {
    window.localStorage.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    window.localStorage.removeItem(TOKEN_KEY);
  },
};

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  if (DEMO_MODE) {
    const { demoApi, DemoError } = await import('@/demo/backend');
    try {
      return (await demoApi(path, init, init.auth === false ? null : session.get())) as T;
    } catch (err) {
      if (err instanceof DemoError) {
        if (err.status === 401) session.clear();
        throw new ApiError(err.status, err.code, err.message, err.details);
      }
      throw err;
    }
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = init.auth === false ? null : session.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'تعذّر الاتصال بالخادم، تحقق من الإنترنت');
  }

  const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const body = (data ?? {}) as {
      code?: string;
      message?: string;
      details?: { path: string; message: string }[];
    };
    if (res.status === 401) session.clear();
    throw new ApiError(
      res.status,
      body.code ?? 'ERROR',
      body.message ?? 'حدث خطأ غير متوقع',
      body.details,
    );
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const first = err.details?.[0]?.message;
    return first ? `${err.message}: ${first}` : err.message;
  }
  return 'حدث خطأ غير متوقع';
}
