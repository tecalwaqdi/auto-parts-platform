import { HttpException, Injectable, Logger } from '@nestjs/common';
import {
  computeOfferTotals,
  formatSar,
  parseSarInput,
  type PartCondition,
  submitOfferSchema,
} from '@app/shared';
import { z } from 'zod';
import { OffersService } from '../rfqs/offers.service.js';
import { type OfferTokenClaims, SignedTokens } from './signed-token.js';

/**
 * منطق نموذج «قدّم عرضك» داخل واتساب (القسم 5، الشكل 6):
 * ملخص الطلب ← (غير متوفر ← اعتذار) | (شاشة لكل صنف بالترتيب ← شروط العرض ← ملخص يحسبه الخادم ← إرسال).
 *
 * لا يوجد منطق أعمال هنا: الإرسال والاعتذار يمرّان عبر OffersService نفسه الذي تستخدمه
 * بوابة المورد، فتنطبق القواعد ذاتها (الإجمالي من الخادم، حذف أرقام التواصل، الصلاحيات...).
 *
 * المسودة بين الشاشات تنتقل داخل بيانات الشاشة (draft) ولا تُحفظ في القاعدة؛ هي إدخال المورد
 * نفسه، ويُعاد التحقق منها كاملة عند الإرسال.
 */

export interface FlowRequest {
  version?: string;
  action: 'ping' | 'INIT' | 'data_exchange' | 'BACK' | string;
  screen?: string;
  data?: Record<string, unknown>;
  flow_token?: string;
}

export interface FlowResponse {
  screen?: string;
  data: Record<string, unknown>;
}

/** رمز نموذج غير صالح أو منتهي: يُرد بـ 427 فيعرض واتساب أن النموذج لم يعد متاحًا */
export class FlowTokenError extends HttpException {
  constructor() {
    super({ error: 'invalid or expired flow token' }, 427);
  }
}

export const SCREEN = {
  summary: 'SUMMARY',
  decline: 'DECLINE',
  item: 'ITEM',
  terms: 'TERMS',
  review: 'REVIEW',
  notice: 'NOTICE',
} as const;

type LineCondition = PartCondition | 'NONE';

const draftSchema = z.object({
  lines: z
    .array(
      z.object({
        c: z.enum(['ORIGINAL', 'AFTERMARKET', 'USED', 'NONE']),
        q: z.number().int().min(0).max(9999),
        p: z.number().int().min(0),
        n: z.string().max(200).optional(),
      }),
    )
    .max(50),
});
type Draft = z.infer<typeof draftSchema>;

const termsSchema = z.object({
  d: z.boolean(),
  f: z.number().int().min(0),
  dd: z.number().int().min(0).max(60).optional(),
  w: z.number().int().min(0).max(60),
  v: z.boolean(),
  h: z.number().int().min(1).max(336),
});
type Terms = z.infer<typeof termsSchema>;

const CONDITION_AR: Record<PartCondition, string> = {
  ORIGINAL: 'أصلي',
  AFTERMARKET: 'بديل',
  USED: 'مستعمل',
};

type OpenRequest = NonNullable<Awaited<ReturnType<OffersService['openRequest']>>>;

@Injectable()
export class OfferFlowService {
  private readonly logger = new Logger('OfferFlow');

  constructor(
    private readonly offers: OffersService,
    private readonly tokens: SignedTokens,
  ) {}

  async handle(req: FlowRequest, now = new Date()): Promise<FlowResponse> {
    if (req.action === 'ping') return { data: { status: 'active' } };
    // إشعار خطأ من العميل بعد رد سابق: نسجله ونؤكد الاستلام
    if (req.data && typeof req.data.error === 'string') {
      this.logger.warn(
        `flow client error on ${req.screen}: ${String(req.data.error_message ?? req.data.error)}`,
      );
      return { data: { acknowledged: true } };
    }

    const claims = req.flow_token ? this.tokens.verifyOffer(req.flow_token, now) : null;
    if (!claims) throw new FlowTokenError();

    const rfq = await this.offers.openRequest(claims.supplierId, claims.rfqId, now);
    if (!rfq) {
      return notice('هذا الطلب لم يعد متاحًا: ربما انتهت مدته، أو سبق أن قدّمت عرضك أو اعتذرت عنه.');
    }

    if (req.action === 'INIT' || req.action === 'BACK') return summaryScreen(rfq);
    if (req.action !== 'data_exchange') return summaryScreen(rfq);

    try {
      return await this.dispatch(claims, rfq, req, now);
    } catch (err) {
      // أخطاء الأعمال (الطلب أُغلق، سبق تقديم عرض...) تظهر للمورد كرسالة، لا كفشل في النموذج
      if (err instanceof HttpException && !(err instanceof FlowTokenError)) {
        const body = err.getResponse() as { message?: string };
        return notice(typeof body.message === 'string' ? body.message : 'تعذر تنفيذ الطلب');
      }
      throw err;
    }
  }

  private async dispatch(
    claims: OfferTokenClaims,
    rfq: OpenRequest,
    req: FlowRequest,
    now: Date,
  ): Promise<FlowResponse> {
    const data = req.data ?? {};
    switch (str(data.action)) {
      case 'summary':
        if (str(data.available) === 'no')
          return { screen: SCREEN.decline, data: { code: rfq.code } };
        return itemScreen(rfq, 0, { lines: [] });
      case 'decline':
        return this.decline(claims, rfq, str(data.reason), req.flow_token!, now);
      case 'item':
        return this.onItem(rfq, data);
      case 'terms':
        return this.onTerms(rfq, data);
      case 'confirm':
        return this.onConfirm(claims, rfq, data, req.flow_token!, now);
      default:
        return summaryScreen(rfq);
    }
  }

  private async decline(
    claims: OfferTokenClaims,
    rfq: OpenRequest,
    reason: string,
    flowToken: string,
    now: Date,
  ): Promise<FlowResponse> {
    await this.offers.decline(
      claims.supplierId,
      claims.rfqId,
      reason.slice(0, 200) || 'غير متوفر',
      now,
    );
    return close(flowToken, { result: 'declined', rfq_code: rfq.code });
  }

  private onItem(rfq: OpenRequest, data: Record<string, unknown>): FlowResponse {
    const draft = parseDraft(data.draft);
    const index = Math.trunc(Number(data.index));
    if (!draft || !Number.isInteger(index) || index < 0 || index >= rfq.items.length) {
      return itemScreen(rfq, 0, { lines: [] }, 'انتهت صلاحية بيانات النموذج، ابدأ من الصنف الأول');
    }
    const condition = str(data.condition) as LineCondition;
    if (!['ORIGINAL', 'AFTERMARKET', 'USED', 'NONE'].includes(condition)) {
      return itemScreen(rfq, index, draft, 'اختر نوع القطعة أو «غير متوفرة»');
    }
    let line: Draft['lines'][number];
    if (condition === 'NONE') {
      line = { c: 'NONE', q: 0, p: 0 };
    } else {
      const qty = Math.trunc(Number(str(data.qty) || rfq.items[index]!.quantity));
      const price = parseSarInput(str(data.price));
      if (!Number.isInteger(qty) || qty < 1 || qty > 9999) {
        return itemScreen(rfq, index, draft, 'أدخل الكمية المتوفرة (1 أو أكثر)');
      }
      if (price === null || price <= 0) {
        return itemScreen(
          rfq,
          index,
          draft,
          'أدخل سعر الوحدة بالريال شامل الضريبة، مثل 285 أو 285.50',
        );
      }
      const note = str(data.note).trim().slice(0, 200);
      line = { c: condition, q: qty, p: price, ...(note ? { n: note } : {}) };
    }
    const lines = [...draft.lines.slice(0, index), line];
    const next: Draft = { lines };
    if (index + 1 < rfq.items.length) return itemScreen(rfq, index + 1, next);
    if (lines.every((l) => l.c === 'NONE')) {
      return itemScreen(
        rfq,
        index,
        { lines: draft.lines },
        'لم تحدد أي صنف متوفر. ارجع للشاشة الأولى واختر «غير متوفر» للاعتذار',
      );
    }
    return { screen: SCREEN.terms, data: { draft: JSON.stringify(next), error_message: '' } };
  }

  private onTerms(rfq: OpenRequest, data: Record<string, unknown>): FlowResponse {
    const draft = parseDraft(data.draft);
    if (!draft || draft.lines.length !== rfq.items.length) {
      return itemScreen(rfq, 0, { lines: [] }, 'انتهت صلاحية بيانات النموذج، ابدأ من الصنف الأول');
    }
    const termsScreen = (msg: string): FlowResponse => ({
      screen: SCREEN.terms,
      data: { draft: JSON.stringify(draft), error_message: msg },
    });
    const delivery = str(data.delivery) === 'yes';
    const fee = delivery ? parseSarInput(str(data.delivery_fee) || '0') : 0;
    if (fee === null) return termsScreen('أدخل تكلفة التوصيل بالريال (0 إن كان مجانيًا)');
    const days = delivery ? Math.trunc(Number(str(data.delivery_days) || '1')) : undefined;
    if (days !== undefined && (!Number.isInteger(days) || days < 0 || days > 60)) {
      return termsScreen('مدة التوصيل بين 0 و 60 يومًا');
    }
    const parsed = termsSchema.safeParse({
      d: delivery,
      f: fee,
      ...(days !== undefined ? { dd: days } : {}),
      w: Number(str(data.warranty) || '0'),
      v: str(data.vat) === 'yes',
      h: Number(str(data.validity) || '48'),
    });
    if (!parsed.success) return termsScreen('راجع شروط العرض');
    return reviewScreen(rfq, draft, parsed.data);
  }

  private async onConfirm(
    claims: OfferTokenClaims,
    rfq: OpenRequest,
    data: Record<string, unknown>,
    flowToken: string,
    now: Date,
  ): Promise<FlowResponse> {
    const draft = parseDraft(data.draft);
    const terms = parseJson(termsSchema, data.terms);
    if (!draft || !terms || draft.lines.length !== rfq.items.length) {
      return itemScreen(rfq, 0, { lines: [] }, 'انتهت صلاحية بيانات النموذج، ابدأ من الصنف الأول');
    }
    const input = submitOfferSchema.safeParse(toSubmitInput(rfq, draft, terms));
    if (!input.success) return reviewScreen(rfq, draft, terms, 'بيانات العرض غير مكتملة، راجعها');
    const offer = await this.offers.submit(claims.supplierId, claims.rfqId, input.data, now);
    return close(flowToken, { result: 'submitted', rfq_code: rfq.code, offer_code: offer.code });
  }
}

// ===== بناء الشاشات =====

function summaryScreen(rfq: OpenRequest): FlowResponse {
  const items = rfq.items
    .map((i, n) => `${n + 1}. ${i.description} (${i.category}) ×${i.quantity}`)
    .join('\n');
  return {
    screen: SCREEN.summary,
    data: {
      title: `طلب ${rfq.code}`,
      summary:
        `المدينة: ${rfq.city}\nالسيارة: ${rfq.car}${rfq.trim ? ` — ${rfq.trim}` : ''}` +
        `${rfq.vin ? `\nرقم الهيكل: ${rfq.vin}` : ''}\nالأصناف (${rfq.items.length}):\n${items}`,
      privacy: 'بيانات العميل تظهر لك بعد أن يختار عرضك ويسدد رسوم المنصة.',
    },
  };
}

function itemScreen(rfq: OpenRequest, index: number, draft: Draft, error = ''): FlowResponse {
  const item = rfq.items[index]!;
  const prev = draft.lines[index];
  return {
    screen: SCREEN.item,
    data: {
      index,
      heading: `الصنف ${index + 1} من ${rfq.items.length}`,
      subheading: `${item.description} (${item.category}) — الكمية المطلوبة: ${item.quantity}${item.partNumber ? ` — رقم القطعة: ${item.partNumber}` : ''}`,
      init_condition: prev?.c ?? 'ORIGINAL',
      init_qty: String(prev && prev.q > 0 ? prev.q : item.quantity),
      init_price: prev && prev.p > 0 ? (prev.p / 100).toFixed(2) : '',
      init_note: prev?.n ?? '',
      draft: JSON.stringify({ lines: draft.lines.slice(0, index) }),
      error_message: error,
    },
  };
}

function reviewScreen(rfq: OpenRequest, draft: Draft, terms: Terms, error = ''): FlowResponse {
  const input = toSubmitInput(rfq, draft, terms);
  const totals = computeOfferTotals(
    input.lines.map((l) => ({
      quantityAvailable: l.quantityAvailable,
      quantityRequested: rfq.items.find((i) => i.id === l.rfqItemId)!.quantity,
      unitPrice: l.unitPrice,
    })),
    input.deliveryFee,
  );
  const lines = rfq.items
    .map((item, i) => {
      const l = draft.lines[i]!;
      if (l.c === 'NONE') return `${item.description}: غير متوفرة`;
      const at = input.lines.findIndex((x) => x.rfqItemId === item.id);
      return `${item.description} (${CONDITION_AR[l.c]}) ×${totals.lines[at]!.quantity}: ${formatSar(totals.lines[at]!.lineTotal)}`;
    })
    .join('\n');
  const termsText = [
    terms.d
      ? `التوصيل: ${formatSar(terms.f)}${terms.dd !== undefined ? ` خلال ${terms.dd} يوم` : ''}`
      : 'التوصيل: غير متوفر',
    `الضمان: ${terms.w === 0 ? 'بدون' : `${terms.w} شهر`}`,
    `الحالة الضريبية: ${terms.v ? 'مسجل في ضريبة القيمة المضافة' : 'غير مسجل'}`,
    `صلاحية العرض: ${terms.h} ساعة`,
  ].join('\n');
  return {
    screen: SCREEN.review,
    data: {
      lines_text: lines,
      terms_text: termsText,
      total_text: `الإجمالي شامل الضريبة: ${formatSar(totals.total)}`,
      draft: JSON.stringify(draft),
      terms: JSON.stringify(terms),
      error_message: error,
    },
  };
}

function notice(message: string): FlowResponse {
  return { screen: SCREEN.notice, data: { message } };
}

/** إنهاء النموذج: يغلق واتساب النموذج ويرسل رسالة nfm_reply إلى Webhook */
function close(flowToken: string, params: Record<string, string>): FlowResponse {
  return {
    screen: 'SUCCESS',
    data: { extension_message_response: { params: { flow_token: flowToken, ...params } } },
  };
}

function toSubmitInput(rfq: OpenRequest, draft: Draft, terms: Terms) {
  const lines = draft.lines.flatMap((l, i) =>
    l.c === 'NONE'
      ? []
      : [
          {
            rfqItemId: rfq.items[i]!.id,
            condition: l.c,
            quantityAvailable: l.q,
            unitPrice: l.p,
            ...(l.n ? { note: l.n } : {}),
          },
        ],
  );
  return {
    lines,
    deliveryAvailable: terms.d,
    deliveryFee: terms.d ? terms.f : 0,
    ...(terms.d && terms.dd !== undefined ? { deliveryDays: terms.dd } : {}),
    warrantyMonths: terms.w,
    vatRegistered: terms.v,
    validityHours: terms.h,
  };
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function parseJson<T>(schema: z.ZodType<T>, raw: unknown): T | null {
  if (typeof raw !== 'string' || raw.length > 20_000) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function parseDraft(raw: unknown): Draft | null {
  if (raw === '' || raw === undefined) return { lines: [] };
  return parseJson(draftSchema, raw);
}
