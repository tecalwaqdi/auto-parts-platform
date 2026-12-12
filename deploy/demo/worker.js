/**
 * نسخة العرض التجريبية لمنصة قطعة على Cloudflare Workers.
 * الملفات الثابتة مضمّنة في السكربت (dist/assets.js يولّده build.mjs).
 * صفحة تفاصيل الطلب مبنية مرة واحدة بالمعرّف "_"، فنوجّه كل /requests/<id> إليها.
 */
import FILES from './dist/assets.js';

const DETAIL = /^\/requests\/(?!_(?:[./]|$))([^/.]+)(\.html|\.txt|\/.*)?$/;
const decoded = new Map();

function lookup(pathname) {
  const candidates = pathname.endsWith('/')
    ? [`${pathname}index.html`, `${pathname.slice(0, -1)}.html`]
    : [pathname, `${pathname}.html`, `${pathname}/index.html`];
  for (const c of candidates) if (FILES[c]) return [c, FILES[c]];
  return null;
}

function body(key, file) {
  if (file.s !== undefined) return file.s;
  let bytes = decoded.get(key);
  if (!bytes) {
    bytes = Uint8Array.from(atob(file.b), (ch) => ch.charCodeAt(0));
    decoded.set(key, bytes);
  }
  return bytes;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);
    const m = pathname.match(DETAIL);
    if (m) pathname = `/requests/_${m[2] ?? ''}`;
    if (pathname !== '/' && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    if (pathname === '/') pathname = '/index.html';

    const hit = lookup(pathname);
    const [key, file] = hit ?? ['/404.html', FILES['/404.html']];
    const headers = new Headers({
      'Content-Type': file.t,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': key.startsWith('/_next/static/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    });
    return new Response(request.method === 'HEAD' ? null : body(key, file), {
      status: hit ? 200 : 404,
      headers,
    });
  },
};
