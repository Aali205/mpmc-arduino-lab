import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decryptVault, encryptVault, parseVault, WrongPasscodeError } from '../src/vault/vault';

const ITER = 2000; // fast for tests; the real vault uses 310k

describe('solutions vault', () => {
  it('round-trips with the right passcode', () => {
    const blob = encryptVault({ '1': 'void setup(){}', '2': 'x' }, 'secret-1', ITER);
    expect(decryptVault(blob, 'secret-1')).toEqual({ '1': 'void setup(){}', '2': 'x' });
  });

  it('rejects a wrong passcode without leaking plaintext', () => {
    const blob = encryptVault({ '1': 'void setup(){}' }, 'secret-1', ITER);
    expect(() => decryptVault(blob, 'secret-2')).toThrow(WrongPasscodeError);
    expect(JSON.stringify(blob)).not.toContain('setup');
  });

  it('rejects a tampered ciphertext', () => {
    const blob = encryptVault({ '1': 'abc' }, 'pw', ITER);
    const ct = Buffer.from(blob.ct, 'base64');
    ct[0] = (ct[0]! + 1) & 0xff;
    expect(() => decryptVault({ ...blob, ct: ct.toString('base64') }, 'pw')).toThrow(WrongPasscodeError);
  });

  it('uses a fresh salt and IV per encryption', () => {
    const a = encryptVault({ '1': 'abc' }, 'pw', ITER);
    const b = encryptVault({ '1': 'abc' }, 'pw', ITER);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it('parseVault validates the shape', () => {
    expect(() => parseVault('{"v":1}')).toThrow(/missing/);
    const blob = encryptVault({ '1': 'abc' }, 'pw', ITER);
    expect(parseVault(JSON.stringify(blob))).toEqual(blob);
  });

  // The vault is not in the repository (the CI build restores it from a secret): skip when absent.
  const bundledVault = join(__dirname, '..', 'assets', 'solutions.enc');
  const haveVault = existsSync(bundledVault);
  it.skipIf(!haveVault)('the bundled assets/solutions.enc is a valid v1 vault', () => {
    const blob = parseVault(readFileSync(bundledVault, 'utf8'));
    expect(blob.v).toBe(1);
    expect(blob.iter).toBeGreaterThanOrEqual(310000);
    expect(() => decryptVault(blob, 'definitely-not-the-passcode')).toThrow(WrongPasscodeError);
  });

  // The real passcode is never in the repo; set MPMC_TEACHER_PASSCODE to check the bundled vault opens.
  const passcode = process.env.MPMC_TEACHER_PASSCODE;
  it.skipIf(!passcode || !haveVault)('the bundled vault holds all 10 experiments and opens with MPMC_TEACHER_PASSCODE', () => {
    const blob = parseVault(readFileSync(bundledVault, 'utf8'));
    const s = decryptVault(blob, passcode!);
    expect(Object.keys(s).sort((a, b) => Number(a) - Number(b))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(s['1']).toContain('ledPin = 13');
  });
});
