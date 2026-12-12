import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// يُقرأ رابط قاعدة البيانات من DATABASE_URL (انظر .env.example في جذر المشروع)
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://app:app@localhost:5432/autoparts',
  },
});
