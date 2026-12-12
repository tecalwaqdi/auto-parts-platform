import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  INTEGRATIONS,
  getIntegration,
  type IntegrationDefinition,
  type IntegrationView,
  type UpdateIntegrationInput,
} from '@app/shared';
import type { Prisma } from '@app/db';
import { AuditService } from '../audit/audit.service.js';
import { Errors } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecretBox } from './secret-box.js';

/** إعدادات مزود بعد فك التشفير، للاستخدام داخل الخادم فقط */
export interface ResolvedIntegration {
  enabled: boolean;
  /** القيم العامة والسرية معًا */
  values: Record<string, string>;
}

const CACHE_MS = 30_000;

/**
 * إدارة المزودين الخارجيين من لوحة التحكم. أي خدمة تحتاج مزودًا (واتساب، الدفع، الرسائل)
 * تقرأ إعداداته من `get()` في كل استخدام، فيسري التغيير من لوحة الإدارة دون إعادة تشغيل.
 */
@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger('Integrations');
  private readonly box: SecretBox;
  private readonly cache = new Map<string, { at: number; value: ResolvedIntegration | null }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) env: Env,
  ) {
    this.box = new SecretBox(env.INTEGRATIONS_MASTER_KEY);
  }

  /** null = غير مُعد من لوحة الإدارة (يرجع المستدعي لمتغيرات البيئة إن أراد) */
  async get(provider: string): Promise<ResolvedIntegration | null> {
    const hit = this.cache.get(provider);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const row = await this.prisma.client.integrationConfig.findUnique({ where: { provider } });
    let value: ResolvedIntegration | null = null;
    if (row) {
      value = {
        enabled: row.enabled,
        values: { ...asStrings(row.config), ...this.openSecrets(provider, row.secretsEnc) },
      };
    }
    this.cache.set(provider, { at: Date.now(), value });
    return value;
  }

  async list(): Promise<IntegrationView[]> {
    const rows = await this.prisma.client.integrationConfig.findMany();
    const byKey = new Map(rows.map((r) => [r.provider, r]));
    return (INTEGRATIONS as readonly IntegrationDefinition[]).map((def) => {
      const row = byKey.get(def.key);
      const config = asStrings(row?.config);
      const hints = asStrings(row?.secretHints);
      const secrets = Object.fromEntries(
        def.fields
          .filter((f) => f.secret)
          .map((f) => [f.key, { set: f.key in hints, hint: hints[f.key] ?? null }]),
      );
      return {
        key: def.key,
        label: def.label,
        description: def.description,
        fields: def.fields,
        enabled: row?.enabled ?? false,
        config,
        secrets,
        missingRequired: missingRequired(def, config, new Set(Object.keys(hints))),
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    });
  }

  async update(provider: string, input: UpdateIntegrationInput, actorId: string) {
    const def = getIntegration(provider);
    if (!def) throw Errors.notFound('المزود');
    const fields = new Map(def.fields.map((f) => [f.key, f]));
    const issues: { path: string; message: string }[] = [];

    for (const key of Object.keys(input.config ?? {})) {
      const f = fields.get(key);
      if (!f || f.secret) issues.push({ path: `config.${key}`, message: 'حقل غير معروف' });
      else if (
        f.options &&
        input.config![key] &&
        !f.options.some((o) => o.value === input.config![key])
      ) {
        issues.push({ path: `config.${key}`, message: 'قيمة غير مسموحة' });
      }
    }
    for (const key of Object.keys(input.secrets ?? {})) {
      if (!fields.get(key)?.secret)
        issues.push({ path: `secrets.${key}`, message: 'حقل غير معروف' });
    }
    if (issues.length > 0) throw Errors.validation(issues);

    const db = this.prisma.client;
    const row = await db.integrationConfig.findUnique({ where: { provider } });
    const config = { ...asStrings(row?.config) };
    for (const [k, v] of Object.entries(input.config ?? {})) {
      if (v === '') delete config[k];
      else config[k] = v;
    }
    const secrets = this.openSecrets(provider, row?.secretsEnc ?? null);
    const hints = { ...asStrings(row?.secretHints) };
    for (const [k, v] of Object.entries(input.secrets ?? {})) {
      if (v === null) {
        delete secrets[k];
        delete hints[k];
      } else {
        secrets[k] = v;
        hints[k] = v.length > 8 ? `••••${v.slice(-4)}` : '••••';
      }
    }
    const enabled = input.enabled ?? row?.enabled ?? false;
    const missing = missingRequired(def, config, new Set(Object.keys(secrets)));
    if (enabled && missing.length > 0) {
      throw Errors.validation(
        missing.map((k) => ({
          path: k,
          message: `«${fields.get(k)?.label ?? k}» مطلوب قبل التفعيل`,
        })),
      );
    }

    const data = {
      enabled,
      config: config as Prisma.InputJsonValue,
      secretsEnc: Object.keys(secrets).length > 0 ? this.box.seal(secrets) : null,
      secretHints: hints as Prisma.InputJsonValue,
      updatedById: actorId,
    };
    await db.$transaction(async (tx) => {
      await tx.integrationConfig.upsert({
        where: { provider },
        update: data,
        create: { provider, ...data },
      });
      // لا تُسجَّل قيم الأسرار في سجل التدقيق، فقط أسماء الحقول التي تغيرت
      await this.audit.log(
        {
          actorId,
          action: 'INTEGRATION_UPDATED',
          entityType: 'IntegrationConfig',
          entityId: provider,
          reason: input.reason,
          data: {
            enabled: { before: row?.enabled ?? false, after: enabled },
            configBefore: asStrings(row?.config),
            configAfter: config,
            secretsChanged: Object.keys(input.secrets ?? {}),
          } as Prisma.InputJsonValue,
        },
        tx,
      );
    });
    this.cache.delete(provider);
    return (await this.list()).find((i) => i.key === provider)!;
  }

  private openSecrets(provider: string, sealed: string | null): Record<string, string> {
    if (!sealed) return {};
    try {
      return this.box.open(sealed);
    } catch {
      // تغيّر مفتاح التشفير أو تلفت القيمة: نتعامل معها كأنها غير محفوظة ونحذّر
      this.logger.error(`cannot decrypt secrets for ${provider}; re-enter them in the admin panel`);
      return {};
    }
  }
}

function asStrings(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  );
}

/** الوضع التجريبي (provider = mock) لا يحتاج مفاتيح */
function missingRequired(
  def: IntegrationDefinition,
  config: Record<string, string>,
  secretKeys: Set<string>,
): string[] {
  if (config.provider === 'mock') return [];
  return def.fields
    .filter((f) => f.required && !(f.secret ? secretKeys.has(f.key) : Boolean(config[f.key])))
    .map((f) => f.key);
}
