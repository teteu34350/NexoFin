/**
 * Criptografia de backups com Web Crypto (nativa do navegador):
 * - Chave derivada da senha com PBKDF2-SHA-256 (600.000 iterações, sal aleatório de 16 bytes).
 * - Dados cifrados com AES-GCM 256 bits (IV aleatório de 12 bytes), que também
 *   detecta qualquer alteração no arquivo.
 * A senha nunca é armazenada.
 */

export const PBKDF2_ITERATIONS = 600_000;

export interface EncryptionInfo {
  algorithm: 'AES-GCM';
  keyLength: 256;
  kdf: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  salt: string; // base64
  iv: string; // base64
}

function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Criptografia indisponível: abra o NexoFin em HTTPS ou localhost.');
  }
  return globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptText(plain: string, password: string, iterations = PBKDF2_ITERATIONS): Promise<{ info: EncryptionInfo; data: string }> {
  if (!password) throw new Error('Informe uma senha.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations);
  const cipher = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return {
    info: { algorithm: 'AES-GCM', keyLength: 256, kdf: 'PBKDF2', hash: 'SHA-256', iterations, salt: bytesToBase64(salt), iv: bytesToBase64(iv) },
    data: bytesToBase64(new Uint8Array(cipher)),
  };
}

export class WrongPasswordError extends Error {
  constructor() {
    super('Senha incorreta ou arquivo corrompido.');
    this.name = 'WrongPasswordError';
  }
}

export async function decryptText(data: string, info: EncryptionInfo, password: string): Promise<string> {
  if (info.algorithm !== 'AES-GCM' || info.kdf !== 'PBKDF2') throw new Error('Formato de criptografia não suportado.');
  if (!Number.isInteger(info.iterations) || info.iterations < 1000 || info.iterations > 10_000_000) throw new Error('Parâmetros de criptografia inválidos.');
  const key = await deriveKey(password, base64ToBytes(info.salt), info.iterations);
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: base64ToBytes(info.iv) }, key, base64ToBytes(data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPasswordError();
  }
}
