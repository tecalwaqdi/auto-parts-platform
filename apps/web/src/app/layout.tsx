import type { Metadata, Viewport } from 'next';
import { DemoBanner } from '@/components/DemoBanner';
import { SiteHeader } from '@/components/SiteHeader';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: { default: 'قطعة | اطلب قطعة غيار والمحلات تتنافس عليك', template: '%s | قطعة' },
  description:
    'منصة وساطة قطع غيار السيارات: اكتب سيارتك والقطعة، وتصلك عروض محلات قطع الغيار في مدينتك لتقارن وتختار.',
};

export const viewport: Viewport = {
  themeColor: '#1B2F52',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="light">
      <body className="w-root bg-bg text-ink min-h-screen">
        <DemoBanner />
        <SiteHeader />
        <main>{children}</main>
        <footer className="mt-16 border-t border-line py-8 text-center text-sm text-ink-muted">
          قطعة · منصة وساطة قطع غيار السيارات
        </footer>
      </body>
    </html>
  );
}
