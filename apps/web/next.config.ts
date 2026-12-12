import type { NextConfig } from 'next';

const demo = process.env.NEXT_PUBLIC_DEMO === '1';

async function headers() {
  return [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    },
  ];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // النسخة التجريبية (NEXT_PUBLIC_DEMO=1) ملفات ثابتة بلا خادم، والإنتاج خادم Node مستقل
  output: demo ? 'export' : 'standalone',
  // الترويسات لا تُطبَّق في النسخة الثابتة؛ يضعها ملف _headers في demo/cloudflare
  ...(demo ? {} : { headers }),
};

export default nextConfig;
