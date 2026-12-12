import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IntegrationsService } from '../src/integrations/integrations.service.js';
import { auth, createAdmin, resetDb, startApp, type TestContext } from './helpers.js';

let ctx: TestContext;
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
  adminToken = await createAdmin(ctx);
});

const TOKEN = 'EAAG-very-secret-access-token-9876';

describe('external integrations managed from the admin panel', () => {
  it('lists every provider with nothing configured', async () => {
    const res = await ctx.http.get('/api/v1/admin/integrations').set(auth(adminToken)).expect(200);
    const keys = (res.body as { key: string }[]).map((i) => i.key);
    expect(keys).toEqual(['whatsapp', 'payment', 'sms', 'maps']);
    expect(res.body[0]).toMatchObject({ enabled: false, config: {} });
    expect(res.body[0].missingRequired).toContain('accessToken');
  });

  it('only the system admin can read or change integrations', async () => {
    const finance = await createAdmin(ctx, 'FINANCE');
    await ctx.http.get('/api/v1/admin/integrations').set(auth(finance)).expect(403);
    await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(finance))
      .send({ enabled: true, reason: 'محاولة غير مصرح بها' })
      .expect(403);
  });

  it('refuses to enable a provider with missing required fields', async () => {
    const res = await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(adminToken))
      .send({ enabled: true, config: { provider: 'cloud' }, reason: 'تفعيل واتساب' })
      .expect(400);
    const paths = (res.body.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(
      expect.arrayContaining(['phoneNumberId', 'accessToken', 'appSecret', 'verifyToken']),
    );
  });

  it('rejects unknown providers, unknown fields and invalid options', async () => {
    await ctx.http
      .put('/api/v1/admin/integrations/nope')
      .set(auth(adminToken))
      .send({ reason: 'مزود غير موجود' })
      .expect(404);
    await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(adminToken))
      .send({ config: { accessToken: 'plain' }, reason: 'سر في حقل عام' })
      .expect(400);
    await ctx.http
      .put('/api/v1/admin/integrations/payment')
      .set(auth(adminToken))
      .send({ config: { provider: 'bank-x' }, reason: 'مزود غير مدعوم' })
      .expect(400);
    await ctx.http
      .put('/api/v1/admin/integrations/payment')
      .set(auth(adminToken))
      .send({ config: { provider: 'moyasar' } })
      .expect(400); // السبب مطلوب
  });

  it('encrypts secrets at rest, never returns them, and keeps them out of the audit log', async () => {
    const res = await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(adminToken))
      .send({
        enabled: true,
        config: { provider: 'cloud', phoneNumberId: '1234567890' },
        secrets: { accessToken: TOKEN, appSecret: 'app-secret-abcdef', verifyToken: 'verify1' },
        reason: 'ربط رقم واتساب الرسمي',
      })
      .expect(200);
    expect(res.body.enabled).toBe(true);
    expect(res.body.secrets.accessToken).toEqual({ set: true, hint: '••••9876' });
    expect(res.body.secrets.verifyToken).toEqual({ set: true, hint: '••••' });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);

    const listed = await ctx.http.get('/api/v1/admin/integrations').set(auth(adminToken));
    expect(JSON.stringify(listed.body)).not.toContain(TOKEN);

    const row = await ctx.db.integrationConfig.findUniqueOrThrow({
      where: { provider: 'whatsapp' },
    });
    expect(row.secretsEnc).toBeTruthy();
    expect(JSON.stringify(row)).not.toContain(TOKEN);

    const log = await ctx.db.auditLog.findFirstOrThrow({
      where: { action: 'INTEGRATION_UPDATED' },
    });
    expect(JSON.stringify(log)).not.toContain(TOKEN);
    expect(log.reason).toBe('ربط رقم واتساب الرسمي');

    // الخادم وحده يقرأ القيم مفكوكة
    const service = ctx.app.get(IntegrationsService);
    expect(await service.get('whatsapp')).toEqual({
      enabled: true,
      values: {
        provider: 'cloud',
        phoneNumberId: '1234567890',
        accessToken: TOKEN,
        appSecret: 'app-secret-abcdef',
        verifyToken: 'verify1',
      },
    });
  });

  it('keeps untouched secrets, clears removed ones and applies changes immediately', async () => {
    const service = ctx.app.get(IntegrationsService);
    await ctx.http
      .put('/api/v1/admin/integrations/sms')
      .set(auth(adminToken))
      .send({
        config: { provider: 'unifonic', senderId: 'QITAA' },
        secrets: { apiKey: 'sms-key-11112222' },
        reason: 'إعداد الرسائل',
      })
      .expect(200);
    expect((await service.get('sms'))?.values.apiKey).toBe('sms-key-11112222');

    // تغيير المرسل فقط لا يمس المفتاح، ويظهر فورًا دون انتظار التخزين المؤقت
    await ctx.http
      .put('/api/v1/admin/integrations/sms')
      .set(auth(adminToken))
      .send({ config: { senderId: 'QITAA-SA' }, reason: 'تغيير اسم المرسل' })
      .expect(200);
    expect((await service.get('sms'))?.values).toMatchObject({
      senderId: 'QITAA-SA',
      apiKey: 'sms-key-11112222',
    });

    const cleared = await ctx.http
      .put('/api/v1/admin/integrations/sms')
      .set(auth(adminToken))
      .send({ secrets: { apiKey: null }, reason: 'إلغاء المفتاح' })
      .expect(200);
    expect(cleared.body.secrets.apiKey).toEqual({ set: false, hint: null });
    expect((await service.get('sms'))?.values.apiKey).toBeUndefined();
  });

  it('allows enabling mock mode without credentials', async () => {
    await ctx.http
      .put('/api/v1/admin/integrations/whatsapp')
      .set(auth(adminToken))
      .send({ enabled: true, config: { provider: 'mock' }, reason: 'وضع تجريبي' })
      .expect(200);
  });
});
