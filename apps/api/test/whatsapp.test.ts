import {
  constants,
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
} from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WhatsAppSendError } from '../src/whatsapp/whatsapp.transport.js';
import { signMetaBody } from '../src/whatsapp/meta-signature.js';
import { SignedTokens } from '../src/whatsapp/signed-token.js';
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
const CUSTOMER_E164 = '+966500000001';
const SUPPLIER_A = '0550000001';
const SUPPLIER_A_E164 = '+966550000001';
const SUPPLIER_B = '0550000002';
const SUPPLIER_B_E164 = '+966550000002';
const APP_SECRET = 'test-whatsapp-app-secret';
const VERIFY_TOKEN = 'test-whatsapp-verify-token';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

let ctx: TestContext;
let fx: Fixtures;
let adminToken: string;

beforeAll(async () => {
  ctx = await startApp({
    WHATSAPP_APP_SECRET: APP_SECRET,
    WHATSAPP_VERIFY_TOKEN: VERIFY_TOKEN,
    // كما يُكتب في متغير بيئة بسطر واحد
    WHATSAPP_FLOW_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'),
    WHATSAPP_OFFER_FLOW_ID: '1234567890',
    OPS_ALERT_WHATSAPP: '+966511111111',
    PUBLIC_WEB_URL: 'https://qitaa.test',
  });
});

afterAll(async () => {
  await ctx?.db.$disconnect();
  await ctx?.app.close();
});

beforeEach(async () => {
  await resetDb(ctx.db);
  ctx.whatsapp.clear();
  fx = await seedFixtures(ctx.db);
  adminToken = await createAdmin(ctx);
});

// ===== أدوات =====

async function addSupplier(phone: string, name: string) {
  const res = await ctx.http
    .post('/api/v1/admin/suppliers')
    .set(auth(adminToken))
    .send({ name, phone, baseCityId: fx.riyadh, address: 'الرياض، حي السلي' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
}

async function createRfq(token: string) {
  const res = await ctx.http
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
    });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
}

type Sent = (typeof ctx.whatsapp.sent)[number];
const templateOf = (m: Sent) => (m.body.template as { name: string } | undefined)?.name;
const componentsOf = (m: Sent) =>
  (m.body.template as { components: Record<string, unknown>[] }).components;

/** رمز النموذج من زر «قدّم عرضك» في رسالة الطلب الجديد */
function flowTokenFrom(m: Sent): string {
  const btn = componentsOf(m).find((c) => c.sub_type === 'flow') as {
    parameters: { action: { flow_token: string } }[];
  };
  return btn.parameters[0]!.action.flow_token;
}

function payloadsFrom(m: Sent): string[] {
  return componentsOf(m)
    .filter((c) => c.sub_type === 'quick_reply')
    .map((c) => (c.parameters as { payload: string }[])[0]!.payload);
}

interface FlowReply {
  screen?: string;
  data: Record<string, string> & {
    extension_message_response: { params: Record<string, string> };
  };
}

/** يشفّر طلبًا كما يفعل واتساب، ويرسله موقّعًا، ويفك تشفير الرد */
async function callFlow(body: Record<string, unknown>, opts: { badSignature?: boolean } = {}) {
  const aesKey = randomBytes(16);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-128-gcm', aesKey, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify({ version: '3.0', ...body }), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const raw = JSON.stringify({
    encrypted_flow_data: data.toString('base64'),
    encrypted_aes_key: publicEncrypt(
      { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      aesKey,
    ).toString('base64'),
    initial_vector: iv.toString('base64'),
  });
  const res = await ctx.http
    .post('/api/v1/whatsapp/flows/offer')
    .set('content-type', 'application/json')
    .set('x-hub-signature-256', opts.badSignature ? 'sha256=00' : signMetaBody(raw, APP_SECRET))
    .send(raw);
  if (res.status !== 200) return { status: res.status, body: null };
  const enc = Buffer.from(res.text, 'base64');
  const flipped = Buffer.from(iv.map((b) => ~b & 0xff));
  const decipher = createDecipheriv('aes-128-gcm', aesKey, flipped);
  decipher.setAuthTag(enc.subarray(-16));
  const plain = Buffer.concat([decipher.update(enc.subarray(0, -16)), decipher.final()]);
  return {
    status: 200,
    body: JSON.parse(plain.toString('utf8')) as FlowReply,
  };
}

function postWebhook(payload: unknown, signature?: string) {
  const raw = JSON.stringify(payload);
  return ctx.http
    .post('/api/v1/whatsapp/webhook')
    .set('content-type', 'application/json')
    .set('x-hub-signature-256', signature ?? signMetaBody(raw, APP_SECRET))
    .send(raw);
}

function buttonReply(id: string, fromE164: string, payload: string) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              messages: [
                {
                  id,
                  from: fromE164.replace('+', ''),
                  type: 'button',
                  button: { payload, text: 'نعم، تم البيع' },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

/** يقدّم عرضًا كاملًا عبر نموذج واتساب ويعيد رد الشاشة الأخيرة */
async function submitViaFlow(flowToken: string) {
  const init = await callFlow({ action: 'INIT', flow_token: flowToken });
  expect(init.body!.screen).toBe('SUMMARY');
  const item1 = await callFlow({
    action: 'data_exchange',
    screen: 'SUMMARY',
    flow_token: flowToken,
    data: { action: 'summary', available: 'yes' },
  });
  expect(item1.body!.screen).toBe('ITEM');
  const item2 = await callFlow({
    action: 'data_exchange',
    screen: 'ITEM',
    flow_token: flowToken,
    data: {
      action: 'item',
      index: String(item1.body!.data.index),
      draft: item1.body!.data.draft,
      condition: 'ORIGINAL',
      qty: '1',
      price: '٢٨٥',
      note: 'ياباني، للتواصل 0551234567',
    },
  });
  expect(item2.body!.data.heading).toBe('الصنف 2 من 2');
  const terms = await callFlow({
    action: 'data_exchange',
    screen: 'ITEM',
    flow_token: flowToken,
    data: {
      action: 'item',
      index: String(item2.body!.data.index),
      draft: item2.body!.data.draft,
      condition: 'AFTERMARKET',
      qty: '5',
      price: '180',
      note: '',
    },
  });
  expect(terms.body!.screen).toBe('TERMS');
  const review = await callFlow({
    action: 'data_exchange',
    screen: 'TERMS',
    flow_token: flowToken,
    data: {
      action: 'terms',
      draft: terms.body!.data.draft,
      delivery: 'yes',
      delivery_fee: '25',
      delivery_days: '1',
      warranty: '3',
      vat: 'yes',
      validity: '48',
    },
  });
  expect(review.body!.screen).toBe('REVIEW');
  // الكمية تُقص للمطلوب (5 → 2) والإجمالي من الخادم: 285 + 2×180 + 25
  expect(review.body!.data.total_text).toContain('670.00');
  return callFlow({
    action: 'data_exchange',
    screen: 'REVIEW',
    flow_token: flowToken,
    data: { action: 'confirm', draft: review.body!.data.draft, terms: review.body!.data.terms },
  });
}

// ===== الاختبارات =====

describe('WhatsApp notifications and flows', () => {
  it('sends a new request with a Flow button and accepts the offer through the encrypted Flow endpoint', async () => {
    const supplierA = await addSupplier(SUPPLIER_A, 'محل الأمانة');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const rfqId = await createRfq(customer);

    const [msg] = ctx.whatsapp.to(SUPPLIER_A_E164);
    expect(msg && templateOf(msg)).toBe('qitaa_new_rfq');
    const params = (componentsOf(msg!)[0]!.parameters as { text: string }[]).map((p) => p.text);
    expect(params[2]).toBe('تويوتا كامري 2018');
    // لا شيء من بيانات العميل في رسالة المورد
    expect(JSON.stringify(msg!.body)).not.toContain('500000001');
    const row = await ctx.db.whatsAppMessage.findFirstOrThrow({ where: { rfqId } });
    expect(row.status).toBe('SENT');
    expect(row.wamid).toBe(msg!.wamid);

    const flowToken = flowTokenFrom(msg!);
    // الرابط البديل يحمل الرمز نفسه
    const urlBtn = componentsOf(msg!).find((c) => c.sub_type === 'url') as {
      parameters: { text: string }[];
    };
    expect(urlBtn.parameters[0]!.text).toBe(flowToken);

    const ping = await callFlow({ action: 'ping' });
    expect(ping.body).toEqual({ data: { status: 'active' } });

    const done = await submitViaFlow(flowToken);
    expect(done.body!.screen).toBe('SUCCESS');
    expect(done.body!.data.extension_message_response.params.result).toBe('submitted');

    const offer = await ctx.db.offer.findFirstOrThrow({
      where: { rfqId, supplierId: supplierA },
      include: { lines: true },
    });
    expect(offer.total).toBe(67_000);
    expect(offer.lines.map((l) => l.quantity).sort()).toEqual([1, 2]);
    // رقم الجوال في الملاحظة حُذف
    expect(offer.noteRedacted).toBe(true);
    expect(JSON.stringify(offer.lines)).not.toContain('0551234567');

    // العميل يصله إشعار بالعرض الجديد
    const customerMsgs = ctx.whatsapp.to(CUSTOMER_E164);
    expect(customerMsgs.map(templateOf)).toContain('qitaa_new_offer');

    // تكرار النموذج بعد الإرسال يعرض تنبيهًا لا خطأ
    const again = await callFlow({ action: 'INIT', flow_token: flowToken });
    expect(again.body!.screen).toBe('NOTICE');
  });

  it('rejects bad signatures, undecryptable payloads and forged flow tokens', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    await createRfq(customer);
    const token = flowTokenFrom(ctx.whatsapp.to(SUPPLIER_A_E164)[0]!);

    expect((await callFlow({ action: 'ping' }, { badSignature: true })).status).toBe(432);

    const raw = JSON.stringify({
      encrypted_flow_data: 'AAAA',
      encrypted_aes_key: 'AAAA',
      initial_vector: 'AAAA',
    });
    await ctx.http
      .post('/api/v1/whatsapp/flows/offer')
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', signMetaBody(raw, APP_SECRET))
      .send(raw)
      .expect(421);

    // تعديل أي حرف في الرمز (مثل تغيير المورد) يبطله
    const forged = token.replace(/\.([^.]+)\./, '.xxxxxxxxxxxxxxxxxxxxxxxxx.');
    expect((await callFlow({ action: 'INIT', flow_token: forged })).status).toBe(427);
    expect((await callFlow({ action: 'INIT', flow_token: 'nope' })).status).toBe(427);
  });

  it('lets a supplier decline inside the Flow and validates prices per item', async () => {
    const supplierA = await addSupplier(SUPPLIER_A, 'محل الأمانة');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const rfqId = await createRfq(customer);
    const token = flowTokenFrom(ctx.whatsapp.to(SUPPLIER_A_E164)[0]!);

    const item = await callFlow({
      action: 'data_exchange',
      flow_token: token,
      data: { action: 'summary', available: 'yes' },
    });
    const bad = await callFlow({
      action: 'data_exchange',
      flow_token: token,
      data: {
        action: 'item',
        index: '0',
        draft: item.body!.data.draft,
        condition: 'USED',
        qty: '1',
        price: 'مية',
      },
    });
    expect(bad.body!.screen).toBe('ITEM');
    expect(bad.body!.data.error_message).toContain('سعر');

    const decline = await callFlow({
      action: 'data_exchange',
      flow_token: token,
      data: { action: 'summary', available: 'no' },
    });
    expect(decline.body!.screen).toBe('DECLINE');
    const closed = await callFlow({
      action: 'data_exchange',
      flow_token: token,
      data: { action: 'decline', reason: 'غير متوفر' },
    });
    expect(closed.body!.data.extension_message_response.params.result).toBe('declined');
    const dispatch = await ctx.db.rfqDispatch.findFirstOrThrow({
      where: { rfqId, supplierId: supplierA },
    });
    expect(dispatch.declinedAt).not.toBeNull();
  });

  it('serves the secure browser link for the same request only', async () => {
    await addSupplier(SUPPLIER_A, 'محل الأمانة');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const rfqId = await createRfq(customer);
    const token = flowTokenFrom(ctx.whatsapp.to(SUPPLIER_A_E164)[0]!);

    const view = await ctx.http.get(`/api/v1/supplier-link/${token}`).expect(200);
    expect(view.body.rfqId).toBe(rfqId);
    expect(view.body.items).toHaveLength(2);

    const tampered = await ctx.http.get(`/api/v1/supplier-link/${token}x`).expect(400);
    expect(tampered.body.code).toBe('LINK_EXPIRED');

    await ctx.http
      .post(`/api/v1/supplier-link/${token}/offer`)
      .send({
        lines: [
          {
            rfqItemId: view.body.items[0].id,
            condition: 'ORIGINAL',
            quantityAvailable: 1,
            unitPrice: 28_500,
          },
        ],
        deliveryAvailable: false,
        vatRegistered: true,
        validityHours: 24,
      })
      .expect(201);
    const after = await ctx.http.get(`/api/v1/supplier-link/${token}`).expect(409);
    expect(after.body.code).toBe('RFQ_UNAVAILABLE');
  });

  it('expired tokens are rejected', () => {
    const tokens = ctx.app.get(SignedTokens);
    const t = tokens.offer({ rfqId: 'r1', supplierId: 's1' }, new Date(Date.now() - 1000));
    expect(tokens.verifyOffer(t)).toBeNull();
    const ok = tokens.offer({ rfqId: 'r1', supplierId: 's1' }, new Date(Date.now() + 60_000));
    expect(tokens.verifyOffer(ok)).toEqual({ rfqId: 'r1', supplierId: 's1' });
    expect(tokens.verifySale(ok)).toBeNull();
  });

  it('alerts operations when no supplier matches', async () => {
    const customer = await loginWithOtp(ctx, CUSTOMER);
    await createRfq(customer);
    expect(ctx.whatsapp.to('+966511111111').map(templateOf)).toEqual(['qitaa_ops_no_suppliers']);
  });

  it('reminds silent suppliers once, notifies both sides after payment and records sale answers from WhatsApp buttons', async () => {
    const supplierA = await addSupplier(SUPPLIER_A, 'محل الأمانة');
    await addSupplier(SUPPLIER_B, 'قطع الشمال');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const rfqId = await createRfq(customer);

    // المورد A يقدّم عرضه؛ B لا يرد
    const done = await submitViaFlow(flowTokenFrom(ctx.whatsapp.to(SUPPLIER_A_E164)[0]!));
    expect(done.body!.screen).toBe('SUCCESS');

    const later = new Date(Date.now() + 7 * 3_600_000);
    const sweep1 = await ctx.maintenance.sweep(later);
    expect(sweep1.offerReminders).toBe(1);
    expect(ctx.whatsapp.to(SUPPLIER_B_E164).map(templateOf)).toEqual([
      'qitaa_new_rfq',
      'qitaa_offer_reminder',
    ]);
    expect(ctx.whatsapp.to(SUPPLIER_A_E164).map(templateOf)).toEqual(['qitaa_new_rfq']);
    const sweep2 = await ctx.maintenance.sweep(later);
    expect(sweep2.offerReminders).toBe(0);

    // العميل يختار ويدفع
    const offer = await ctx.db.offer.findFirstOrThrow({ where: { rfqId, supplierId: supplierA } });
    await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/select`)
      .set(auth(customer))
      .send({ offerId: offer.id })
      .expect(200);
    const checkout = await ctx.http
      .post(`/api/v1/rfqs/${rfqId}/checkout`)
      .set(auth(customer))
      .expect(200);
    const payment = await ctx.db.payment.findUniqueOrThrow({
      where: { id: checkout.body.paymentId },
    });
    ctx.payments.simulate(payment.providerRef!, 'SUCCEEDED');
    const body = JSON.stringify({ providerRef: payment.providerRef });
    await ctx.http
      .post('/api/v1/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-signature', ctx.payments.sign(body))
      .send(body)
      .expect(200);

    const selected = ctx.whatsapp
      .to(SUPPLIER_A_E164)
      .find((m) => templateOf(m) === 'qitaa_offer_selected');
    expect(JSON.stringify(selected?.body)).toContain(CUSTOMER_E164);
    const details = ctx.whatsapp
      .to(CUSTOMER_E164)
      .find((m) => templateOf(m) === 'qitaa_supplier_details');
    expect(JSON.stringify(details?.body)).toContain('محل الأمانة');
    // لا رسائل عمولة أو مديونية (قرار المالك)
    expect(ctx.whatsapp.sent.map(templateOf).join()).not.toMatch(/commission|credit/);

    // بعد مهلة السؤال: «هل تمت عملية البيع؟» للطرفين مرة واحدة
    const askTime = new Date(Date.now() + 25 * 3_600_000);
    expect((await ctx.maintenance.sweep(askTime)).saleQuestions).toBe(1);
    expect((await ctx.maintenance.sweep(askTime)).saleQuestions).toBe(0);
    const qCustomer = ctx.whatsapp
      .to(CUSTOMER_E164)
      .find((m) => templateOf(m) === 'qitaa_sale_question')!;
    const qSupplier = ctx.whatsapp
      .to(SUPPLIER_A_E164)
      .find((m) => templateOf(m) === 'qitaa_sale_question')!;
    const [customerYes] = payloadsFrom(qCustomer);
    const [supplierYes] = payloadsFrom(qSupplier);

    // توقيع Webhook مزوّر مرفوض
    await postWebhook(buttonReply('wamid.in.0', CUSTOMER_E164, customerYes!), 'sha256=bad').expect(
      401,
    );
    // زر العميل من رقم آخر لا يُقبل
    await postWebhook(buttonReply('wamid.in.1', SUPPLIER_B_E164, customerYes!)).expect(200);
    let sc = await ctx.db.saleConfirmation.findUniqueOrThrow({ where: { rfqId } });
    expect(sc.customerAnswer).toBeNull();

    await postWebhook(buttonReply('wamid.in.2', CUSTOMER_E164, customerYes!)).expect(200);
    // Meta تعيد الحدث نفسه: يُعالج مرة واحدة
    await postWebhook(buttonReply('wamid.in.2', CUSTOMER_E164, customerYes!)).expect(200);
    await postWebhook(buttonReply('wamid.in.3', SUPPLIER_A_E164, supplierYes!)).expect(200);

    sc = await ctx.db.saleConfirmation.findUniqueOrThrow({ where: { rfqId } });
    expect(sc.customerAnswer).toBe('YES');
    expect(sc.supplierAnswer).toBe('YES');
    const rfq = await ctx.db.rfq.findUniqueOrThrow({ where: { id: rfqId } });
    expect(rfq.status).toBe('COMPLETED');
    const acks = ctx.whatsapp.to(CUSTOMER_E164).filter((m) => m.body.type === 'text');
    expect(acks).toHaveLength(1);
  });

  it('retries failed sends with backoff, gives up on permanent errors and tracks delivery status', async () => {
    ctx.whatsapp.failNext = new WhatsAppSendError('HTTP 503', true);
    await addSupplier(SUPPLIER_A, 'محل الأمانة');
    const customer = await loginWithOtp(ctx, CUSTOMER);
    const rfqId = await createRfq(customer);
    let row = await ctx.db.whatsAppMessage.findFirstOrThrow({ where: { rfqId } });
    expect(row.status).toBe('QUEUED');
    expect(row.attempts).toBe(1);
    // قبل موعد المحاولة التالية لا شيء
    expect((await ctx.maintenance.sweep(new Date())).messagesRetried).toBe(0);
    const retried = await ctx.maintenance.sweep(new Date(Date.now() + 2 * 60_000));
    expect(retried.messagesRetried).toBe(1);
    row = await ctx.db.whatsAppMessage.findFirstOrThrow({ where: { rfqId } });
    expect(row.status).toBe('SENT');

    // حالة التسليم والقراءة من Webhook، ولا ترجع للخلف
    const status = (s: string) => ({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            { value: { statuses: [{ id: row.wamid, status: s, timestamp: '1765500000' }] } },
          ],
        },
      ],
    });
    await postWebhook(status('read')).expect(200);
    await postWebhook(status('delivered')).expect(200);
    row = await ctx.db.whatsAppMessage.findFirstOrThrow({ where: { rfqId } });
    expect(row.status).toBe('READ');

    // خطأ دائم (رقم غير صالح): لا إعادة محاولة
    ctx.whatsapp.failNext = new WhatsAppSendError('HTTP 400: invalid recipient', false);
    const rfq2 = await createRfq(customer);
    const failed = await ctx.db.whatsAppMessage.findFirstOrThrow({ where: { rfqId: rfq2 } });
    expect(failed.status).toBe('FAILED');
  });

  it('verifies the webhook subscription handshake', async () => {
    const ok = await ctx.http
      .get('/api/v1/whatsapp/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFY_TOKEN, 'hub.challenge': '42' })
      .expect(200);
    expect(ok.text).toBe('42');
    await ctx.http
      .get('/api/v1/whatsapp/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '42' })
      .expect(403);
  });

  // يبقى آخر اختبار: إعدادات لوحة التحكم تُحفظ في ذاكرة مؤقتة لمدة 30 ثانية
  it('uses the WhatsApp settings saved from the admin panel over environment variables', async () => {
    await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(adminToken))
      .send({
        enabled: true,
        config: { provider: 'mock', phoneNumberId: '1234567890' },
        secrets: {
          accessToken: 'admin-access-token-1234',
          appSecret: 'admin-app-secret-1234',
          verifyToken: 'admin-verify-token-1234',
        },
        reason: 'ربط واتساب من لوحة التحكم',
      })
      .expect(200);
    const handshake = (token: string) =>
      ctx.http
        .get('/api/v1/whatsapp/webhook')
        .query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '7' });
    await handshake('admin-verify-token-1234').expect(200);
    await handshake(VERIFY_TOKEN).expect(403);
    const empty = { object: 'whatsapp_business_account', entry: [] };
    await postWebhook(empty).expect(401);
    await postWebhook(empty, signMetaBody(JSON.stringify(empty), 'admin-app-secret-1234')).expect(
      200,
    );
  });
});
