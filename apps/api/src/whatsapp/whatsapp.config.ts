import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

/** إعدادات واتساب وقت التشغيل */
export interface WhatsAppRuntimeConfig {
  provider: 'mock' | 'cloud';
  graphVersion: string;
  phoneNumberId?: string;
  accessToken?: string;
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
 * نقطة القراءة الوحيدة لإعدادات واتساب. حاليًا من متغيرات البيئة؛ وعند دمج وحدة
 * «التكاملات» (إعداد المزوّدين من لوحة التحكم) تُقرأ من IntegrationsService هنا فقط،
 * مع بقاء متغيرات البيئة احتياطيًا، دون تغيير أي كود آخر.
 */
@Injectable()
export class WhatsAppConfig {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async get(): Promise<WhatsAppRuntimeConfig> {
    const e = this.env;
    return {
      provider: e.WHATSAPP_PROVIDER,
      graphVersion: e.WHATSAPP_GRAPH_VERSION,
      phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID,
      accessToken: e.WHATSAPP_ACCESS_TOKEN,
      appSecret: e.WHATSAPP_APP_SECRET,
      verifyToken: e.WHATSAPP_VERIFY_TOKEN,
      offerFlowId: e.WHATSAPP_OFFER_FLOW_ID,
      flowPrivateKey: e.WHATSAPP_FLOW_PRIVATE_KEY,
      flowPrivateKeyPassphrase: e.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE,
      templateLang: e.WHATSAPP_TEMPLATE_LANG,
      opsAlertPhone: e.OPS_ALERT_WHATSAPP,
      webUrl: e.PUBLIC_WEB_URL.replace(/\/$/, ''),
    };
  }
}
