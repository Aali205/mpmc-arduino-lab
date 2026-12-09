/**
 * Solutions vault: the 10 solution sketches encrypted with the teacher passcode.
 *
 * Format (JSON, version 1):
 *   { v: 1, kdf: 'pbkdf2-sha256', iter, salt, iv, ct, tag }   (binary fields base64)
 * Key  = PBKDF2-SHA256(passcode, salt, iter) → 32 bytes
 * Body = AES-256-GCM(key, iv, JSON({ [experimentId]: sketch }))
 *
 * The passcode is never stored: a wrong passcode simply fails the GCM tag check.
 * Node-only (uses node:crypto); shared by the main process, the build script and tests.
 */
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';

export const VAULT_VERSION = 1;
export const PBKDF2_ITERATIONS = 310_000;

export interface VaultBlob {
  v: number;
  kdf: 'pbkdf2-sha256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
  tag: string;
}

export type Solutions = Record<string, string>;

function deriveKey(passcode: string, salt: Buffer, iter: number): Buffer {
  return pbkdf2Sync(Buffer.from(passcode.normalize('NFKC'), 'utf8'), salt, iter, 32, 'sha256');
}

export function encryptVault(solutions: Solutions, passcode: string, iter = PBKDF2_ITERATIONS): VaultBlob {
  if (!passcode) throw new Error('passcode must not be empty');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(passcode, salt, iter);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(solutions), 'utf8');
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return {
    v: VAULT_VERSION,
    kdf: 'pbkdf2-sha256',
    iter,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: ct.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

export class WrongPasscodeError extends Error {
  constructor() {
    super('wrong passcode');
    this.name = 'WrongPasscodeError';
  }
}

/** Throws WrongPasscodeError when the passcode does not open the vault. */
export function decryptVault(blob: VaultBlob, passcode: string): Solutions {
  if (blob.v !== VAULT_VERSION || blob.kdf !== 'pbkdf2-sha256') throw new Error('unsupported vault format');
  const key = deriveKey(passcode, Buffer.from(blob.salt, 'base64'), blob.iter);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(blob.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  try {
    const plain = Buffer.concat([decipher.update(Buffer.from(blob.ct, 'base64')), decipher.final()]);
    return JSON.parse(plain.toString('utf8')) as Solutions;
  } catch {
    throw new WrongPasscodeError();
  }
}

export function parseVault(text: string): VaultBlob {
  const b = JSON.parse(text) as Partial<VaultBlob>;
  for (const k of ['salt', 'iv', 'ct', 'tag'] as const) {
    if (typeof b[k] !== 'string') throw new Error(`vault: missing ${k}`);
  }
  if (typeof b.iter !== 'number' || b.iter < 1000) throw new Error('vault: bad iteration count');
  return b as VaultBlob;
}

/** Constant-time string compare, for the exam-result integrity tag. */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
