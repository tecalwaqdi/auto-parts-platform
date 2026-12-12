import { Inject, Injectable } from '@nestjs/common';
import { DEV_APP_SECRET, DEV_VERIFY_TOKEN, ENV, type Env } from '../config/env.js';
import { IntegrationsService } from '../integrations/integrations.service.js';

/** إعدادات واتساب وقت التشغيل */
export interface WhatsAppRuntimeConfig {
  provider: 'mock' | 'cloud';
  graphVersion: string;
  phoneNumberId?: string;
  accessToken?: string;
  /** فارغ = غير مُعد: ترفض نقاط Meta كل الطلبات */
  appSecret: string;
  verifyToken: string;
  offerFlowId?: string;
  flowPrivateKey?: string;
  flowPrivateKeyPassphrase?: string;
  templateLang: string;
  opsAlertPhone?: string;
  webUrl: string;
}

/**
 * نقطة القراءة الوحيدة لإعدادات واتساب:
 * - إن فُعّل واتساب من لوحة التحكم («ربط المزودين») فقيمه هي المعتمدة، وأي حقل فارغ فيها
 *   يأخذ قيمة متغير البيئة المقابل.
 * - إن لم يُعد أو كان غير مفعّل هناك، تُستخدم متغيرات البيئة وحدها.
 * القراءة في كل استخدام (مع ذاكرة 30 ثانية في IntegrationsService)، فيسري التغيير دون إعادة تشغيل.
 * عنوان الواجهة PUBLIC_WEB_URL إعداد نشر يبقى في متغيرات البيئة.
 */
@Injectable()
export class WhatsAppConfig {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly integrations: IntegrationsService,
  ) {}

  async get(): Promise<WhatsAppRuntimeConfig> {
    const e = this.env;
    const admin = await this.integrations.get('whatsapp');
    const v = admin?.enabled ? admin.values : {};
    const pick = (key: string, fallback: string | undefined) => {
      const value = v[key]?.trim();
      return value ? value : fallback;
    };
    const prod = e.NODE_ENV === 'production';
    const provider = pick('provider', e.WHATSAPP_PROVIDER);
    const graphVersion = pick('graphVersion', e.WHATSAPP_GRAPH_VERSION)!;
    // في الإنتاج لا محاكاة ولا أسرار تطوير: الرسائل تنتظر في صندوق الصادر حتى تكتمل الإعدادات
    const secret = (key: string, fallback: string, devValue: string) => {
      const value = pick(key, fallback)!;
      return prod && value === devValue ? '' : value;
    };
    return {
      provider: prod || provider === 'cloud' ? 'cloud' : 'mock',
      graphVersion: /^v\d+\.\d+$/.test(graphVersion) ? graphVersion : e.WHATSAPP_GRAPH_VERSION,
      phoneNumberId: pick('phoneNumberId', e.WHATSAPP_PHONE_NUMBER_ID),
      accessToken: pick('accessToken', e.WHATSAPP_ACCESS_TOKEN),
      appSecret: secret('appSecret', e.WHATSAPP_APP_SECRET, DEV_APP_SECRET),
      verifyToken: secret('verifyToken', e.WHATSAPP_VERIFY_TOKEN, DEV_VERIFY_TOKEN),
      offerFlowId: pick('offerFlowId', e.WHATSAPP_OFFER_FLOW_ID),
      flowPrivateKey: pick('flowPrivateKey', e.WHATSAPP_FLOW_PRIVATE_KEY)?.replace(/\\n/g, '\n'),
      flowPrivateKeyPassphrase: pick(
        'flowPrivateKeyPassphrase',
        e.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE,
      ),
      templateLang: pick('templateLang', e.WHATSAPP_TEMPLATE_LANG)!,
      opsAlertPhone: pick('opsAlertPhone', e.OPS_ALERT_WHATSAPP),
      webUrl: e.PUBLIC_WEB_URL.replace(/\/$/, ''),
    };
  }
}
