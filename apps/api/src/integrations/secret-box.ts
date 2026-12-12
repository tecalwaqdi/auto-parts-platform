import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * تشفير متماثل AES-256-GCM لأسرار المزودين. الناتج: iv.tag.ciphertext (base64url).
 * GCM يكشف أي تعديل على النص المشفر، فلا تُقبل قيمة مزورة.
 */
export class SecretBox {
  private readonly key: Buffer;

  constructor(masterKeyBase64: string | undefined) {
    // للتطوير والاختبار فقط: مفتاح ثابت مشتق. الإنتاج يرفض الإقلاع بدون مفتاح (env.ts).
    this.key = masterKeyBase64
      ? Buffer.from(masterKeyBase64, 'base64')
      : createHash('sha256').update('qitaa-dev-only-integrations-key').digest();
  }

  seal(plain: Record<string, string>): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(plain), 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
  }

  open(sealed: string): Record<string, string> {
    const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
    if (!iv || !tag || !data) throw new Error('malformed secret payload');
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as Record<string, string>;
  }
}
