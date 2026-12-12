import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

/**
 * رموز موقّعة قصيرة تُوضع في رسائل واتساب:
 * - offer: رمز نموذج «قدّم عرضك» (flow_token) والرابط البديل للمتصفح — يربط المورد بالطلب.
 * - sale: حمولة زري «نعم / لا» لسؤال إتمام البيع — يربط الطرف بالطلب.
 *
 * الصيغة: purpose.field1.field2.exp(base36).sig — بلا حالة في قاعدة البيانات، والتوقيع
 * HMAC-SHA256 بمفتاح SUPPLIER_LINK_SECRET، فلا يمكن تزويرها أو تعديل أي حقل فيها.
 */
export type TokenPurpose = 'offer' | 'sale';

export interface OfferTokenClaims {
  rfqId: string;
  supplierId: string;
}

export interface SaleTokenClaims {
  rfqId: string;
  party: 'customer' | 'supplier';
}

const FIELD = /^[A-Za-z0-9_-]{1,40}$/;

@Injectable()
export class SignedTokens {
  constructor(@Inject(ENV) private readonly env: Env) {}

  offer(claims: OfferTokenClaims, expiresAt: Date): string {
    return this.sign('offer', [claims.rfqId, claims.supplierId], expiresAt);
  }

  verifyOffer(token: string, now = new Date()): OfferTokenClaims | null {
    const f = this.verify('offer', token, 2, now);
    return f ? { rfqId: f[0]!, supplierId: f[1]! } : null;
  }

  sale(claims: SaleTokenClaims, expiresAt: Date): string {
    return this.sign('sale', [claims.rfqId, claims.party === 'customer' ? 'c' : 's'], expiresAt);
  }

  verifySale(token: string, now = new Date()): SaleTokenClaims | null {
    const f = this.verify('sale', token, 2, now);
    if (!f || (f[1] !== 'c' && f[1] !== 's')) return null;
    return { rfqId: f[0]!, party: f[1] === 'c' ? 'customer' : 'supplier' };
  }

  private sign(purpose: TokenPurpose, fields: string[], expiresAt: Date): string {
    for (const f of fields) if (!FIELD.test(f)) throw new Error('invalid token field');
    const exp = Math.floor(expiresAt.getTime() / 1000).toString(36);
    const unsigned = [purpose, ...fields, exp].join('.');
    return `${unsigned}.${this.mac(unsigned)}`;
  }

  private verify(
    purpose: TokenPurpose,
    token: string,
    fieldCount: number,
    now: Date,
  ): string[] | null {
    if (typeof token !== 'string' || token.length > 200) return null;
    const parts = token.split('.');
    if (parts.length !== fieldCount + 3 || parts[0] !== purpose) return null;
    const sig = parts.pop()!;
    const unsigned = parts.join('.');
    const expected = Buffer.from(this.mac(unsigned));
    const given = Buffer.from(sig);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const exp = parseInt(parts[parts.length - 1]!, 36);
    if (!Number.isFinite(exp) || exp * 1000 <= now.getTime()) return null;
    return parts.slice(1, 1 + fieldCount);
  }

  private mac(data: string): string {
    return createHmac('sha256', this.env.SUPPLIER_LINK_SECRET)
      .update(data)
      .digest('base64url')
      .slice(0, 32);
  }
}
