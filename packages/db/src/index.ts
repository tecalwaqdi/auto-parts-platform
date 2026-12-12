import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export * from '../generated/prisma/client.js';
export { hashPassword, verifyPassword } from './password.js';

/** ينشئ عميل قاعدة البيانات عبر محوّل PostgreSQL الرسمي */
export function createPrismaClient(connectionString: string): PrismaClient {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
