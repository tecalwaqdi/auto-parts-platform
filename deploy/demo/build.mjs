/**
 * يحزم ملفات النسخة التجريبية (apps/web/out) داخل سكربت Worker واحد.
 * بلا رفع ملفات منفصلة، فيكفي النشر برفع السكربت فقط.
 * الاستخدام: NEXT_PUBLIC_DEMO=1 pnpm --filter @app/web build && node deploy/demo/build.mjs
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../apps/web/out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const TEXT = new Set(['.html', '.txt', '.js', '.css', '.json', '.svg']);

const files = {};
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const ext = extname(name);
      const buf = readFileSync(p);
      files['/' + relative(root, p).split('\\').join('/')] = {
        t: TYPES[ext] ?? 'application/octet-stream',
        ...(TEXT.has(ext) ? { s: buf.toString('utf8') } : { b: buf.toString('base64') }),
      };
    }
  }
})(root);

mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist/assets.js'), `export default ${JSON.stringify(files)};\n`);
console.log(`packed ${Object.keys(files).length} files`);
