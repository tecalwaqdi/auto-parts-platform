/**
 * النسخة الثابتة (output: export) تحتاج صفحة مبنية مسبقًا لهذا المسار الديناميكي.
 * نبني صفحة واحدة بالمعرّف "_" ويوجّه الخادم الثابت كل /requests/<id> إليها.
 */
export function generateStaticParams() {
  return process.env.NEXT_PUBLIC_DEMO === '1' ? [{ id: '_' }] : [];
}

export default function RequestLayout({ children }: { children: React.ReactNode }) {
  return children;
}
