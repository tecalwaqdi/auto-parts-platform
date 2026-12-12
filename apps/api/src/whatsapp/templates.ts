import type { WhatsAppBody } from './whatsapp.transport.js';

/**
 * قوالب رسائل واتساب (مصدر واحد للحقيقة):
 * - `definition` بصيغة Meta لإنشاء القالب واعتماده (POST /{WABA_ID}/message_templates)،
 *   ويطبعها الأمر `pnpm --filter @app/api whatsapp:templates`.
 * - دوال البناء تُنتج جسم الإرسال المطابق للقالب نفسه، فلا يختلف الاثنان.
 *
 * القرار التجاري (2026-12-12): العميل وحده يدفع رسوم فتح العرض، ولا توجد عمولة على المورد
 * ولا حد مديونية؛ لذلك لا توجد رسائل سداد عمولة أو إيقاف للمورد.
 */

export const TEMPLATE = {
  otp: 'qitaa_otp',
  newRfq: 'qitaa_new_rfq',
  offerReminder: 'qitaa_offer_reminder',
  offerSelected: 'qitaa_offer_selected',
  newOffer: 'qitaa_new_offer',
  supplierDetails: 'qitaa_supplier_details',
  saleQuestion: 'qitaa_sale_question',
  opsNoSuppliers: 'qitaa_ops_no_suppliers',
} as const;

export type TemplateName = (typeof TEMPLATE)[keyof typeof TEMPLATE];

export interface TemplateContext {
  lang: string;
  webUrl: string;
  offerFlowId: string;
}

/**
 * Meta ترفض في متغيرات القالب الأسطر الجديدة وعلامات الجدولة وأكثر من 4 مسافات متتالية،
 * وتحد الطول؛ لذلك ننظّف كل متغير قبل الإرسال.
 */
export function templateParam(value: string | number | null | undefined, fallback = '-'): string {
  const text = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' · ')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (!text) return fallback;
  return text.length > 300 ? `${text.slice(0, 299)}…` : text;
}

const dateFormatter = new Intl.DateTimeFormat('ar-SA', {
  timeZone: 'Asia/Riyadh',
  weekday: 'long',
  hour: 'numeric',
  minute: '2-digit',
  day: 'numeric',
  month: 'long',
  numberingSystem: 'latn',
  calendar: 'gregory',
});

/** وقت بتوقيت الرياض للعرض داخل الرسائل */
export function formatRiyadhTime(date: Date): string {
  return dateFormatter.format(date);
}

function body(...params: (string | number | null | undefined)[]) {
  return {
    type: 'body',
    parameters: params.map((p) => ({ type: 'text', text: templateParam(p) })),
  };
}

function urlButton(index: number, suffix: string) {
  return {
    type: 'button',
    sub_type: 'url',
    index: String(index),
    parameters: [{ type: 'text', text: suffix }],
  };
}

function template(name: TemplateName, lang: string, components: unknown[]): WhatsAppBody {
  return { type: 'template', template: { name, language: { code: lang }, components } };
}

// ===== جهة المورد =====

export interface RfqSummaryForSupplier {
  code: string;
  city: string;
  car: string;
  items: string;
  expiresAt: Date;
}

/** طلب جديد + زر «قدّم عرضك» (WhatsApp Flow) + رابط بديل للمتصفح */
export function newRfqMessage(
  ctx: TemplateContext,
  rfq: RfqSummaryForSupplier,
  offerToken: string,
): WhatsAppBody {
  return template(TEMPLATE.newRfq, ctx.lang, [
    body(rfq.code, rfq.city, rfq.car, rfq.items, formatRiyadhTime(rfq.expiresAt)),
    flowButton(0, offerToken),
    urlButton(1, offerToken),
  ]);
}

export function offerReminderMessage(
  ctx: TemplateContext,
  rfq: Pick<RfqSummaryForSupplier, 'code' | 'car' | 'expiresAt'>,
  offerToken: string,
): WhatsAppBody {
  return template(TEMPLATE.offerReminder, ctx.lang, [
    body(rfq.code, rfq.car, formatRiyadhTime(rfq.expiresAt)),
    flowButton(0, offerToken),
    urlButton(1, offerToken),
  ]);
}

function flowButton(index: number, flowToken: string) {
  return {
    type: 'button',
    sub_type: 'flow',
    index: String(index),
    parameters: [{ type: 'action', action: { flow_token: flowToken } }],
  };
}

export function offerSelectedMessage(
  ctx: TemplateContext,
  v: {
    offerCode: string;
    rfqCode: string;
    customerName: string | null;
    customerPhone: string;
    car: string;
  },
): WhatsAppBody {
  return template(TEMPLATE.offerSelected, ctx.lang, [
    body(v.offerCode, v.rfqCode, v.customerName ?? 'عميل قطعة', v.customerPhone, v.car),
  ]);
}

// ===== جهة العميل =====

export function otpMessage(ctx: TemplateContext, code: string): WhatsAppBody {
  // قالب Authentication: الرمز في النص وفي زر «نسخ الرمز»
  return template(TEMPLATE.otp, ctx.lang, [body(code), urlButton(0, code)]);
}

export function newOfferMessage(
  ctx: TemplateContext,
  v: { rfqCode: string; offersCount: number; rfqId: string },
): WhatsAppBody {
  return template(TEMPLATE.newOffer, ctx.lang, [
    body(v.rfqCode, v.offersCount),
    urlButton(0, v.rfqId),
  ]);
}

export function supplierDetailsMessage(
  ctx: TemplateContext,
  v: {
    offerCode: string;
    rfqCode: string;
    supplierName: string;
    supplierPhone: string;
    address: string | null;
    rfqId: string;
  },
): WhatsAppBody {
  return template(TEMPLATE.supplierDetails, ctx.lang, [
    body(v.offerCode, v.rfqCode, v.supplierName, v.supplierPhone, v.address),
    urlButton(0, v.rfqId),
  ]);
}

// ===== للطرفين =====

export const SALE_ANSWER_SEPARATOR = '|';

/** «هل تمت عملية البيع؟» بزري نعم / لا، وحمولة كل زر موقّعة */
export function saleQuestionMessage(
  ctx: TemplateContext,
  v: { rfqCode: string; car: string },
  saleToken: string,
): WhatsAppBody {
  const reply = (index: number, answer: 'YES' | 'NO') => ({
    type: 'button',
    sub_type: 'quick_reply',
    index: String(index),
    parameters: [{ type: 'payload', payload: `${saleToken}${SALE_ANSWER_SEPARATOR}${answer}` }],
  });
  return template(TEMPLATE.saleQuestion, ctx.lang, [
    body(v.rfqCode, v.car),
    reply(0, 'YES'),
    reply(1, 'NO'),
  ]);
}

// ===== فريق التشغيل =====

export function opsNoSuppliersMessage(
  ctx: TemplateContext,
  v: { rfqCode: string; city: string; car: string },
): WhatsAppBody {
  return template(TEMPLATE.opsNoSuppliers, ctx.lang, [body(v.rfqCode, v.city, v.car)]);
}

/** رد نصي حر — مسموح فقط داخل نافذة 24 ساعة بعد رسالة من المستخدم */
export function textMessage(text: string): WhatsAppBody {
  return { type: 'text', text: { body: text, preview_url: false } };
}

// ===== تعريفات القوالب لاعتمادها من Meta =====

export function templateDefinitions(ctx: Pick<TemplateContext, 'lang' | 'webUrl' | 'offerFlowId'>) {
  const web = ctx.webUrl.replace(/\/$/, '');
  const offerButtons = [
    {
      type: 'FLOW',
      text: 'قدّم عرضك',
      flow_id: ctx.offerFlowId,
      flow_action: 'data_exchange',
    },
    {
      type: 'URL',
      text: 'فتح في المتصفح',
      url: `${web}/s/{{1}}`,
      example: [`${web}/s/offer.example`],
    },
  ];
  return [
    {
      name: TEMPLATE.otp,
      category: 'AUTHENTICATION',
      language: ctx.lang,
      components: [
        { type: 'BODY', add_security_recommendation: true },
        { type: 'FOOTER', code_expiration_minutes: 5 },
        { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'نسخ الرمز' }] },
      ],
    },
    {
      name: TEMPLATE.newRfq,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text:
            'طلب عرض سعر جديد {{1}}\nالمدينة: {{2}}\nالسيارة: {{3}}\nالأصناف: {{4}}\n\n' +
            'بيانات العميل تظهر لك بعد أن يختار عرضك. الطلب مفتوح حتى {{5}}.',
          example: {
            body_text: [
              [
                'R-24060',
                'الرياض',
                'تويوتا هايلكس 2018',
                'فحمات أمامي ×1، قرص فرامل ×2',
                'الأحد 14 ديسمبر 9:00 م',
              ],
            ],
          },
        },
        { type: 'BUTTONS', buttons: offerButtons },
      ],
    },
    {
      name: TEMPLATE.offerReminder,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text: 'تذكير: لم تقدّم عرضك بعد على الطلب {{1}} ({{2}}). الطلب مفتوح حتى {{3}}.',
          example: { body_text: [['R-24060', 'تويوتا هايلكس 2018', 'الأحد 14 ديسمبر 9:00 م']] },
        },
        { type: 'BUTTONS', buttons: offerButtons },
      ],
    },
    {
      name: TEMPLATE.offerSelected,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text:
            'اختار العميل عرضك {{1}} على الطلب {{2}}.\nالعميل: {{3}}\nالجوال: {{4}}\nالسيارة: {{5}}\n\n' +
            'سيتواصل معك العميل لإتمام الشراء والدفع لك مباشرة.',
          example: {
            body_text: [['Q-1001', 'R-24060', 'محمد', '+966500000000', 'تويوتا هايلكس 2018']],
          },
        },
      ],
    },
    {
      name: TEMPLATE.newOffer,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text: 'وصل عرض جديد على طلبك {{1}}. عدد العروض حتى الآن: {{2}}. قارن العروض واختر الأنسب لك.',
          example: { body_text: [['R-24060', '3']] },
        },
        {
          type: 'BUTTONS',
          buttons: [
            {
              type: 'URL',
              text: 'عرض العروض',
              url: `${web}/requests/{{1}}`,
              example: [`${web}/requests/example`],
            },
          ],
        },
      ],
    },
    {
      name: TEMPLATE.supplierDetails,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text:
            'تم فتح العرض {{1}} على طلبك {{2}}.\nالمحل: {{3}}\nالجوال: {{4}}\nالعنوان: {{5}}\n\n' +
            'تواصل مع المحل لإتمام الشراء، والدفع يكون للمحل مباشرة.',
          example: {
            body_text: [['Q-1001', 'R-24060', 'قطع الشمال', '+966500000000', 'الرياض، حي السلي']],
          },
        },
        {
          type: 'BUTTONS',
          buttons: [
            {
              type: 'URL',
              text: 'تفاصيل الطلب',
              url: `${web}/requests/{{1}}`,
              example: [`${web}/requests/example`],
            },
          ],
        },
      ],
    },
    {
      name: TEMPLATE.saleQuestion,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text: 'هل تمت عملية البيع للطلب {{1}} ({{2}})؟ إجابتك تساعدنا في متابعة جودة الخدمة.',
          example: { body_text: [['R-24060', 'تويوتا هايلكس 2018']] },
        },
        {
          type: 'BUTTONS',
          buttons: [
            { type: 'QUICK_REPLY', text: 'نعم، تم البيع' },
            { type: 'QUICK_REPLY', text: 'لا، لم يتم' },
          ],
        },
      ],
    },
    {
      name: TEMPLATE.opsNoSuppliers,
      category: 'UTILITY',
      language: ctx.lang,
      components: [
        {
          type: 'BODY',
          text: 'تنبيه تشغيل: الطلب {{1}} في {{2}} ({{3}}) لم يجد أي مورد مطابق.',
          example: { body_text: [['R-24060', 'الرياض', 'تويوتا هايلكس 2018']] },
        },
      ],
    },
  ];
}
