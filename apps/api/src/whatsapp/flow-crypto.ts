import {
  type CipherGCMTypes,
  constants,
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  type KeyObject,
  privateDecrypt,
} from 'node:crypto';

/**
 * تشفير طلبات وردود WhatsApp Flows Endpoint (Data API 3.0):
 * - مفتاح AES-128 مشفّر بمفتاحنا العام عبر RSA-OAEP (SHA-256).
 * - جسم الطلب مشفّر AES-128-GCM (آخر 16 بايت هي وسم المصادقة).
 * - الرد يُشفّر بنفس المفتاح وبمتجه IV معكوس البتات، ويُرسل Base64 كنص.
 */
export interface EncryptedFlowRequest {
  encrypted_flow_data: string;
  encrypted_aes_key: string;
  initial_vector: string;
}

export interface DecryptedFlowRequest<T = unknown> {
  body: T;
  aesKey: Buffer;
  iv: Buffer;
}

/** فشل فك التشفير: يجب الرد بـ 421 حتى يعيد العميل جلب المفتاح العام */
export class FlowDecryptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FlowDecryptError';
  }
}

const TAG_LENGTH = 16;

function gcm(key: Buffer): CipherGCMTypes {
  if (key.length === 16) return 'aes-128-gcm';
  if (key.length === 32) return 'aes-256-gcm';
  throw new FlowDecryptError('unexpected AES key length');
}

export function loadFlowPrivateKey(pem: string, passphrase?: string): KeyObject {
  return createPrivateKey({ key: pem, format: 'pem', ...(passphrase ? { passphrase } : {}) });
}

export function decryptFlowRequest<T = unknown>(
  req: EncryptedFlowRequest,
  privateKey: KeyObject,
): DecryptedFlowRequest<T> {
  let aesKey: Buffer;
  try {
    aesKey = privateDecrypt(
      { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(req.encrypted_aes_key, 'base64'),
    );
  } catch {
    throw new FlowDecryptError('cannot decrypt AES key');
  }
  const data = Buffer.from(req.encrypted_flow_data, 'base64');
  const iv = Buffer.from(req.initial_vector, 'base64');
  if (data.length <= TAG_LENGTH) throw new FlowDecryptError('payload too short');
  try {
    const decipher = createDecipheriv(gcm(aesKey), aesKey, iv);
    decipher.setAuthTag(data.subarray(-TAG_LENGTH));
    const plain = Buffer.concat([
      decipher.update(data.subarray(0, -TAG_LENGTH)),
      decipher.final(),
    ]).toString('utf8');
    return { body: JSON.parse(plain) as T, aesKey, iv };
  } catch {
    throw new FlowDecryptError('cannot decrypt flow data');
  }
}

export function encryptFlowResponse(response: unknown, aesKey: Buffer, iv: Buffer): string {
  const flipped = Buffer.from(iv.map((b) => ~b & 0xff));
  const cipher = createCipheriv(gcm(aesKey), aesKey, flipped);
  return Buffer.concat([
    cipher.update(JSON.stringify(response), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
