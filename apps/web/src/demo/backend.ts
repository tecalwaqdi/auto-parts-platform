/**
 * خادم تجريبي يعمل داخل المتصفح — يُستخدم فقط في نسخة العرض (NEXT_PUBLIC_DEMO=1).
 * يحاكي مسارات /api/v1 بنفس أشكال الردود، ويحفظ البيانات في localStorage لكل زائر،
 * ويعيد استخدام منطق الأعمال المشترك من @app/shared (التحقق، الإجماليات، رسوم الفتح، حجب الأرقام).
 * لا يتصل بأي خادم ولا يرسل رسائل ولا يأخذ أي دفعة.
 */
import {
  DEFAULT_PLATFORM_SETTINGS,
  adminLoginSchema,
  computeOfferTotals,
  computeOpenFee,
  createRfqSchema,
  formatOfferCode,
  formatRfqCode,
  platformSettingsSchema,
  redactContactInfo,
  requestOtpSchema,
  submitOfferSchema,
  updateIntegrationSchema,
  verifyOtpSchema,
  type IntegrationView,
  type PlatformSettings,
  type RfqStatus,
} from '@app/shared';
import catalog from './catalog.json';
import integrationsSeed from './integrations.json';
import { DEMO_LOGINS, DEMO_STORE_KEY } from './logins';

const STORE_KEY = DEMO_STORE_KEY;
const ADMIN_ROLES = ['SYSTEM_ADMIN', 'OPERATIONS', 'FINANCE', 'SUPPORT', 'CATALOG', 'VIEWER'];

interface DemoUser {
  id: string;
  role: string;
  phone: string | null;
  email: string | null;
  name: string;
  supplierId: string | null;
}
interface DemoSupplier {
  id: string;
  name: string;
  phone: string;
  cityId: string;
  address: string;
  location: { lat: number; lng: number };
}
interface DemoItem {
  id: string;
  categoryId: string;
  description: string;
  quantity: number;
  partNumber: string | null;
}
interface DemoLine {
  rfqItemId: string;
  condition: 'ORIGINAL' | 'AFTERMARKET' | 'USED';
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  note: string | null;
}
interface DemoOffer {
  id: string;
  seq: number;
  supplierId: string;
  status: string;
  itemsTotal: number;
  deliveryAvailable: boolean;
  deliveryFee: number;
  deliveryDays: number | null;
  total: number;
  warrantyMonths: number;
  vatRegistered: boolean;
  validUntil: string;
  note: string | null;
  lines: DemoLine[];
  createdAt: string;
}
interface DemoRfq {
  id: string;
  seq: number;
  customerId: string;
  status: RfqStatus;
  cityId: string;
  makeId: string;
  modelId: string;
  year: number;
  vin: string | null;
  notes: string | null;
  items: DemoItem[];
  offers: DemoOffer[];
  declinedBy: string[];
  selectedOfferId: string | null;
  createdAt: string;
  expiresAt: string;
  /** وقت وصول العروض المحاكاة من المحلات الأخرى */
  autoOffersAt: string | null;
}
interface DemoPayment {
  id: string;
  rfqId: string;
  offerId: string;
  amount: number;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  confirmedAt: string | null;
}
interface DemoState {
  seqRfq: number;
  seqOffer: number;
  users: DemoUser[];
  suppliers: DemoSupplier[];
  rfqs: DemoRfq[];
  payments: DemoPayment[];
  settings: PlatformSettings;
  integrations: IntegrationView[];
}

const CITIES = [
  { id: 'c-riyadh', nameAr: 'الرياض' },
  { id: 'c-jeddah', nameAr: 'جدة' },
  { id: 'c-dammam', nameAr: 'الدمام' },
  { id: 'c-makkah', nameAr: 'مكة المكرمة' },
  { id: 'c-madinah', nameAr: 'المدينة المنورة' },
];

class DemoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

const notFound = (what: string) => new DemoError(404, 'NOT_FOUND', `${what} غير موجود`);
const conflict = (code: string, msg: string) => new DemoError(409, code, msg);

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const iso = (ms: number) => new Date(ms).toISOString();
const HOUR = 3_600_000;

function findMake(id: string) {
  return catalog.makes.find((m) => m.id === id);
}
function findModel(id: string) {
  for (const m of catalog.makes) {
    const md = m.models.find((x) => x.id === id);
    if (md) return md;
  }
  return undefined;
}
function modelByName(make: string, model: string) {
  const mk = catalog.makes.find((m) => m.nameAr === make)!;
  return { makeId: mk.id, modelId: mk.models.find((x) => x.nameAr === model)!.id };
}
function categoryByName(name: string) {
  return catalog.categories.find((c) => c.nameAr === name)!.id;
}
const cityName = (id: string) => CITIES.find((c) => c.id === id)?.nameAr ?? '';
const categoryName = (id: string) => catalog.categories.find((c) => c.id === id)?.nameAr ?? '';
const carLabel = (r: DemoRfq) =>
  `${findMake(r.makeId)?.nameAr ?? ''} ${findModel(r.modelId)?.nameAr ?? ''} ${r.year}`;

/* ---------------------------- البيانات الأولية ---------------------------- */

function makeOffer(
  st: DemoState,
  rfq: DemoRfq,
  supplierId: string,
  prices: { condition: DemoLine['condition']; unitSar: number }[],
  opts: {
    deliverySar?: number;
    deliveryDays?: number;
    warranty?: number;
    validityHours?: number;
    note?: string;
    createdAt?: number;
  } = {},
): DemoOffer {
  const lines = rfq.items.map((item, i) => {
    const p = prices[i] ?? prices[0]!;
    return {
      quantityAvailable: item.quantity,
      quantityRequested: item.quantity,
      unitPrice: p.unitSar * 100,
      condition: p.condition,
      rfqItemId: item.id,
    };
  });
  const deliveryFee = (opts.deliverySar ?? 0) * 100;
  const totals = computeOfferTotals(lines, deliveryFee);
  const created = opts.createdAt ?? Date.now();
  return {
    id: uid('off'),
    seq: ++st.seqOffer,
    supplierId,
    status: 'SUBMITTED',
    itemsTotal: totals.itemsTotal,
    deliveryAvailable: opts.deliverySar !== undefined,
    deliveryFee,
    deliveryDays: opts.deliverySar !== undefined ? (opts.deliveryDays ?? 1) : null,
    total: totals.total,
    warrantyMonths: opts.warranty ?? 0,
    vatRegistered: true,
    validUntil: iso(created + (opts.validityHours ?? 48) * HOUR),
    note: opts.note ?? null,
    lines: lines.map((l, i) => ({
      rfqItemId: l.rfqItemId,
      condition: l.condition,
      quantity: totals.lines[i]!.quantity,
      unitPrice: l.unitPrice,
      lineTotal: totals.lines[i]!.lineTotal,
      note: null,
    })),
    createdAt: iso(created),
  };
}

function seed(): DemoState {
  const now = Date.now();
  const st: DemoState = {
    seqRfq: 24050,
    seqOffer: 1030,
    users: [
      {
        id: 'u-customer',
        role: 'CUSTOMER',
        phone: '+966500000001',
        email: null,
        name: 'عميل تجريبي',
        supplierId: null,
      },
      {
        id: 'u-supplier',
        role: 'SUPPLIER',
        phone: '+966500000002',
        email: null,
        name: 'محل النخبة',
        supplierId: 's-nokhba',
      },
      {
        id: 'u-admin',
        role: 'SYSTEM_ADMIN',
        phone: null,
        email: DEMO_LOGINS.adminEmail,
        name: 'مدير النظام',
        supplierId: null,
      },
      {
        id: 'u-other',
        role: 'CUSTOMER',
        phone: '+966500000009',
        email: null,
        name: 'عميل آخر',
        supplierId: null,
      },
    ],
    suppliers: [
      {
        id: 's-nokhba',
        name: 'محل النخبة لقطع الغيار',
        phone: '+966500000002',
        cityId: 'c-riyadh',
        address: 'حي السلي، شارع الصناعية',
        location: { lat: 24.6006, lng: 46.8325 },
      },
      {
        id: 's-jazeera',
        name: 'مؤسسة الجزيرة لقطع الغيار',
        phone: '+966511111111',
        cityId: 'c-riyadh',
        address: 'حي العزيزية، طريق الخرج',
        location: { lat: 24.5853, lng: 46.7681 },
      },
      {
        id: 's-sahm',
        name: 'قطع غيار السهم',
        phone: '+966522222222',
        cityId: 'c-riyadh',
        address: 'الصناعية الجديدة',
        location: { lat: 24.6271, lng: 46.7958 },
      },
      {
        id: 's-waha',
        name: 'تشليح الواحة',
        phone: '+966533333333',
        cityId: 'c-riyadh',
        address: 'تشاليح طريق الخرج',
        location: { lat: 24.5302, lng: 46.8601 },
      },
    ],
    rfqs: [],
    payments: [],
    settings: structuredClone(DEFAULT_PLATFORM_SETTINGS),
    integrations: structuredClone(integrationsSeed as unknown as IntegrationView[]),
  };

  const newRfq = (
    customerId: string,
    status: RfqStatus,
    car: [string, string, number],
    items: [string, string, number][],
    createdAgoH: number,
  ): DemoRfq => {
    const { makeId, modelId } = modelByName(car[0], car[1]);
    const created = now - createdAgoH * HOUR;
    const rfq: DemoRfq = {
      id: uid('rfq'),
      seq: ++st.seqRfq,
      customerId,
      status,
      cityId: 'c-riyadh',
      makeId,
      modelId,
      year: car[2],
      vin: null,
      notes: null,
      items: items.map(([cat, description, quantity]) => ({
        id: uid('itm'),
        categoryId: categoryByName(cat),
        description,
        quantity,
        partNumber: null,
      })),
      offers: [],
      declinedBy: [],
      selectedOfferId: null,
      createdAt: iso(created),
      expiresAt: iso(created + st.settings.rfqOpenHours * HOUR),
      autoOffersAt: null,
    };
    st.rfqs.push(rfq);
    return rfq;
  };

  // 1) طلب مكتمل ومدفوع: بيانات المحل ظاهرة
  const done = newRfq(
    'u-customer',
    'COMPLETED',
    ['هيونداي', 'إلنترا', 2020],
    [['الكهرباء والبطارية', 'بطارية 70 أمبير', 1]],
    120,
  );
  const doneOffer = makeOffer(st, done, 's-jazeera', [{ condition: 'ORIGINAL', unitSar: 380 }], {
    deliverySar: 20,
    warranty: 12,
    createdAt: now - 118 * HOUR,
    validityHours: 72,
  });
  doneOffer.status = 'UNLOCKED';
  done.offers.push(doneOffer);
  done.selectedOfferId = doneOffer.id;
  st.payments.push({
    id: uid('pay'),
    rfqId: done.id,
    offerId: doneOffer.id,
    amount: computeOpenFee(st.settings.openFee, doneOffer),
    status: 'SUCCEEDED',
    confirmedAt: iso(now - 117 * HOUR),
  });

  // 2) طلب وصلته 3 عروض: جاهز للمقارنة والاختيار والدفع
  const live = newRfq(
    'u-customer',
    'OFFERS_RECEIVED',
    ['تويوتا', 'كامري', 2019],
    [
      ['الفرامل', 'فحمات أمامي', 1],
      ['الفلاتر والزيوت', 'فلتر زيت', 2],
    ],
    3,
  );
  live.offers.push(
    makeOffer(
      st,
      live,
      's-jazeera',
      [
        { condition: 'ORIGINAL', unitSar: 290 },
        { condition: 'ORIGINAL', unitSar: 35 },
      ],
      { deliverySar: 25, deliveryDays: 1, warranty: 6, createdAt: now - 2.5 * HOUR },
    ),
    makeOffer(
      st,
      live,
      's-sahm',
      [
        { condition: 'AFTERMARKET', unitSar: 160 },
        { condition: 'AFTERMARKET', unitSar: 18 },
      ],
      { warranty: 3, createdAt: now - 2 * HOUR, note: 'متوفر في المحل، ماركة يابانية' },
    ),
    makeOffer(
      st,
      live,
      's-waha',
      [
        { condition: 'USED', unitSar: 90 },
        { condition: 'AFTERMARKET', unitSar: 15 },
      ],
      { deliverySar: 15, deliveryDays: 2, createdAt: now - 1 * HOUR },
    ),
  );

  // 3) طلبات عملاء آخرين تصل لصندوق المورد التجريبي
  newRfq('u-other', 'OPEN', ['نيسان', 'باترول', 2018], [['نظام التعليق', 'مساعدات أمامي', 2]], 1);
  newRfq(
    'u-other',
    'OPEN',
    ['كيا', 'سبورتاج', 2021],
    [
      ['التبريد والرديتر', 'كمبروسر مكيف', 1],
      ['الفلاتر والزيوت', 'فلتر مكيف', 1],
    ],
    0.5,
  );
  // 4) حالات تحتاج تدخل الإدارة
  newRfq('u-other', 'OPEN', ['شفروليه', 'تاهو', 2016], [['ناقل الحركة', 'قير أوتوماتيك', 1]], 9);
  const disputed = newRfq(
    'u-other',
    'DISPUTED',
    ['فورد', 'إكسبلورر', 2017],
    [['الهيكل والصاج', 'صدام أمامي', 1]],
    50,
  );
  const dOffer = makeOffer(st, disputed, 's-sahm', [{ condition: 'USED', unitSar: 450 }], {
    createdAt: now - 49 * HOUR,
    validityHours: 72,
  });
  dOffer.status = 'UNLOCKED';
  disputed.offers.push(dOffer);
  disputed.selectedOfferId = dOffer.id;
  st.payments.push({
    id: uid('pay'),
    rfqId: disputed.id,
    offerId: dOffer.id,
    amount: computeOpenFee(st.settings.openFee, dOffer),
    status: 'SUCCEEDED',
    confirmedAt: iso(now - 48 * HOUR),
  });
  return st;
}

/* ------------------------------ التخزين ------------------------------ */

function load(): DemoState {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    /* بيانات تالفة: نعيد البذر */
  }
  const st = seed();
  save(st);
  return st;
}
function save(st: DemoState) {
  window.localStorage.setItem(STORE_KEY, JSON.stringify(st));
}

/* ------------------------- محاكاة المحلات الأخرى ------------------------- */

/** بعد إنشاء العميل طلبًا، تصل عروض من محلات أخرى خلال ثوانٍ */
function runSimulation(st: DemoState) {
  const now = Date.now();
  let changed = false;
  for (const rfq of st.rfqs) {
    if (rfq.autoOffersAt && Date.parse(rfq.autoOffersAt) <= now && rfq.status === 'OPEN') {
      const base = 80 + Math.round(Math.random() * 300);
      const pick = (f: number, c: DemoLine['condition']) => ({
        condition: c,
        unitSar: Math.max(10, Math.round(base * f)),
      });
      rfq.offers.push(
        makeOffer(
          st,
          rfq,
          's-jazeera',
          rfq.items.map(() => pick(1.4, 'ORIGINAL')),
          { deliverySar: 25, deliveryDays: 1, warranty: 6 },
        ),
        makeOffer(
          st,
          rfq,
          's-sahm',
          rfq.items.map(() => pick(0.9, 'AFTERMARKET')),
          { warranty: 3, note: 'متوفر الآن في المحل' },
        ),
        makeOffer(
          st,
          rfq,
          's-waha',
          rfq.items.map(() => pick(0.55, 'USED')),
          { deliverySar: 15, deliveryDays: 2 },
        ),
      );
      rfq.status = 'OFFERS_RECEIVED';
      rfq.autoOffersAt = null;
      changed = true;
    }
  }
  if (changed) save(st);
}

/* ------------------------------ الجلسة ------------------------------ */

function currentUser(st: DemoState, token: string | null): DemoUser {
  const id = token?.startsWith('demo.') ? token.slice(5) : null;
  const user = id ? st.users.find((u) => u.id === id) : undefined;
  if (!user) throw new DemoError(401, 'UNAUTHORIZED', 'سجّل الدخول أولًا');
  return user;
}
function requireRole(user: DemoUser, roles: string[]) {
  if (!roles.includes(user.role))
    throw new DemoError(403, 'FORBIDDEN', 'لا تملك صلاحية لهذا الإجراء');
}
function parse<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  body: unknown,
): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    throw new DemoError(
      400,
      'VALIDATION',
      'البيانات المرسلة غير صحيحة',
      r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    );
  }
  return r.data;
}

/* ------------------------------ الردود ------------------------------ */

function rfqForCustomer(st: DemoState, rfq: DemoRfq) {
  const now = Date.now();
  const visible = rfq.offers
    .filter((o) => ['SUBMITTED', 'SELECTED', 'UNLOCKED'].includes(o.status))
    .sort((a, b) => a.total - b.total);
  const unlocked =
    ['PAID', 'COMPLETED', 'NOT_SOLD', 'DISPUTED'].includes(rfq.status) && rfq.selectedOfferId;
  const sup = unlocked
    ? st.suppliers.find(
        (s) => s.id === rfq.offers.find((o) => o.id === rfq.selectedOfferId)?.supplierId,
      )
    : undefined;
  return {
    id: rfq.id,
    code: formatRfqCode(rfq.seq),
    status: rfq.status,
    car: {
      make: findMake(rfq.makeId)?.nameAr ?? '',
      model: findModel(rfq.modelId)?.nameAr ?? '',
      year: rfq.year,
      vin: rfq.vin,
    },
    city: cityName(rfq.cityId),
    notes: rfq.notes,
    expiresAt: rfq.expiresAt,
    items: rfq.items.map((i) => ({
      id: i.id,
      category: categoryName(i.categoryId),
      description: i.description,
      quantity: i.quantity,
      partNumber: i.partNumber,
    })),
    selectedOfferId: rfq.selectedOfferId,
    offers: visible.map((o) => ({
      id: o.id,
      code: formatOfferCode(o.seq),
      status: o.status,
      itemsTotal: o.itemsTotal,
      deliveryAvailable: o.deliveryAvailable,
      deliveryFee: o.deliveryFee,
      deliveryDays: o.deliveryDays,
      total: o.total,
      warrantyMonths: o.warrantyMonths,
      vatRegistered: o.vatRegistered,
      validUntil: o.validUntil,
      expired: Date.parse(o.validUntil) <= now,
      note: o.note,
      lines: o.lines,
      openFee: computeOpenFee(st.settings.openFee, o),
    })),
    supplier: sup
      ? {
          name: sup.name,
          phone: sup.phone,
          city: cityName(sup.cityId),
          address: sup.address,
          location: sup.location,
        }
      : null,
  };
}

function ownedRfq(st: DemoState, id: string, user: DemoUser) {
  const rfq = st.rfqs.find((r) => r.id === id);
  if (!rfq || rfq.customerId !== user.id) throw notFound('الطلب');
  return rfq;
}

/* ------------------------------ الموجّه ------------------------------ */

type Init = { method?: string; body?: unknown };

export async function demoApi(path: string, init: Init, token: string | null): Promise<unknown> {
  // تأخير بسيط ليشبه الشبكة الحقيقية
  await new Promise((r) => setTimeout(r, 150));
  const st = load();
  runSimulation(st);
  const method = (init.method ?? (init.body === undefined ? 'GET' : 'POST')).toUpperCase();
  const [pathname] = path.split('?');
  const seg = pathname!.split('/').filter(Boolean);
  const route = `${method} /${seg.join('/')}`;
  const m = (pattern: RegExp) => route.match(pattern);
  let match: RegExpMatchArray | null;

  /* --- الدخول --- */
  if (route === 'POST /auth/otp/request') {
    parse(requestOtpSchema, init.body);
    return { sent: true, expiresAt: iso(Date.now() + 5 * 60_000) };
  }
  if (route === 'POST /auth/otp/verify') {
    const body = parse(verifyOtpSchema, init.body);
    if (body.code !== DEMO_LOGINS.otp)
      throw new DemoError(
        400,
        'OTP_INVALID',
        `رمز التحقق غير صحيح (الرمز التجريبي ${DEMO_LOGINS.otp})`,
      );
    let user = st.users.find((u) => u.phone === body.phone);
    if (!user) {
      user = {
        id: uid('u'),
        role: 'CUSTOMER',
        phone: body.phone,
        email: null,
        name: 'عميل',
        supplierId: null,
      };
      st.users.push(user);
      save(st);
    }
    if (ADMIN_ROLES.includes(user.role))
      throw new DemoError(403, 'FORBIDDEN', 'حسابات الإدارة تدخل بالبريد');
    return { token: `demo.${user.id}`, user: { id: user.id, role: user.role, phone: user.phone } };
  }
  if (route === 'POST /auth/admin/login') {
    const body = parse(adminLoginSchema, init.body);
    const user = st.users.find((u) => u.email === body.email);
    if (!user || body.password !== DEMO_LOGINS.adminPassword)
      throw new DemoError(401, 'INVALID_CREDENTIALS', 'البريد أو كلمة المرور غير صحيحة');
    return { token: `demo.${user.id}`, user: { id: user.id, role: user.role, email: user.email } };
  }
  if (route === 'GET /auth/me') {
    const u = currentUser(st, token);
    return {
      id: u.id,
      role: u.role,
      phone: u.phone,
      email: u.email,
      name: u.name,
      supplierId: u.supplierId,
    };
  }

  /* --- البيانات المرجعية --- */
  if (route === 'GET /catalog/cities') return CITIES;
  if (route === 'GET /catalog/makes')
    return catalog.makes.map(({ id, nameAr }) => ({ id, nameAr }));
  if ((match = m(/^GET \/catalog\/makes\/([^/]+)\/models$/)))
    return findMake(match[1]!)?.models ?? [];
  if (route === 'GET /catalog/categories') return catalog.categories;

  const user = currentUser(st, token);

  /* --- العميل --- */
  if (route === 'POST /rfqs') {
    requireRole(user, ['CUSTOMER']);
    const body = parse(createRfqSchema, init.body);
    if (body.items.length > st.settings.maxItemsPerRfq)
      throw new DemoError(
        400,
        'TOO_MANY_ITEMS',
        `الحد الأقصى ${st.settings.maxItemsPerRfq} أصناف في الطلب`,
      );
    const now = Date.now();
    const rfq: DemoRfq = {
      id: uid('rfq'),
      seq: ++st.seqRfq,
      customerId: user.id,
      status: 'OPEN',
      cityId: body.cityId,
      makeId: body.makeId,
      modelId: body.modelId,
      year: body.year,
      vin: body.vin ?? null,
      notes: body.notes ?? null,
      items: body.items.map((i) => ({
        id: uid('itm'),
        categoryId: i.categoryId,
        description: i.description,
        quantity: i.quantity,
        partNumber: i.partNumber ?? null,
      })),
      offers: [],
      declinedBy: [],
      selectedOfferId: null,
      createdAt: iso(now),
      expiresAt: iso(now + st.settings.rfqOpenHours * HOUR),
      autoOffersAt: iso(now + 12_000),
    };
    st.rfqs.push(rfq);
    save(st);
    return {
      id: rfq.id,
      code: formatRfqCode(rfq.seq),
      status: rfq.status,
      matchedSuppliers: st.suppliers.length,
    };
  }
  if (route === 'GET /rfqs') {
    requireRole(user, ['CUSTOMER']);
    return st.rfqs
      .filter((r) => r.customerId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.id,
        code: formatRfqCode(r.seq),
        status: r.status,
        car: carLabel(r),
        city: cityName(r.cityId),
        itemsCount: r.items.length,
        offersCount: r.offers.length,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
      }));
  }
  if ((match = m(/^GET \/rfqs\/([^/]+)$/))) {
    requireRole(user, ['CUSTOMER']);
    return rfqForCustomer(st, ownedRfq(st, match[1]!, user));
  }
  if ((match = m(/^POST \/rfqs\/([^/]+)\/select$/))) {
    requireRole(user, ['CUSTOMER']);
    const rfq = ownedRfq(st, match[1]!, user);
    if (rfq.status !== 'OFFERS_RECEIVED' && rfq.status !== 'OFFER_SELECTED')
      throw conflict('INVALID_STATE', 'لا يمكن اختيار عرض في حالة الطلب الحالية');
    const offerId = (init.body as { offerId?: string })?.offerId;
    const offer = rfq.offers.find(
      (o) => o.id === offerId && ['SUBMITTED', 'SELECTED'].includes(o.status),
    );
    if (!offer) throw notFound('العرض');
    if (
      Date.parse(offer.validUntil) <=
      Date.now() + st.settings.minOfferValidityToPayMinutes * 60_000
    )
      throw conflict('OFFER_EXPIRING', 'صلاحية هذا العرض انتهت أو على وشك الانتهاء');
    for (const o of rfq.offers) if (o.status === 'SELECTED') o.status = 'SUBMITTED';
    offer.status = 'SELECTED';
    rfq.selectedOfferId = offer.id;
    rfq.status = 'OFFER_SELECTED';
    save(st);
    return {
      selectedOfferId: offer.id,
      holdUntil: iso(Date.now() + st.settings.selectionHoldMinutes * 60_000),
    };
  }
  if ((match = m(/^POST \/rfqs\/([^/]+)\/checkout$/))) {
    requireRole(user, ['CUSTOMER']);
    const rfq = ownedRfq(st, match[1]!, user);
    if (rfq.status !== 'OFFER_SELECTED' || !rfq.selectedOfferId)
      throw conflict('INVALID_STATE', 'اختر عرضًا أولًا');
    const offer = rfq.offers.find((o) => o.id === rfq.selectedOfferId)!;
    const payment: DemoPayment = {
      id: uid('pay'),
      rfqId: rfq.id,
      offerId: offer.id,
      amount: computeOpenFee(st.settings.openFee, offer),
      status: 'PENDING',
      confirmedAt: null,
    };
    st.payments.push(payment);
    save(st);
    return {
      paymentId: payment.id,
      amount: payment.amount,
      redirectUrl: `/pay/mock?ref=demo&payment=${payment.id}`,
    };
  }
  if ((match = m(/^POST \/payments\/([^/]+)\/mock-result$/))) {
    const payment = st.payments.find((p) => p.id === match![1]);
    if (!payment) throw notFound('الدفعة');
    const rfq = st.rfqs.find((r) => r.id === payment.rfqId)!;
    if (rfq.customerId !== user.id) throw notFound('الدفعة');
    const result = (init.body as { result?: string })?.result;
    if (payment.status === 'PENDING') {
      if (
        result === 'SUCCEEDED' &&
        rfq.status === 'OFFER_SELECTED' &&
        rfq.selectedOfferId === payment.offerId
      ) {
        payment.status = 'SUCCEEDED';
        payment.confirmedAt = iso(Date.now());
        rfq.status = 'PAID';
        const offer = rfq.offers.find((o) => o.id === payment.offerId)!;
        offer.status = 'UNLOCKED';
        for (const o of rfq.offers) if (o.status === 'SUBMITTED') o.status = 'REJECTED';
      } else {
        payment.status = 'FAILED';
      }
      save(st);
    }
    return { id: payment.id, status: payment.status, rfqId: rfq.id };
  }
  if ((match = m(/^POST \/rfqs\/([^/]+)\/sale-answer$/))) {
    requireRole(user, ['CUSTOMER']);
    const rfq = ownedRfq(st, match[1]!, user);
    if (rfq.status !== 'PAID') throw conflict('INVALID_STATE', 'لا يوجد سؤال تأكيد بيع لهذا الطلب');
    const answer = (init.body as { answer?: string })?.answer;
    // في النسخة التجريبية نعتبر أن المحل أجاب بنفس الجواب
    rfq.status = answer === 'YES' ? 'COMPLETED' : 'NOT_SOLD';
    save(st);
    return { status: rfq.status };
  }
  if ((match = m(/^POST \/rfqs\/([^/]+)\/cancel$/))) {
    requireRole(user, ['CUSTOMER']);
    const rfq = ownedRfq(st, match[1]!, user);
    if (!['DRAFT', 'OPEN', 'OFFERS_RECEIVED', 'OFFER_SELECTED'].includes(rfq.status))
      throw conflict('INVALID_STATE', 'لا يمكن إلغاء الطلب بعد الدفع');
    rfq.status = 'CANCELLED';
    save(st);
    return { status: 'CANCELLED' };
  }

  /* --- المورد --- */
  if (route === 'GET /supplier/rfqs') {
    requireRole(user, ['SUPPLIER']);
    return st.rfqs
      .filter(
        (r) =>
          (r.status === 'OPEN' || r.status === 'OFFERS_RECEIVED') &&
          r.customerId !== user.id &&
          !r.declinedBy.includes(user.supplierId!) &&
          !r.offers.some((o) => o.supplierId === user.supplierId),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        rfqId: r.id,
        code: formatRfqCode(r.seq),
        city: cityName(r.cityId),
        car: carLabel(r),
        expiresAt: r.expiresAt,
        items: r.items.map((i) => ({
          id: i.id,
          category: categoryName(i.categoryId),
          description: i.description,
          quantity: i.quantity,
        })),
      }));
  }
  if ((match = m(/^POST \/supplier\/rfqs\/([^/]+)\/offers$/))) {
    requireRole(user, ['SUPPLIER']);
    const rfq = st.rfqs.find((r) => r.id === match![1]);
    if (!rfq || !(rfq.status === 'OPEN' || rfq.status === 'OFFERS_RECEIVED'))
      throw notFound('الطلب');
    if (rfq.offers.some((o) => o.supplierId === user.supplierId))
      throw conflict('ALREADY_OFFERED', 'قدّمت عرضًا على هذا الطلب مسبقًا');
    const body = parse(submitOfferSchema, init.body);
    const lines = body.lines.map((l) => {
      const item = rfq.items.find((i) => i.id === l.rfqItemId);
      if (!item) throw new DemoError(400, 'VALIDATION', 'صنف غير موجود في الطلب');
      return { ...l, quantityRequested: item.quantity };
    });
    const totals = computeOfferTotals(lines, body.deliveryAvailable ? body.deliveryFee : 0);
    const note = body.note ? redactContactInfo(body.note).text : null;
    const offer: DemoOffer = {
      id: uid('off'),
      seq: ++st.seqOffer,
      supplierId: user.supplierId!,
      status: 'SUBMITTED',
      itemsTotal: totals.itemsTotal,
      deliveryAvailable: body.deliveryAvailable,
      deliveryFee: totals.deliveryFee,
      deliveryDays: body.deliveryAvailable ? (body.deliveryDays ?? null) : null,
      total: totals.total,
      warrantyMonths: body.warrantyMonths,
      vatRegistered: body.vatRegistered,
      validUntil: iso(Date.now() + body.validityHours * HOUR),
      note,
      lines: lines.map((l, i) => ({
        rfqItemId: l.rfqItemId,
        condition: l.condition,
        quantity: totals.lines[i]!.quantity,
        unitPrice: l.unitPrice,
        lineTotal: totals.lines[i]!.lineTotal,
        note: null,
      })),
      createdAt: iso(Date.now()),
    };
    rfq.offers.push(offer);
    if (rfq.status === 'OPEN') rfq.status = 'OFFERS_RECEIVED';
    save(st);
    return { id: offer.id, code: formatOfferCode(offer.seq), total: offer.total };
  }
  if ((match = m(/^POST \/supplier\/rfqs\/([^/]+)\/decline$/))) {
    requireRole(user, ['SUPPLIER']);
    const rfq = st.rfqs.find((r) => r.id === match![1]);
    if (!rfq) throw notFound('الطلب');
    rfq.declinedBy.push(user.supplierId!);
    save(st);
    return { declined: true };
  }

  /* --- الإدارة --- */
  if (route === 'GET /admin/overview') {
    requireRole(user, ADMIN_ROLES);
    const since = Date.now() - 30 * 24 * HOUR;
    const recent = st.rfqs.filter((r) => Date.parse(r.createdAt) >= since);
    const withOffers = recent.filter((r) => r.offers.length > 0).length;
    return {
      periodDays: 30,
      newRfqs: recent.length,
      offerRate: recent.length === 0 ? 0 : withOffers / recent.length,
      unlockedOffers: st.rfqs.flatMap((r) => r.offers).filter((o) => o.status === 'UNLOCKED')
        .length,
      feesCollected: st.payments
        .filter((p) => p.status === 'SUCCEEDED')
        .reduce((s, p) => s + p.amount, 0),
      completedSales: st.rfqs.filter((r) => r.status === 'COMPLETED').length,
      needsAttention: st.rfqs
        .filter(
          (r) =>
            r.status === 'DISPUTED' ||
            (r.status === 'OPEN' && Date.parse(r.createdAt) <= Date.now() - 6 * HOUR),
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((r) => ({
          id: r.id,
          code: formatRfqCode(r.seq),
          status: r.status,
          city: cityName(r.cityId),
          car: carLabel(r),
          items: r.items.length,
          offers: r.offers.length,
          createdAt: r.createdAt,
        })),
    };
  }
  if (route === 'GET /admin/settings') {
    requireRole(user, ['SYSTEM_ADMIN', 'FINANCE', 'OPERATIONS']);
    return st.settings;
  }
  if (route === 'PUT /admin/settings') {
    requireRole(user, ['SYSTEM_ADMIN']);
    const body = init.body as { settings?: unknown; reason?: string };
    if (!body?.reason || body.reason.trim().length < 5)
      throw new DemoError(400, 'VALIDATION', 'اذكر سبب التعديل (5 أحرف على الأقل)');
    st.settings = parse(platformSettingsSchema, body.settings);
    save(st);
    return st.settings;
  }
  if (route === 'GET /admin/integrations') {
    requireRole(user, ['SYSTEM_ADMIN']);
    return st.integrations;
  }
  if ((match = m(/^PUT \/admin\/integrations\/([^/]+)$/))) {
    requireRole(user, ['SYSTEM_ADMIN']);
    const item = st.integrations.find((i) => i.key === match![1]);
    if (!item) throw notFound('المزود');
    const body = parse(updateIntegrationSchema, init.body);
    if (body.enabled !== undefined) item.enabled = body.enabled;
    if (body.config) item.config = { ...item.config, ...body.config };
    for (const [k, v] of Object.entries(body.secrets ?? {})) {
      item.secrets[k] = v === null ? { set: false, hint: null } : { set: true, hint: v.slice(-4) };
    }
    item.missingRequired = item.fields
      .filter(
        (f) => f.required && (f.secret ? !item.secrets[f.key]?.set : !item.config[f.key]?.trim()),
      )
      .map((f) => f.key);
    item.updatedAt = iso(Date.now());
    save(st);
    return item;
  }

  throw new DemoError(404, 'NOT_FOUND', 'المسار غير متاح في النسخة التجريبية');
}

export { DemoError };
