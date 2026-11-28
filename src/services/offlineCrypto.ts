export interface EncryptedPayload {
  alg: 'AES-GCM-256' | 'FALLBACK-UTF8';
  iv: string;
  ciphertext: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWebCryptoAvailable(): boolean {
  return typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle !== 'undefined';
}

export async function generateAesGcmJwk(): Promise<JsonWebKey | null> {
  if (!isWebCryptoAvailable()) return null;
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  return await globalThis.crypto.subtle.exportKey('jwk', key);
}

async function importAesGcmKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return await globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJson<T>(data: T, jwk: JsonWebKey | null): Promise<EncryptedPayload> {
  const jsonStr = JSON.stringify(data);
  const encoded = new TextEncoder().encode(jsonStr);

  if (isWebCryptoAvailable() && jwk) {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await importAesGcmKey(jwk);
    const encryptedBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );
    return {
      alg: 'AES-GCM-256',
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
    };
  }

  return {
    alg: 'FALLBACK-UTF8',
    iv: '',
    ciphertext: bytesToBase64(encoded),
  };
}

export async function decryptJson<T>(payload: EncryptedPayload, jwk: JsonWebKey | null): Promise<T> {
  if (payload.alg === 'AES-GCM-256') {
    if (!isWebCryptoAvailable() || !jwk) {
      throw new Error('Cannot decrypt AES-GCM payload without active WebCrypto key');
    }
    const iv = base64ToBytes(payload.iv);
    const cipherBytes = base64ToBytes(payload.ciphertext);
    const key = await importAesGcmKey(jwk);
    const ivBuffer = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
    const cipherBuffer = cipherBytes.buffer.slice(
      cipherBytes.byteOffset,
      cipherBytes.byteOffset + cipherBytes.byteLength
    ) as ArrayBuffer;
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
      key,
      cipherBuffer
    );
    const jsonStr = new TextDecoder().decode(plainBuf);
    return JSON.parse(jsonStr) as T;
  }

  const rawBytes = base64ToBytes(payload.ciphertext);
  return JSON.parse(new TextDecoder().decode(rawBytes)) as T;
}

export async function computePayloadDigest(data: unknown): Promise<string> {
  const text = JSON.stringify(data);
  const bytes = new TextEncoder().encode(text);

  if (isWebCryptoAvailable()) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
