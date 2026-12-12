import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * يتحقق من توقيع Meta في ترويسة X-Hub-Signature-256 (HMAC-SHA256 للجسم الخام بسر التطبيق).
 * يجب أن يُحسب على البايتات الخام كما وصلت، لا على JSON بعد إعادة ترميزه.
 */
export function verifyMetaSignature(
  rawBody: Buffer | undefined,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!appSecret || !rawBody || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(
    `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`,
  );
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function signMetaBody(rawBody: string | Buffer, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}
