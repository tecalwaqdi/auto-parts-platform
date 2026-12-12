import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env.js';
import { MaintenanceService } from './maintenance.service.js';

const QUEUE = 'maintenance';

/**
 * يشغّل المهام الدورية كل دقيقة عبر BullMQ (Redis)، فيعمل بأمان حتى مع عدة نسخ من الخادم.
 * بدون REDIS_URL (مثل الاختبارات) لا تُجدول مهام.
 */
@Injectable()
export class MaintenanceScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Jobs');
  private queue?: Queue;
  private worker?: Worker;
  private connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly maintenance: MaintenanceService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.REDIS_URL || this.env.NODE_ENV === 'test') {
      this.logger.warn('REDIS_URL not set: background jobs are disabled');
      return;
    }
    // BullMQ في بيئة ESM يحتاج عميل Redis جاهزًا؛ العامل يحتاج اتصالًا مستقلًا
    const connect = () => {
      const client = new Redis(this.env.REDIS_URL!, { maxRetriesPerRequest: null });
      client.on('error', (err) => this.logger.error(`Redis: ${err.message}`));
      this.connections.push(client);
      return client;
    };
    this.queue = new Queue(QUEUE, { connection: connect() });
    this.queue.on('error', (err) => this.logger.error(err.message));
    await this.queue.upsertJobScheduler('sweep', { every: 60_000 }, { name: 'sweep' });
    this.worker = new Worker(
      QUEUE,
      async () => {
        const result = await this.maintenance.sweep();
        if (Object.values(result).some((n) => n > 0)) this.logger.log(JSON.stringify(result));
        return result;
      },
      { connection: connect(), concurrency: 1 },
    );
    this.worker.on('failed', (_job, err) => this.logger.error(err.message));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }
}
