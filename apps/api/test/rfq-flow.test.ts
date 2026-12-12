import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Fixtures,
  type TestContext,
  auth,
  createAdmin,
  loginWithOtp,
  resetDb,
  seedFixtures,
  startApp,
} from './helpers.js';

const CUSTOMER = '0500000001';
const OTHER_CUSTOMER = '0500000002';
const SUPPLIER_A = '0550000001';
const SUPPLIER_B = '0550000002';
const SUPPLIER_JEDDAH = '0550000003';

let ctx: TestContext;
let fx: Fixtures;
let adminToken: string;

beforeAll(async () => {
  ctx = await startApp();
});

afterAll(async () => {
  await ctx?.db.$disconnect();
  await ctx?.app.close();
});

beforeEach(async () => {
  await resetDb(ctx.db);
  fx = await seedFixtures(ctx.db);
  adminToken = await createAdmin(ctx);
});

async function addSupplier(phone: string, name: string, cityId: string, extra: object = {}) {
  const res = await ctx.http
    .post('/api/v1/admin/suppliers')
    .set(auth(adminToken))
    .send({ name, phone, baseCityId: cityId, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
}

async function createRfq(token: string, overrides: object = {}) {
  return ctx.http
    .post('/api/v1/rfqs')
    .set(auth(token))
    .send({
      cityId: fx.riyadh,
      makeId: fx.toyota,
      modelId: fx.camry,
      year: 2018,
      items: [
        {
          categoryId: fx.brakes,
          partNameId: fx.frontPads,
          description: 'فحمات أمامي',
          quantity: 1,
        },
        { categoryId: fx.brakes, description: 'قرص فرامل', quantity: 2 },
      ],
      acceptTerms: true,
      ...overrides,
    });
}

async function submitOffer(
  token: string,
  rfqId: string,
  prices: [number, number],
  extra: object = {},
) {
  const inbox = await ctx.http.get('/api/v1/supplier/rfqs').set(auth(token)).expect(200);
  const rfq = inbox.body.find((r: { rfqId: string }) => r.rfqId === rfqId);
  expect(rfq).toBeDefined();
  return ctx.http
    .post(`/api/v1/supplier/rfqs/${rfqId}/offers`)
    .set(auth(token))
    .send({
      lines: [
        {
          rfqItemId: rfq.items[0].id,
          condition: 'ORIGINAL',
          quantityAvailable: 1,
          unitPrice: prices[0],
        },
        {
          rfqItemId: rfq.items[1].id,
          condition: 'AFTERMARKET',
          quantityAvailable: 2,
          unitPrice: prices[1],
        },
      ],
      deliveryAvailable: true,
      deliveryFee: 2_500,
      deliveryDays: 1,
      warrantyMonths: 3,
      vatRegistered: true,
      validityHours: 48,
      ...extra,
    });
}

describe('auth', () => {
  it('rejects anonymous access and wrong roles', async () => {
    await ctx.http.get('/api/v1/rfqs').expect(401);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    await ctx.http.get('/api/v1/admin/suppliers').set(auth(customer)).expect(403);
    await ctx.http.get('/api/v1/supplier/rfqs').set(auth(customer)).expect(403);
  });

  it('rejects a wrong OTP and locks after too many attempts', async () => {
    await ctx.http.post('/api/v1/auth/otp/request').send({ phone: CUSTOMER }).expect(200);
    const real = ctx.otp.lastCodeFor('+966500000001')!;
    const wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      await ctx.http
        .post('/api/v1/auth/otp/verify')
        .send({ phone: CUSTOMER, code: wrong })
        .expect(400);
    }
    // حتى الرمز الصحيح يُرفض بعد استنفاد المحاولات
    await ctx.http
      .post('/api/v1/auth/otp/verify')
      .send({ phone: CUSTOMER, code: real })
      .expect(400);
  });

  it('limits OTP requests per phone', async () => {
    for (let i = 0; i < 3; i++) {
      await ctx.http.post('/api/v1/auth/otp/request').send({ phone: CUSTOMER }).expect(200);
    }
    await ctx.http.post('/api/v1/auth/otp/request').send({ phone: CUSTOMER }).expect(429);
  });

  it('logs a registered supplier in with the supplier role', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const token = await loginWithOtp(ctx, SUPPLIER_A);
    const me = await ctx.http.get('/api/v1/auth/me').set(auth(token)).expect(200);
    expect(me.body.role).toBe('SUPPLIER');
    expect(me.body.supplierId).toBeTruthy();
  });

  it('does not leak whether an admin account exists', async () => {
    const res = await ctx.http
      .post('/api/v1/auth/admin/login')
      .send({ email: 'nobody@test.local', password: 'whatever-123' })
      .expect(400);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('RFQ routing', () => {
  it('routes only to matching suppliers and only shows cities with suppliers', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh, { makeIds: [fx.toyota] });
    await addSupplier(SUPPLIER_B, 'قطع كيا', fx.riyadh, { makeIds: [fx.kia] });
    await addSupplier(SUPPLIER_JEDDAH, 'محل جدة', fx.jeddah);

    const cities = await ctx.http.get('/api/v1/catalog/cities').expect(200);
    expect(cities.body).toHaveLength(2);

    const customer = await loginWithOtp(ctx, CUSTOMER);
    const res = await createRfq(customer);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.code).toBe('R-00001');
    expect(res.body.dispatchedTo).toBe(1);

    const kiaSupplier = await loginWithOtp(ctx, SUPPLIER_B);
    const inbox = await ctx.http.get('/api/v1/supplier/rfqs').set(auth(kiaSupplier)).expect(200);
    expect(inbox.body).toHaveLength(0);
  });

  it('rejects inconsistent reference data', async () => {
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const wrongMake = await createRfq(customer, { makeId: fx.kia });
    expect(wrongMake.body.code).toBe('INVALID_MODEL');
    const wrongPart = await createRfq(customer, {
      items: [{ categoryId: fx.engine, partNameId: fx.frontPads, description: 'x y', quantity: 1 }],
    });
    expect(wrongPart.body.code).toBe('INVALID_PART');
  });

  it('keeps routing to suppliers with past sales (no debt ceiling)', async () => {
    const supplierId = await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const rfq = await ctx.db.rfq.create({
      data: {
        customerId: (await ctx.db.user.findFirstOrThrow({ where: { role: 'SYSTEM_ADMIN' } })).id,
        cityId: fx.riyadh,
        makeId: fx.toyota,
        modelId: fx.camry,
        year: 2018,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    await ctx.db.offer.create({
      data: {
        rfqId: rfq.id,
        supplierId,
        itemsTotal: 1_000,
        deliveryAvailable: false,
        deliveryFee: 0,
        total: 1_000,
        vatRegistered: false,
        validUntil: new Date(Date.now() + 3_600_000),
        status: 'UNLOCKED',
      },
    });

    const customer = await loginWithOtp(ctx, CUSTOMER);
    const res = await createRfq(customer);
    expect(res.body.dispatchedTo).toBe(1);
  });
});

describe('full journey: request → offers → pay → unlock → confirm sale', () => {
  it('hides supplier identity until payment and completes the sale', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh, {
      address: 'حي السلي',
      latitude: 24.6,
      longitude: 46.8,
    });
    await addSupplier(SUPPLIER_B, 'قطع الخليج', fx.riyadh);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const supplierA = await loginWithOtp(ctx, SUPPLIER_A);
    const supplierB = await loginWithOtp(ctx, SUPPLIER_B);

    const created = await createRfq(customer);
    const rfqId = created.body.id as string;
    expect(created.body.dispatchedTo).toBe(2);

    // عرض المورد A: 285 + 2×180 + 25 توصيل = 670 ر.س (مثال ملف المواصفات)
    const offerA = await submitOffer(supplierA, rfqId, [28_500, 18_000], {
      note: 'أصلي ياباني، كلمني 0551234567 أو wa.me/966551234567',
    });
    expect(offerA.status, JSON.stringify(offerA.body)).toBe(201);
    expect(offerA.body.total).toBe(67_000);
    expect(offerA.body.noteRedacted).toBe(true);

    const offerB = await submitOffer(supplierB, rfqId, [30_000, 20_000]);
    expect(offerB.status).toBe(201);

    // لا يمكن تقديم عرضين على نفس الطلب
    const items = await ctx.db.rfqItem.findMany({ where: { rfqId } });
    const dup = await ctx.http
      .post(`/api/v1/supplier/rfqs/${rfqId}/offers`)
      .set(auth(supplierA))
      .send({
        lines: [
          { rfqItemId: items[0]!.id, condition: 'USED', quantityAvailable: 1, unitPrice: 100 },
        ],
        deliveryAvailable: false,
        vatRegistered: false,
        validityHours: 24,
      });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('OFFER_EXISTS');
    // ومورد لم يصله الطلب لا يستطيع تقديم عرض عليه
    const outsider = await loginWithOtp(ctx, OTHER_CUSTOMER);
    await ctx.http
      .post(`/api/v1/supplier/rfqs/${rfqId}/offers`)
      .set(auth(outsider))
      .send({})
      .expect(403);

    const view = await ctx.http.get(`/api/v1/rfqs/${rfqId}`).set(auth(customer)).expect(200);
    expect(view.body.status).toBe('OFFERS_RECEIVED');
    expect(view.body.offers).toHaveLength(2);
    expect(view.body.offers[0].total).toBe(67_000); // الأرخص أولًا
    expect(view.body.supplier).toBeNull();
    const serialized = JSON.stringify(view.body);
    expect(serialized).not.toContain('محل الأمانة');
    expect(serialized).not.toContain('0551234567');
    expect(serialized).not.toContain('966551234567');

    // عميل آخر لا يرى الطلب
    await ctx.http.get(`/api/v1/rfqs/${rfqId}`).set(auth(outsider)).expect(404);

    // الدفع قبل اختيار عرض مرفوض
    await ctx.http.post(`/api/v1/rfqs/${rfqId}/checkout`).set(auth(customer)).expect(409);

    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offerA.body.id })
      .expect(200);

    const checkout = await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/checkout`)
      .set(auth(customer))
      .expect(200);
    // الافتراضي 15% من سعر القطع (645 ر.س) دون التوصيل
    expect(checkout.body.amount).toBe(9_675);
    const paymentId = checkout.body.paymentId as string;

    // صفحة "تم الدفع" وحدها لا تكشف شيئًا: البوابة ما زالت PENDING
    const pending = await ctx.http
      .get(`/api/v1/payments/${paymentId}`)
      .set(auth(customer))
      .expect(200);
    expect(pending.body.status).toBe('PENDING');
    const stillHidden = await ctx.http.get(`/api/v1/rfqs/${rfqId}`).set(auth(customer)).expect(200);
    expect(stillHidden.body.supplier).toBeNull();

    // إشعار بتوقيع مزوّر مرفوض
    const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const body = JSON.stringify({ providerRef: payment.providerRef });
    await ctx.http
      .post('/api/v1/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-signature', 'deadbeef')
      .send(body)
      .expect(400);

    // البوابة تؤكد الدفع؛ الإشعار يصل مرتين ويُعالج مرة واحدة
    ctx.payments.simulate(payment.providerRef!, 'SUCCEEDED');
    const signature = ctx.payments.sign(body);
    const first = await ctx.http
      .post('/api/v1/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-signature', signature)
      .send(body)
      .expect(200);
    expect(first.body.result).toBe('CONFIRMED');
    const second = await ctx.http
      .post('/api/v1/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-signature', signature)
      .send(body)
      .expect(200);
    expect(second.body.result).toBe('ALREADY_PROCESSED');
    expect(await ctx.db.saleConfirmation.count()).toBe(1);
    expect(await ctx.db.payment.count({ where: { status: 'SUCCEEDED' } })).toBe(1);

    const unlocked = await ctx.http.get(`/api/v1/rfqs/${rfqId}`).set(auth(customer)).expect(200);
    expect(unlocked.body.status).toBe('PAID');
    expect(unlocked.body.supplier).toMatchObject({
      name: 'محل الأمانة',
      phone: '+966550000001',
      address: 'حي السلي',
      location: { lat: 24.6, lng: 46.8 },
    });
    // العرض الآخر رُفض ولم يعد ظاهرًا
    expect(unlocked.body.offers).toHaveLength(1);

    // المورد B لا يستطيع الإجابة عن بيع ليس له
    await ctx.http
      .post(`/api/v1/supplier/rfqs/${rfqId}/sale-answer`)
      .set(auth(supplierB))
      .send({ answer: 'YES' })
      .expect(404);

    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/sale-answer`)
      .set(auth(customer))
      .send({ answer: 'YES' })
      .expect(200);
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/sale-answer`)
      .set(auth(customer))
      .send({ answer: 'NO' })
      .expect(409);
    const done = await ctx.http
      .post(`/api/v1/supplier/rfqs/${rfqId}/sale-answer`)
      .set(auth(supplierA))
      .send({ answer: 'YES' })
      .expect(200);
    expect(done.body.outcome).toBe('COMPLETED');

    const finalRfq = await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } });
    expect(finalRfq.status).toBe('COMPLETED');
    expect(await ctx.db.auditLog.count({ where: { action: 'OFFER_UNLOCKED' } })).toBe(1);
  });

  it('opens a dispute on conflicting answers and lets an admin resolve it', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const supplier = await loginWithOtp(ctx, SUPPLIER_A);
    const rfqId = (await createRfq(customer)).body.id as string;
    const offer = await submitOffer(supplier, rfqId, [10_000, 10_000]);
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offer.body.id })
      .expect(200);
    const { body } = await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/checkout`)
      .set(auth(customer))
      .expect(200);
    await ctx.http
      .post(`/api/v1/payments/${body.paymentId}/mock-result`)
      .set(auth(customer))
      .send({ result: 'SUCCEEDED' })
      .expect(200);

    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/sale-answer`)
      .set(auth(customer))
      .send({ answer: 'YES' })
      .expect(200);
    const res = await ctx.http
      .post(`/api/v1/supplier/rfqs/${rfqId}/sale-answer`)
      .set(auth(supplier))
      .send({ answer: 'NO' })
      .expect(200);
    expect(res.body.outcome).toBe('DISPUTE');
    expect((await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } })).status).toBe('DISPUTED');

    await ctx.http
      .post(`/api/v1/admin/rfqs/${rfqId}/dispute/resolve`)
      .set(auth(adminToken))
      .send({ outcome: 'COMPLETED', resolution: 'فاتورة الشراء مرفقة من العميل' })
      .expect(200);
    expect((await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } })).status).toBe('COMPLETED');
  });
});

describe('automation sweeps', () => {
  it('applies the no-reply rule after the deadline', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const supplier = await loginWithOtp(ctx, SUPPLIER_A);
    const rfqId = (await createRfq(customer)).body.id as string;
    const offer = await submitOffer(supplier, rfqId, [10_000, 10_000]);
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offer.body.id })
      .expect(200);
    const { body } = await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/checkout`)
      .set(auth(customer))
      .expect(200);
    await ctx.http
      .post(`/api/v1/payments/${body.paymentId}/mock-result`)
      .set(auth(customer))
      .send({ result: 'SUCCEEDED' })
      .expect(200);

    const before = await ctx.maintenance.sweep(new Date());
    expect(before.resolvedSales).toBe(0);
    const later = new Date(Date.now() + 10 * 86_400_000);
    const after = await ctx.maintenance.sweep(later);
    expect(after.resolvedSales).toBe(1);
    expect((await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } })).status).toBe('COMPLETED');
  });

  it('releases an unpaid selection and expires old requests', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const supplier = await loginWithOtp(ctx, SUPPLIER_A);
    const rfqId = (await createRfq(customer)).body.id as string;
    const offer = await submitOffer(supplier, rfqId, [10_000, 10_000]);
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offer.body.id })
      .expect(200);

    const r1 = await ctx.maintenance.sweep(new Date(Date.now() + 31 * 60_000));
    expect(r1.releasedSelections).toBe(1);
    const rfq = await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } });
    expect(rfq.status).toBe('OFFERS_RECEIVED');
    expect(rfq.selectedOfferId).toBeNull();

    const r2 = await ctx.maintenance.sweep(new Date(Date.now() + 4 * 86_400_000));
    expect(r2.expiredRfqs).toBe(1);
    expect((await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } })).status).toBe('EXPIRED');
  });

  it('refunds a payment that arrives after the selection was released', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة', fx.riyadh);
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const supplier = await loginWithOtp(ctx, SUPPLIER_A);
    const rfqId = (await createRfq(customer)).body.id as string;
    const offer = await submitOffer(supplier, rfqId, [10_000, 10_000]);
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offer.body.id })
      .expect(200);
    const { body } = await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/checkout`)
      .set(auth(customer))
      .expect(200);
    await ctx.http.post(`/api/v1/rfqs/${rfqId}/cancel`).set(auth(customer)).expect(200);

    const res = await ctx.http
      .post(`/api/v1/payments/${body.paymentId}/mock-result`)
      .set(auth(customer))
      .send({ result: 'SUCCEEDED' })
      .expect(200);
    expect(res.body.status).toBe('REFUNDED');
    expect(await ctx.db.saleConfirmation.count()).toBe(0);
  });
});

describe('settings and audit', () => {
  it('validates settings, requires a reason and writes an immutable audit log', async () => {
    await ctx.http
      .put('/api/v1/admin/settings')
      .set(auth(adminToken))
      .send({ settings: { openFee: { type: 'FIXED', amount: -1 } }, reason: 'تجربة القيم' })
      .expect(400);
    await ctx.http
      .put('/api/v1/admin/settings')
      .set(auth(adminToken))
      .send({ settings: { openFee: { type: 'FIXED', amount: 2_000 } } })
      .expect(400);
    const ok = await ctx.http
      .put('/api/v1/admin/settings')
      .set(auth(adminToken))
      .send({
        settings: { openFee: { type: 'FIXED', amount: 2_000 } },
        reason: 'اعتماد رسوم الإطلاق',
      })
      .expect(200);
    expect(ok.body.openFee.amount).toBe(2_000);
    const pct = await ctx.http
      .put('/api/v1/admin/settings')
      .set(auth(adminToken))
      .send({
        settings: { openFee: { type: 'PERCENT', basisPoints: 1_000, base: 'TOTAL' } },
        reason: 'العودة للنسبة',
      })
      .expect(200);
    expect(pct.body.openFee).toEqual({
      type: 'PERCENT',
      basisPoints: 1_000,
      base: 'TOTAL',
      min: 0,
      max: null,
    });

    const log = await ctx.db.auditLog.findFirstOrThrow({ where: { action: 'SETTINGS_UPDATED' } });
    await expect(ctx.db.auditLog.delete({ where: { id: log.id } })).rejects.toThrow();
    await expect(
      ctx.db.auditLog.update({ where: { id: log.id }, data: { reason: 'x' } }),
    ).rejects.toThrow();
  });

  it('allows only system admins to change fees', async () => {
    const finance = await createAdmin(ctx, 'FINANCE');
    await ctx.http.get('/api/v1/admin/settings').set(auth(finance)).expect(200);
    await ctx.http
      .put('/api/v1/admin/settings')
      .set(auth(finance))
      .send({ settings: {}, reason: 'محاولة تعديل' })
      .expect(403);
  });
});
