/**
 * يطبع تعريفات قوالب واتساب بصيغة Meta لإنشائها واعتمادها:
 *   pnpm --filter @app/api whatsapp:templates > templates.json
 * ثم يُرسل كل عنصر إلى POST https://graph.facebook.com/{version}/{WABA_ID}/message_templates
 * (أو يُنشأ يدويًا من WhatsApp Manager بنفس الاسم والنص والأزرار).
 */
import { templateDefinitions } from './templates.js';

const defs = templateDefinitions({
  lang: process.env.WHATSAPP_TEMPLATE_LANG ?? 'ar',
  webUrl: process.env.PUBLIC_WEB_URL ?? 'https://qitaa.sa',
  offerFlowId: process.env.WHATSAPP_OFFER_FLOW_ID ?? '<OFFER_FLOW_ID>',
});
process.stdout.write(`${JSON.stringify(defs, null, 2)}\n`);
