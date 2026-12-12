import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { createPrismaClient, hashPassword, type PrismaClient, type UserRole } from '@app/db';
import request from 'supertest';
import { ConsoleOtpSender, OTP_SENDER } from '../src/auth/otp.provider.js';
import { createApp } from '../src/bootstrap.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { MaintenanceService } from '../src/jobs/maintenance.service.js';
import { MockPaymentProvider, PAYMENT_PROVIDER } from '../src/payments/payment.provider.js';
import { MockWhatsAppTransport } from '../src/whatsapp/whatsapp.transport.js';

export const TEST_DB =
  process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/autoparts_test';

const dbPackageDir = fileURLToPath(new URL('../../../packages/db', import.meta.url));

/** يطبّق الترحيلات على قاعدة الاختبار (مرة لكل ملف اختبار) */
export function migrateTestDb(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: dbPackageDir,
    env: { ...process.env, DATABASE_URL: TEST_DB },
    stdio: 'pipe',
  });
}

export interface TestContext {
  app: INestApplication;
  http: ReturnType<typeof request>;
  db: PrismaClient;
  otp: ConsoleOtpSender;
  payments: MockPaymentProvider;
  maintenance: MaintenanceService;
  whatsapp: MockWhatsAppTransport;
  env: Env;
}

export async function startApp(extraEnv: Record<string, string> = {}): Promise<TestContext> {
  migrateTestDb();
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB,
    JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret-123',
    ...extraEnv,
  });
  const app = await createApp(env);
  await app.init();
  return {
    app,
    http: request(app.getHttpServer()),
    db: createPrismaClient(TEST_DB),
    otp: app.get(OTP_SENDER),
    payments: app.get(PAYMENT_PROVIDER),
    maintenance: app.get(MaintenanceService),
    whatsapp: app.get(MockWhatsAppTransport),
    env,
  };
}

/** يمسح كل الجداول (TRUNCATE لا يُفعّل مشغّل حماية سجل التدقيق) */
export async function resetDb(db: PrismaClient): Promise<void> {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export interface Fixtures {
  riyadh: string;
  jeddah: string;
  toyota: string;
  camry: string;
  kia: string;
  brakes: string;
  engine: string;
  frontPads: string;
}

export async function seedFixtures(db: PrismaClient): Promise<Fixtures> {
  const riyadh = await db.city.create({
    data: { slug: 'riyadh', nameAr: 'الرياض', nameEn: 'Riyadh' },
  });
  const jeddah = await db.city.create({
    data: { slug: 'jeddah', nameAr: 'جدة', nameEn: 'Jeddah' },
  });
  const toyota = await db.make.create({
    data: { slug: 'toyota', nameAr: 'تويوتا', nameEn: 'Toyota' },
  });
  const kia = await db.make.create({ data: { slug: 'kia', nameAr: 'كيا', nameEn: 'Kia' } });
  const camry = await db.carModel.create({
    data: { makeId: toyota.id, slug: 'camry', nameAr: 'كامري', nameEn: 'Camry', yearFrom: 1990 },
  });
  const brakes = await db.partCategory.create({
    data: { slug: 'brakes', nameAr: 'الفرامل', nameEn: 'Brakes', icon: 'brakes' },
  });
  const engine = await db.partCategory.create({
    data: { slug: 'engine', nameAr: 'المحرك', nameEn: 'Engine', icon: 'engine' },
  });
  const frontPads = await db.partName.create({
    data: { categoryId: brakes.id, nameAr: 'فحمات أمامي', synonyms: ['تيل أمامي'] },
  });
  return {
    riyadh: riyadh.id,
    jeddah: jeddah.id,
    toyota: toyota.id,
    camry: camry.id,
    kia: kia.id,
    brakes: brakes.id,
    engine: engine.id,
    frontPads: frontPads.id,
  };
}

/** تسجيل الدخول برمز التحقق ويعيد التوكن */
export async function loginWithOtp(ctx: TestContext, phone: string): Promise<string> {
  await ctx.http.post('/api/v1/auth/otp/request').send({ phone }).expect(200);
  const normalized = `+966${phone.replace(/^0/, '')}`;
  const code = ctx.otp.lastCodeFor(normalized);
  if (!code) throw new Error('no OTP captured');
  const res = await ctx.http.post('/api/v1/auth/otp/verify').send({ phone, code }).expect(200);
  return res.body.token as string;
}

export async function createAdmin(
  ctx: TestContext,
  role: UserRole = 'SYSTEM_ADMIN',
): Promise<string> {
  const email = `${role.toLowerCase()}@test.local`;
  await ctx.db.user.create({
    data: { email, role, passwordHash: await hashPassword('admin-password-123') },
  });
  const res = await ctx.http
    .post('/api/v1/auth/admin/login')
    .send({ email, password: 'admin-password-123' })
    .expect(200);
  return res.body.token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
