import type { Metadata } from 'next';

/** روابط المورد تحمل رمزًا خاصًا: لا فهرسة ولا تمرير للرابط عبر Referer */
export const metadata: Metadata = {
  title: 'قدّم عرضك',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function SupplierLinkLayout({ children }: { children: React.ReactNode }) {
  return children;
}
