import { z } from 'zod';

/**
 * المزودون الخارجيون الذين تديرهم الإدارة من لوحة التحكم.
 * لكل مزود حقول عامة (تُعرض كما هي) وحقول سرية (تُشفَّر في قاعدة البيانات ولا تُعاد للواجهة أبدًا).
 * إضافة مزود جديد = إضافة عنصر هنا فقط، والواجهة والخادم يتعاملان معه تلقائيًا.
 */
export interface IntegrationField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  /** قائمة اختيارات (حقل عام فقط) */
  options?: readonly { value: string; label: string }[];
  placeholder?: string;
  help?: string;
}

export interface IntegrationDefinition {
  key: string;
  label: string;
  description: string;
  fields: readonly IntegrationField[];
}

export const INTEGRATIONS = [
  {
    key: 'whatsapp',
    label: 'واتساب (WhatsApp Cloud API)',
    description: 'رموز التحقق وإشعارات الطلبات والعروض للعملاء والموردين.',
    fields: [
      {
        key: 'provider',
        label: 'وضع التشغيل',
        secret: false,
        required: true,
        options: [
          { value: 'cloud', label: 'حقيقي (Cloud API)' },
          { value: 'mock', label: 'تجريبي (لا يرسل شيئًا)' },
        ],
      },
      { key: 'phoneNumberId', label: 'Phone Number ID', secret: false, required: true },
      {
        key: 'businessAccountId',
        label: 'WhatsApp Business Account ID',
        secret: false,
        required: false,
      },
      {
        key: 'graphVersion',
        label: 'إصدار Graph API',
        secret: false,
        required: false,
        placeholder: 'v23.0',
      },
      {
        key: 'templateLang',
        label: 'لغة القوالب',
        secret: false,
        required: false,
        placeholder: 'ar',
      },
      {
        key: 'offerFlowId',
        label: 'معرّف نموذج تقديم العرض (Flow ID)',
        secret: false,
        required: false,
      },
      {
        key: 'opsAlertPhone',
        label: 'جوال تنبيهات فريق التشغيل',
        secret: false,
        required: false,
        placeholder: '9665XXXXXXXX',
      },
      { key: 'accessToken', label: 'Access Token (دائم)', secret: true, required: true },
      {
        key: 'appSecret',
        label: 'App Secret (للتحقق من توقيع الإشعارات)',
        secret: true,
        required: true,
      },
      { key: 'verifyToken', label: 'Webhook Verify Token', secret: true, required: true },
      {
        key: 'flowPrivateKey',
        label: 'المفتاح الخاص لنماذج Flows (PEM)',
        secret: true,
        required: false,
        help: 'multiline',
      },
      {
        key: 'flowPrivateKeyPassphrase',
        label: 'كلمة مرور المفتاح الخاص',
        secret: true,
        required: false,
      },
    ],
  },
  {
    key: 'payment',
    label: 'بوابة الدفع',
    description: 'تحصيل رسوم فتح العرض (مدى، Visa، Apple Pay).',
    fields: [
      {
        key: 'provider',
        label: 'المزود',
        secret: false,
        required: true,
        options: [
          { value: 'moyasar', label: 'ميسر Moyasar' },
          { value: 'tap', label: 'تاب Tap' },
          { value: 'hyperpay', label: 'هايبر باي HyperPay' },
          { value: 'paytabs', label: 'PayTabs' },
          { value: 'other', label: 'مزود آخر' },
        ],
      },
      {
        key: 'publishableKey',
        label: 'المفتاح العام (Publishable Key)',
        secret: false,
        required: false,
      },
      { key: 'merchantId', label: 'رقم التاجر / Entity ID', secret: false, required: false },
      { key: 'secretKey', label: 'المفتاح السري (Secret Key)', secret: true, required: true },
      {
        key: 'webhookSecret',
        label: 'سر توقيع الإشعارات (Webhook Secret)',
        secret: true,
        required: true,
      },
    ],
  },
  {
    key: 'sms',
    label: 'الرسائل النصية SMS',
    description: 'بديل لرموز التحقق إن تعذّر واتساب.',
    fields: [
      {
        key: 'provider',
        label: 'المزود',
        secret: false,
        required: true,
        options: [
          { value: 'unifonic', label: 'Unifonic' },
          { value: 'taqnyat', label: 'تقنيات Taqnyat' },
          { value: 'msegat', label: 'Msegat' },
          { value: 'other', label: 'مزود آخر' },
        ],
      },
      { key: 'senderId', label: 'اسم المرسل (Sender ID)', secret: false, required: true },
      { key: 'apiBaseUrl', label: 'رابط الـ API (لمزود آخر)', secret: false, required: false },
      { key: 'apiKey', label: 'مفتاح الـ API', secret: true, required: true },
    ],
  },
  {
    key: 'maps',
    label: 'الخرائط',
    description: 'عرض موقع المحل للعميل بعد فتح العرض.',
    fields: [
      {
        key: 'provider',
        label: 'المزود',
        secret: false,
        required: true,
        options: [
          { value: 'google', label: 'Google Maps' },
          { value: 'mapbox', label: 'Mapbox' },
        ],
      },
      { key: 'apiKey', label: 'مفتاح الـ API', secret: true, required: true },
    ],
  },
] as const satisfies readonly IntegrationDefinition[];

export type IntegrationKey = (typeof INTEGRATIONS)[number]['key'];

export const INTEGRATION_KEYS = INTEGRATIONS.map((i) => i.key) as [
  IntegrationKey,
  ...IntegrationKey[],
];

export function getIntegration(key: string): IntegrationDefinition | undefined {
  return (INTEGRATIONS as readonly IntegrationDefinition[]).find((i) => i.key === key);
}

const fieldValue = z.string().trim().max(10_000);

/**
 * تحديث إعدادات مزود من لوحة الإدارة.
 * الحقول السرية: نص = قيمة جديدة، null = حذف القيمة، غير مرسلة = بلا تغيير.
 */
export const updateIntegrationSchema = z.object({
  enabled: z.boolean().optional(),
  config: z.record(z.string(), fieldValue).optional(),
  secrets: z.record(z.string(), fieldValue.min(1).nullable()).optional(),
  reason: z.string().trim().min(5, 'اذكر سبب التعديل').max(500),
});
export type UpdateIntegrationInput = z.infer<typeof updateIntegrationSchema>;

/** ما تراه الواجهة: القيم العامة، وللسرية فقط هل هي محفوظة وآخر 4 أحرف */
export interface IntegrationView {
  key: string;
  label: string;
  description: string;
  fields: readonly IntegrationField[];
  enabled: boolean;
  config: Record<string, string>;
  secrets: Record<string, { set: boolean; hint: string | null }>;
  missingRequired: string[];
  updatedAt: string | null;
}
