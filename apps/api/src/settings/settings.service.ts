import { Injectable } from '@nestjs/common';
import {
  DEFAULT_PLATFORM_SETTINGS,
  platformSettingsSchema,
  type PlatformSettings,
} from '@app/shared';
import type { Prisma } from '@app/db';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

type SettingKey = keyof PlatformSettings;
const KEYS = Object.keys(DEFAULT_PLATFORM_SETTINGS) as SettingKey[];

/**
 * إعدادات المنصة من قاعدة البيانات، مع التحقق من صحتها عند القراءة والكتابة.
 * أي مفتاح ناقص يأخذ القيمة الافتراضية.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<PlatformSettings> {
    const rows = await this.prisma.client.setting.findMany({ where: { key: { in: KEYS } } });
    const merged: Record<string, unknown> = { ...DEFAULT_PLATFORM_SETTINGS };
    for (const row of rows) merged[row.key] = row.value;
    return platformSettingsSchema.parse(merged);
  }

  /** تحديث جزئي. تغيير الرسوم والعمولات عملية حساسة تتطلب سببًا وتُسجل في سجل التدقيق. */
  async update(
    patch: Partial<PlatformSettings>,
    actorId: string,
    reason: string,
  ): Promise<PlatformSettings> {
    const current = await this.get();
    const next = platformSettingsSchema.safeParse({ ...current, ...patch });
    if (!next.success) {
      throw Errors.validation(
        next.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const changed = KEYS.filter(
      (k) => k in patch && JSON.stringify(current[k]) !== JSON.stringify(next.data[k]),
    );
    if (changed.length === 0) return current;

    await this.prisma.client.$transaction(async (tx) => {
      for (const key of changed) {
        const value = next.data[key] as Prisma.InputJsonValue;
        await tx.setting.upsert({
          where: { key },
          update: { value, updatedById: actorId },
          create: { key, value, updatedById: actorId },
        });
      }
      await this.audit.log(
        {
          actorId,
          action: 'SETTINGS_UPDATED',
          entityType: 'Setting',
          entityId: changed.join(','),
          reason,
          data: {
            before: Object.fromEntries(changed.map((k) => [k, current[k]])),
            after: Object.fromEntries(changed.map((k) => [k, next.data[k]])),
          } as Prisma.InputJsonValue,
        },
        tx,
      );
    });
    return next.data;
  }
}
