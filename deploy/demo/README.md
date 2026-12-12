# نسخة العرض التجريبية (Cloudflare Workers)

نسخة ثابتة من الواجهة بخادم وهمي يعمل داخل المتصفح (`apps/web/src/demo/backend.ts`)،
تحفظ بيانات كل زائر في متصفحه فقط. لا رسائل واتساب ولا دفع حقيقي ولا قاعدة بيانات.

```bash
NEXT_PUBLIC_DEMO=1 pnpm --filter @app/web build   # يبني apps/web/out
node deploy/demo/build.mjs                        # يحزم الملفات داخل سكربت Worker
cd deploy/demo && npx wrangler deploy             # ينشر qitaa-demo على workers.dev
```

بيانات الدخول التجريبية تظهر في الشريط أعلى الموقع (`apps/web/src/demo/logins.ts`).
البناء العادي (بدون `NEXT_PUBLIC_DEMO`) لا يتأثر ولا يحمّل الخادم الوهمي.
